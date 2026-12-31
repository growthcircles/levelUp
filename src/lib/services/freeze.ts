import "server-only";

import { gatesEnforced } from "../config/instance.ts";
import { createServiceClient } from "../supabase/service.ts";
import {
  acceptsAttempt,
  freezeTimeFor,
  summaryDateFor,
  type AttemptDecision,
  type CohortWindow,
} from "../domain/freeze.ts";

export interface LearnerCohortWindow extends CohortWindow {
  cohortId: string | null;
}

/**
 * The reporting window for a learner's programme.
 *
 * Read from the enrolment's cohort. A learner with no cohort has no window, so
 * nothing is frozen and attempts are always accepted; that is the correct
 * behaviour for someone mid-onboarding rather than a reason to block them.
 */
export async function cohortWindowForLearner(
  learnerId: string,
): Promise<LearnerCohortWindow> {
  const db = createServiceClient();

  const { data: enrolment } = await db
    .from("enrolments")
    .select("cohort_id")
    .eq("learner_id", learnerId)
    .order("enrolled_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const cohortId = (enrolment as { cohort_id?: string } | null)?.cohort_id ?? null;
  if (!cohortId) {
    return { cohortId: null, windowEnd: new Date(), frozenAt: null, summaryAt: null };
  }

  const { data: cohort } = await db
    .from("cohorts")
    .select("window_end, frozen_at")
    .eq("id", cohortId)
    .maybeSingle();

  const row = cohort as { window_end?: string; frozen_at?: string | null } | null;
  const windowEnd = row?.window_end
    ? new Date(`${row.window_end}T00:00:00.000Z`)
    : new Date();

  // The summary exists once a nightly summary row is stored for the morning
  // after the freeze. That is the fact that stops attempts, not frozen_at.
  const summaryOn = summaryDateFor(windowEnd).toISOString().slice(0, 10);
  const { data: summary } = await db
    .from("nightly_summary")
    .select("computed_on")
    .eq("cohort_id", cohortId)
    .gte("computed_on", summaryOn)
    .limit(1)
    .maybeSingle();

  return {
    cohortId,
    windowEnd,
    frozenAt: row?.frozen_at ? new Date(row.frozen_at) : null,
    summaryAt: summary ? new Date(`${summary.computed_on}T00:00:00.000Z`) : null,
  };
}

/**
 * Whether an answer may be recorded for this learner right now.
 *
 * Wraps the pure rule with the database facts, so the route cannot invent its own
 * interpretation of "closed".
 */
export async function acceptsAnswerNow(
  learnerId: string,
  at: Date = new Date(),
): Promise<{ decision: AttemptDecision; window: LearnerCohortWindow }> {
  const window = await cohortWindowForLearner(learnerId);

  // The demo instance never freezes: an answer is always accepted. Production
  // stops counting once the cohort's final summary exists (4.4.8, AC-43); no
  // cohort at all means nothing to freeze either.
  if (!gatesEnforced() || !window.cohortId) {
    return {
      decision: { accepted: true, countedAsLate: false },
      window,
    };
  }

  const decision = acceptsAttempt({
    window,
    attemptAt: at,
    summaryComputed: window.summaryAt !== null,
  });

  return { decision, window };
}

/** The moment this cohort should freeze, for a scheduler to act on. */
export function freezeDueAt(window: CohortWindow): Date {
  return freezeTimeFor(window.windowEnd);
}