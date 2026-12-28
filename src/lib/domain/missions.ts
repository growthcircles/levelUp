/**
 * Mission rules, 03-design-document.md 5.5, 6.6 and 6.7.
 *
 * The competitor's audit found open missions piling up per learner, so the
 * important guarantees here are: exactly one open at a time, a fixed opening
 * rhythm, and an expired mission that still counts as due.
 */

import { addDays, nthWorkingDay } from "./calendar.ts";
import { maxMissions } from "./levels.ts";

export type EvidenceType = "photo_required" | "photo_optional" | "text_only";

export interface MissionPlanningInput {
  /** Working days in the programme (5.6.13). */
  lengthDays: number;
  /** The learner's working days, ISO numbered (5.7.8). */
  calendarDays: number[];
  /** Organisation-local start date of the learner's programme. */
  startDate: Date;
}

export interface PlannedMission {
  /** Which mission in sequence, 1 based. */
  ordinal: number;
  /** The working day it opens on, 1 based within the programme. */
  workingDay: number;
  /** The local date it opens on. */
  opensOn: Date;
  dueAt: Date;
}

const MISSION_WINDOW_HOURS = 72;
const MISSION_SPACING_DAYS = 3;
const FIRST_MISSION_WORKING_DAY = 2;

/**
 * Plan the mission openings for one learner.
 *
 * 5.5.11 fixes the rhythm at every third working day from day two, because a
 * 72 hour window has to survive until the next mission opens. 5.5.12 says that
 * where the programme is too short for that rhythm, the mission count is cut
 * rather than the spacing, so a mission never becomes a one day formality.
 */
export function planMissions(input: MissionPlanningInput): PlannedMission[] {
  if (input.lengthDays < 1 || input.calendarDays.length === 0) return [];

  const cap = maxMissions(input.lengthDays);

  // Spacing is fixed; the count bends around it (5.5.12).
  const slots: number[] = [];
  for (
    let day = FIRST_MISSION_WORKING_DAY;
    day <= input.lengthDays;
    day += MISSION_SPACING_DAYS
  ) {
    slots.push(day);
  }

  const take = Math.min(cap, slots.length);
  const out: PlannedMission[] = [];

  for (let i = 0; i < take; i += 1) {
    const workingDay = slots[i] as number;
    const opensOn = nthWorkingDay(input.startDate, workingDay, input.calendarDays);
    if (!opensOn) break;
    out.push({
      ordinal: i + 1,
      workingDay,
      opensOn,
      dueAt: addHours(opensOn, MISSION_WINDOW_HOURS),
    });
  }
  return out;
}

/** A window opens at the start of the local day and runs 72 hours (5.5.4). */
export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 3_600_000);
}

export interface OpenMissionState {
  missionId: string;
  ordinal: number;
  openedAt: Date;
  dueAt: Date;
  status: "open" | "submitted" | "expired" | "reviewed" | "rejected";
}

/**
 * Is the next planned mission due to open?
 *
 * 5.5.7 allows only one open mission. Opening the next one closes the current
 * one as expired rather than leaving both open, which is the pile-up the
 * competitor shipped.
 */
export function nextMissionToOpen(args: {
  planned: PlannedMission[];
  existing: OpenMissionState[];
  today: Date;
  missionIds: string[];
}): { toOpen: PlannedMission; toExpire: OpenMissionState[] } | null {
  const opened = new Set(args.existing.map((e) => e.ordinal));
  const now = args.today.getTime();

  const candidate = args.planned.find(
    (p) => !opened.has(p.ordinal) && p.opensOn.getTime() <= now,
  );
  if (!candidate) return null;

  const toExpire = args.existing.filter((e) => e.status === "open");
  return { toOpen: candidate, toExpire };
}

/** The mission currently open for a learner, if any (at most one by 5.5.7). */
export function openMission(
  existing: OpenMissionState[],
): OpenMissionState | undefined {
  return existing.find((e) => e.status === "open");
}

// ------------------------------------------------------------- submissions

