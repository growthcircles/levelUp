import "server-only";

import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Whether a learner is outside every cohort window, and what dates to tell them.
 *
 * 5.1.3 and 8.8.6: the closed screen shows window dates and the next cohort start
 * date if there is one, and nothing else. 1.5.9 is explicit that no results are
 * shown, so this service deliberately carries no score, no progress and no counts.
 *
 * Three states are distinguished because the copy differs:
 *   - window closed, a future cohort exists
 *   - window closed, no future cohort
 *   - contract closed (the organisation's contract has ended)
 */
export interface ClosedState {
  /** Last cohort window the learner was inside, for the dates line. */
  windowStart: Date | null;
  windowEnd: Date | null;
  /** Start of the next cohort the learner is already enrolled on, if any. */
  nextCohortStart: Date | null;
  contractEnd: Date | null;
  /** True when the organisation's contract has ended rather than just the window. */
  contractClosed: boolean;
}

function asDate(value: unknown): Date {
  return new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`);
}

/**
 * Returns null when the learner is inside a window today, or has no enrolment at
 * all. Both of those are different screens: open access, or "no active programme".
 */
export async function loadClosedState(
  learnerId: string,
  today: Date,
  db: Db = createServiceClient(),
): Promise<ClosedState | null> {
  const [enrolmentResult, learnerResult] = await Promise.all([
    db
      .from("enrolments")
      .select(
        `id, status,
         cohort:cohorts!inner(window_start, window_end)`,
      )
      .eq("learner_id", learnerId),
    db
      .from("learners")
      .select("id, org_id, organisation:organisations(contract_end)")
      .eq("id", learnerId)
      .maybeSingle(),
  ]);

  const rows = enrolmentResult.data ?? [];
  if (rows.length === 0) return null;

  const todayKey = today.toISOString().slice(0, 10);
  const windows = rows
    .map((r) => {
      const cohort = r.cohort as unknown as {
        window_start: string;
        window_end: string;
      } | null;
      if (!cohort) return null;
      return {
        start: String(cohort.window_start).slice(0, 10),
        end: String(cohort.window_end).slice(0, 10),
      };
    })
    .filter((w): w is { start: string; end: string } => w !== null);

  if (windows.length === 0) return null;

  // Inside any window: nothing to show, the learner belongs on Today.
  const open = windows.some((w) => todayKey >= w.start && todayKey <= w.end);
  if (open) return null;

  // The most recent window that has ended, for the dates line.
  const ended = windows
    .filter((w) => w.end < todayKey)
    .sort((a, b) => b.end.localeCompare(a.end))[0];

  // A future window the learner is already enrolled on. Earliest wins.
  const future = windows
    .filter((w) => w.start > todayKey)
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  const org = learnerResult.data?.organisation as unknown as
    | { contract_end: string | null }
    | null;
  const contractEnd = org?.contract_end ? asDate(org.contract_end.slice(0, 10)) : null;
  const contractClosed =
    contractEnd !== null && contractEnd.getTime() < today.getTime();

  return {
    windowStart: ended ? asDate(ended.start) : null,
    windowEnd: ended ? asDate(ended.end) : null,
    nextCohortStart: future ? asDate(future.start) : null,
    contractEnd,
    contractClosed,
  };
}