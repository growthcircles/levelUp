/**
 * Cohort close and freeze, 4.4.6 to 4.4.9, AC-43 and AC-85.
 *
 * The rule exists because a report that keeps moving is not a report. But the
 * obvious version of the rule is circular: freeze at the window end and a DailyChallenge
 * started at 16:55 on the last day cannot land. So the document separates three
 * moments, and this module keeps them apart:
 *
 *   window_end      the last day the cohort is meant to run
 *   frozen_at       the end of the local day AFTER the window end, so a DailyChallenge
 *                   begun on the final afternoon can still finish
 *   summary_at      when the final figures are computed, after frozen_at
 *
 * An attempt is accepted while the summary is not yet computed, and rejected
 * once it is. Attempts arriving between the window end and the summary are
 * therefore counted, which is what makes a late DailyChallenge on the final day fair.
 */

import { addDays, startOfDayUTC } from "./calendar.ts";

export interface CohortWindow {
  /** Last day the cohort is meant to run, inclusive. */
  windowEnd: Date;
  /** Local date boundary, as a Date at midnight UTC for that local date. */
  frozenAt: Date | null;
  /** When the final summary was computed. */
  summaryAt: Date | null;
}

/**
 * When the cohort should freeze.
 *
 * End of the local day after the window end. Expressed as the start of the day
 * after that, which is the same instant and easier to compare.
 */
export function freezeTimeFor(windowEnd: Date): Date {
  const endOfWindowDay = addDays(startOfDayUTC(windowEnd), 1);
  // The following midnight, giving the final day a full day of grace.
  return addDays(endOfWindowDay, 1);
}

export interface AttemptDecision {
  accepted: boolean;
  /** Set when refused, for the log and the learner message. */
  reason?: string;
  /** True when the attempt arrived after the window but before the summary. */
  countedAsLate: boolean;
}

/**
 * Whether an attempt may be recorded.
 *
 * `summaryAt` is the deciding fact, not `frozenAt`. Until the summary is
 * computed the figures have not been published, so an attempt can still join
 * them. After it, the report is final and the attempt is counted nowhere.
 */
export function acceptsAttempt(args: {
  window: CohortWindow;
  attemptAt: Date;
  summaryComputed: boolean;
}): AttemptDecision {
  if (args.summaryComputed) {
    return {
      accepted: false,
      reason:
        "The final summary for this programme has been computed, so this answer can no longer be counted.",
      countedAsLate: true,
    };
  }

  const afterWindow =
    args.window.windowEnd.getTime() < startOfDayUTC(args.attemptAt).getTime();

  return { accepted: true, countedAsLate: afterWindow };
}

/**
 * Whether the cohort is due to be frozen at this moment.
 *
 * Deliberately separate from computing the summary: the job that freezes may run
 * at the end of the day and the summary may be built by the same run a moment
 * later, but they are two facts and only one of them is what stops attempts.
 */
export function shouldFreeze(args: {
  window: CohortWindow;
  now: Date;
}): boolean {
  if (args.window.frozenAt) return false;
  return args.now.getTime() >= freezeTimeFor(args.window.windowEnd).getTime();
}

/**
 * A fingerprint of the frozen payload.
 *
 * Used to prove that two reads a week apart are identical: the summary is stored
 * once and read back, never recomputed, so this can only change if something
 * rewrote the row.
 */
export function summaryFingerprint(payload: Record<string, unknown>): string {
  const keys = Object.keys(payload).sort();
  const parts = keys.map((k) => `${k}=${JSON.stringify(payload[k])}`);
  return parts.join("|");
}

/** Is the cohort closed for reporting purposes? */
export function isClosed(window: CohortWindow): boolean {
  return window.frozenAt !== null;
}

/**
 * The date the summary is stamped with.
 *
 * The day after the freeze, which is the first morning on which the figures can
 * be considered final.
 */
export function summaryDateFor(windowEnd: Date): Date {
  return addDays(freezeTimeFor(windowEnd), 1);
}
