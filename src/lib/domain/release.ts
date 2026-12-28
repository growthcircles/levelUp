/**
 * Releasing a mobile number, 6.12 and AC-131.
 *
 * A number is released when a merchandiser changes employer or a leaver's number
 * is recycled. It is a global, scarce identifier, so the operation is refused
 * until nothing is left hanging off the old record: evidence awaiting review,
 * an open coaching thread, or points that are not yet confirmed.
 *
 * The refusal always names the blocker. "Release failed" with no reason is the
 * behaviour this function exists to prevent, because the operator cannot act on
 * it.
 */

export type ReleaseBlockerCode =
  | "active_enrolment"
  | "submission_awaiting_review"
  | "open_coach_thread"
  | "provisional_points"
  | "already_released";

export interface ReleaseBlocker {
  code: ReleaseBlockerCode;
  /** The sentence shown to the operator, naming the blocker. */
  message: string;
  /** How many rows are in the way, when that is meaningful. */
  count?: number;
}

export interface ReleaseFacts {
  /** Enrolments whose status is active. */
  activeEnrolments: number;
  /** Submissions in the submitted state, awaiting review. */
  submissionsAwaitingReview: number;
  /** Coaching threads with no closed_at. */
  openCoachThreads: number;
  /** Ledger rows still provisional and not reversed. */
  provisionalPoints: number;
  /** True when released_at is already set. */
  alreadyReleased: boolean;
  /** Days since the learner last had any activity, or null when never active. */
  daysInactive: number | null;
}

export interface ReleaseDecision {
  allowed: boolean;
  blockers: ReleaseBlocker[];
  /** True when the 12 month inactivity rule waived the other checks. */
  waivedForInactivity: boolean;
}

/** A learner idle for a year is released without the other checks (6.12). */
export const INACTIVITY_RELEASE_DAYS = 365;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * Decide whether a number may be released.
 *
 * Order matters for the message: the operator should be told the thing they must
 * fix first, so blockers are returned in the order a person would clear them.
 */
export function canReleaseNumber(facts: ReleaseFacts): ReleaseDecision {
  if (facts.alreadyReleased) {
    return {
      allowed: false,
      waivedForInactivity: false,
      blockers: [
        {
          code: "already_released",
          message: "This number has already been released.",
        },
      ],
    };
  }

  const inactiveForAYear =
    facts.daysInactive !== null && facts.daysInactive >= INACTIVITY_RELEASE_DAYS;

  if (inactiveForAYear) {
    return { allowed: true, blockers: [], waivedForInactivity: true };
  }

  const blockers: ReleaseBlocker[] = [];

  if (facts.activeEnrolments > 0) {
    blockers.push({
      code: "active_enrolment",
      count: facts.activeEnrolments,
      message:
        facts.activeEnrolments === 1
          ? "This learner has an active enrolment. Withdraw or complete it first."
          : `This learner has ${facts.activeEnrolments} active enrolments. Withdraw or complete them first.`,
    });
  }

  if (facts.submissionsAwaitingReview > 0) {
    blockers.push({
      code: "submission_awaiting_review",
      count: facts.submissionsAwaitingReview,
      message:
        facts.submissionsAwaitingReview === 1
          ? "A submission is still awaiting review. Review it, or let it auto accept, so the evidence is not orphaned."
          : `${facts.submissionsAwaitingReview} submissions are still awaiting review. Review them, or let them auto accept, so the evidence is not orphaned.`,
    });
  }

  if (facts.openCoachThreads > 0) {
    blockers.push({
      code: "open_coach_thread",
      count: facts.openCoachThreads,
      message:
        facts.openCoachThreads === 1
          ? "A coaching thread is still open. Close it before releasing the number."
          : `${facts.openCoachThreads} coaching threads are still open. Close them before releasing the number.`,
    });
  }

  if (facts.provisionalPoints > 0) {
    blockers.push({
      code: "provisional_points",
      count: facts.provisionalPoints,
      message:
        "Some points are still provisional. Confirm or reverse them first, so the final figure does not change after release.",
    });
  }

  return { allowed: blockers.length === 0, blockers, waivedForInactivity: false };
}

/** A single line for a toast or a banner, naming the first blocker. */
export function releaseRefusalSummary(decision: ReleaseDecision): string | null {
  if (decision.allowed) return null;
  const first = decision.blockers[0];
  if (!first) return "This number cannot be released yet.";
  const extra = decision.blockers.length - 1;
  return extra > 0
    ? `${first.message} ${extra} other ${plural(extra, "issue", "issues")} also need clearing.`
    : first.message;
}