export interface SubmissionInput {
  caption: string;
  photoUploaded: boolean;
  evidenceType: EvidenceType;
  captionMinChars: number;
  /** True when the mission window has already closed. */
  windowClosed: boolean;
  /** True when this mission was already submitted. */
  alreadySubmitted: boolean;
  /** True when the learner has already resubmitted a rejected item once. */
  resubmissionUsed: boolean;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Validate a submission before it is accepted, 6.6.
 *
 * The caption shortfall is stated as a number, because "caption too short" with
 * no count is the kind of message that makes a learner give up.
 */
export function validateSubmission(input: SubmissionInput): ValidationResult {
  const errors: string[] = [];

  if (input.windowClosed) {
    errors.push("This mission has closed. It cannot be submitted now.");
  }
  if (input.alreadySubmitted && !input.resubmissionUsed) {
    errors.push("You have already submitted this mission once.");
  }
  if (input.evidenceType === "photo_required" && !input.photoUploaded) {
    errors.push("This mission needs a photo.");
  }

  const caption = input.caption.trim();
  if (input.evidenceType !== "photo_required" || caption.length > 0) {
    if (caption.length < input.captionMinChars) {
      const short = input.captionMinChars - caption.length;
      errors.push(
        `Write ${short} more character${short === 1 ? "" : "s"} so your note is useful.`,
      );
    }
  }
  if (caption.length > 1000) {
    errors.push("That note is too long. Keep it under 1,000 characters.");
  }

  return { ok: errors.length === 0, errors };
}

// ------------------------------------------------------------------ review

/**
 * Does this submission need a human review?
 *
 * The first mission is always reviewed, whatever the sample rate (5.1.7), so
 * every learner's first evidence passes a person before anything else is
 * auto-accepted.
 */
export function requiresReview(args: {
  isFirstMission: boolean;
  sampleRate: number;
  /** Injected so the choice is deterministic in tests. */
  random: () => number;
}): boolean {
  if (args.isFirstMission) return true;
  return args.random() < args.sampleRate;
}

/** Review deadline is submission plus five days (4.2, `review_due_at`). */
export function reviewDueAt(submittedAt: Date): Date {
  return addDays(submittedAt, 5);
}

/**
 * Has the review deadline passed, so the evidence auto-accepts?
 * Auto acceptance is not the same as review and is never counted as it (2, 5.1.7).
 */
export function isAutoAcceptDue(args: {
  status: "submitted" | "reviewed" | "auto_accepted" | "rejected";
  reviewDueAt: Date;
  now: Date;
}): boolean {
  if (args.status !== "submitted") return false;
  return args.now.getTime() >= args.reviewDueAt.getTime();
}

export interface ReviewDecision {
  action: "accept" | "reject" | "downgrade";
  reason?: string;
}

export interface ReviewResult {
  ok: boolean;
  error?: string;
  /** Points are reversed on rejection and on downgrade after auto acceptance. */
  reversePoints: boolean;
  /** True when a rejection reopens the mission for a single resubmission. */
  reopenForResubmission: boolean;
}

/**
 * Validate a review decision, 6.7.
 *
 * A rejection without a written reason is refused, because a learner who is
 * told nothing cannot improve. A downgrade of an auto-accepted item is allowed
 * but needs a reason and is logged.
 */
export function validateReview(decision: ReviewDecision): ReviewResult {
  const reason = (decision.reason ?? "").trim();

  if (decision.action === "accept") {
    return { ok: true, reversePoints: false, reopenForResubmission: false };
  }

  if (reason.length < 10) {
    return {
      ok: false,
      error: "A reason of at least 10 characters is needed so the learner can act on it.",
      reversePoints: false,
      reopenForResubmission: false,
    };
  }

  if (decision.action === "reject") {
    return {
      ok: true,
      reversePoints: true,
      reopenForResubmission: true,
    };
  }

  return { ok: true, reversePoints: true, reopenForResubmission: false };
}

/**
 * Whether a learner's evidence counts as human checked, for coverage.
 * Rejected items count, because a person did look at them (5.1.7).
 */
export function countsAsHumanChecked(status: string): boolean {
  return status === "reviewed" || status === "rejected";
}

// ----------------------------------------------------------------- wording

/**
 * The support message shown when a distress keyword matches, 6.6.
 *
 * It names no manager, no employer, and no jurisdiction-specific service,
 * because the operator may be wrong about the country and a wrong referral is
 * worse than a general one.
 */
export const SUPPORT_MESSAGE =
  "It sounds like you may be going through something difficult. You do not have to handle it alone. Please speak to someone you trust. If you are in immediate danger, contact your local emergency services.";

/**
 * Screen mission text for distress keywords, 6.6.
 *
 * This runs whether or not coaching is enabled, because the trigger is the
 * learner's words rather than the coaching feature.
 */
const DISTRESS_KEYWORDS = [
  "kill myself",
  "suicide",
  "suicidal",
  "end my life",
  "want to die",
  "self harm",
  "self-harm",
  "hurt myself",
  "no reason to live",
  "better off dead",
];

export function screenForDistress(text: string): {
  flagged: boolean;
  matched: string[];
} {
  const lower = text.toLowerCase();
  const matched = DISTRESS_KEYWORDS.filter((k) => lower.includes(k));
  return { flagged: matched.length > 0, matched };
}
// ------------------------------------------------------------- reviewer queue

export interface ReviewQueueItem {
  submissionId: string;
  learnerLabel: string;
  missionTitle: string;
  submittedAt: Date;
  reviewDueAt: Date;
  /** True for the first mission, or when the sampler chose it (5.1.7). */
  flagged: boolean;
  /** True when the item has passed its deadline and will auto accept. */
  overdue: boolean;
}

/**
 * Order the reviewer queue, 6.7 step 1: earliest deadline first, flagged items
 * ahead of unflagged items that share a deadline.
 *
 * The deadline leads because an item that auto accepts was never reviewed, and
 * auto acceptance is not review (2, 5.1.7). Flagged items break the tie so a
 * sampled or first item is never lost behind routine ones.
 */
export function orderReviewQueue(
  items: ReviewQueueItem[],
  now: Date,
): ReviewQueueItem[] {
  return [...items]
    .map((item) => ({
      ...item,
      overdue: now.getTime() >= item.reviewDueAt.getTime(),
    }))
    .sort((a, b) => {
      const due = a.reviewDueAt.getTime() - b.reviewDueAt.getTime();
      if (due !== 0) return due;
      if (a.flagged !== b.flagged) return a.flagged ? -1 : 1;
      return a.submittedAt.getTime() - b.submittedAt.getTime();
    });
}