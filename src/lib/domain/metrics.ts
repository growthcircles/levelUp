/**
 * Measures, 03-design-document.md 5.1, and uncertainty, 8.14.
 *
 * This module is the honest-measurement core. Every figure here has a stated
 * denominator, and every proportion can be reported with a Wilson interval.
 *
 * Attempt classification, stated once so callers cannot disagree with it:
 *
 *   baseline   the standalone opening DailyChallenge. A measurement, never training.
 *              Excluded from every accuracy and from points (AC-66, G-07).
 *   taught     the attempt immediately after a teaching card. Not an unaided
 *              attempt, so it is excluded from accuracy and does not count as a
 *              correct (5.4.1, 5.1.3, G-05).
 *   practice   an early review of an item not yet due. Earns points, changes no
 *              scheduling state, and is excluded from the headline.
 *   probe      a delayed measurement attempt. The only source of Retention.
 *
 * The first unaided attempt on an item is therefore the first attempt that is
 * none of baseline, taught or practice.
 */

import type { Confidence } from "./types.ts";

export interface AttemptRecord {
  questionId: string;
  correct: boolean;
  confidence: Confidence;
  isProbe: boolean;
  isPractice: boolean;
  isTaughtExposure: boolean;
  isBaseline: boolean;
  learnerId: string;
  /**
   * The rung after this attempt, when known. Used to derive mastery from the
   * evidence rather than asserting it. Optional because not every caller needs
   * it and older call sites predate the reporting use.
   */
  rungAfter?: number | null;
  /** Option index chosen, when the caller needs choice distribution analysis. */
  answeredIndex?: number;
}

export interface Counts {
  n: number;
  correct: number;
}

/**
 * 95 per cent Wilson score interval for a proportion.
 * Chosen over the normal approximation because every proportion here can sit
 * near 0 or 1 (8.14.1).
 */
export function wilsonForProportion(
  p: number,
  n: number,
  z = 1.96,
): { low: number; high: number } | null {
  if (n <= 0) return null;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half =
    (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

export function wilsonInterval(
  correct: number,
  n: number,
  z = 1.96,
): { low: number; high: number } | null {
  if (n <= 0) return null;
  return wilsonForProportion(correct / n, n, z);
}

/** A reported proportion. `indicative` follows 8.14.3. */
export interface Proportion {
  label: string;
  value: number | null;
  n: number;
  interval: { low: number; high: number } | null;
  /** True when n is below 30, so the figure must be labelled indicative. */
  indicative: boolean;
  /** True when there was no data at all, so the figure is withheld. */
  withheld: boolean;
  withheldReason?: string;
  /** Present on calibration: lower is better, so the sense is stated. */
  lowerIsBetter?: boolean;
}

function proportion(
  label: string,
  c: Counts,
  opts: { minN?: number; lowerIsBetter?: boolean } = {},
): Proportion {
  const minN = opts.minN ?? 1;
  const base = opts.lowerIsBetter ? { lowerIsBetter: true } : {};
  if (c.n < minN) {
    return {
      label,
      value: null,
      n: c.n,
      interval: null,
      indicative: true,
      withheld: true,
      withheldReason:
        c.n === 0
          ? "no observations"
          : `only ${c.n} observations, minimum is ${minN}`,
      ...base,
    };
  }
  return {
    label,
    value: c.correct / c.n,
    n: c.n,
    interval: wilsonInterval(c.correct, c.n),
    indicative: c.n < 30,
    withheld: false,
    ...base,
  };
}

export interface MeasureSet {
  firstAttemptAccuracy: Proportion;
  allAttemptAccuracy: Proportion;
  confidentAccuracy: Proportion;
  retention: Proportion;
  calibration: Proportion;
  completion: Proportion;
  missionEvidenceSubmitted: Proportion;
  reviewedEvidence: Proportion;
  blendedCoverage: Proportion;
  mandatoryCoverage: Proportion;
  sampledCoverage: Proportion;
  reviewAcceptance: Proportion;
  reapplication: Proportion;
}

export interface MissionCounts {
  /** Missions opened for this learner, including any since expired. */
  opened: number;
  /** Distinct missions submitted in any status. */
  submitted: number;
  /** First missions due, and how many of those a human reviewed. */
  firstDue: number;
  firstReviewed: number;
  /** Missions after the first, due and reviewed. */
  laterDue: number;
  laterReviewed: number;
  /** Distinct submissions by status. These sum to `submitted`. */
  reviewed: number;
  rejected: number;
  autoAccepted: number;
  pendingAtClose: number;
}

export interface MeasureInputs {
  attempts: AttemptRecord[];
  DailyChallengesCompleted: number;
  DailyChallengesExpected: number;
  missions: MissionCounts;
  followupsAnswered: number;
  followupsApplied: number;
}

/** Which attempts count as the first unaided attempt on each item. */
export function firstUnaidedAttemptIds(attempts: AttemptRecord[]): Set<string> {
  const seen = new Set<string>();
  for (const a of attempts) {
    if (a.isBaseline || a.isTaughtExposure || a.isPractice) continue;
    if (!seen.has(a.questionId)) seen.add(a.questionId);
  }
  return seen;
}

/**
 * Compute every published measure. No composite score is produced, by design
 * (5.1.1): a single number nobody can audit was the competitor's weakness.
 */
export function computeMeasures(input: MeasureInputs): MeasureSet {
  const firstSeen = new Set<string>();
  const firstAttempts: AttemptRecord[] = [];
  const allAttempts: AttemptRecord[] = [];
  const certainAttempts: AttemptRecord[] = [];
  const probeAttempts: AttemptRecord[] = [];

  for (const a of input.attempts) {
    if (a.isBaseline || a.isTaughtExposure) continue;
    if (!a.isPractice && !a.isProbe && !firstSeen.has(a.questionId)) {
      firstSeen.add(a.questionId);
      firstAttempts.push(a);
    }
    if (!a.isProbe) allAttempts.push(a);
    if (a.isProbe) probeAttempts.push(a);
    if (a.confidence === "certain") certainAttempts.push(a);
  }

  const count = (xs: AttemptRecord[]): Counts => ({
    n: xs.length,
    correct: xs.filter((x) => x.correct).length,
  });

  const m = input.missions;

  // Calibration is the error rate among certain attempts: lower is better.
  const certainWrong = certainAttempts.filter((a) => !a.correct).length;
  const calibration = proportion(
    "Calibration, certain and wrong",
    { n: certainAttempts.length, correct: certainWrong },
    { lowerIsBetter: true },
  );

  // The denominator is missions opened, including expired, so letting a
  // mission lapse cannot improve the figure (C12, 5.5.10).
  const missionEvidenceSubmitted = proportion("Mission evidence submitted", {
    n: m.opened,
    correct: m.submitted,
  });

  const reviewedEvidence = proportion("Reviewed evidence", {
    n: m.opened,
    correct: m.reviewed,
  });

  // Blended coverage is flattered by mandatory first-mission review, which is
  // why the Evidence level test uses sampled coverage instead (5.1.7, F-03).
  const humanChecked = m.reviewed + m.rejected;
  const blendedCoverage = proportion("Blended review coverage", {
    n: humanChecked + m.autoAccepted + m.pendingAtClose,
    correct: humanChecked,
  });

  const mandatoryCoverage = proportion("Mandatory review coverage", {
    n: m.firstDue,
    correct: m.firstReviewed,
  });

  const sampledCoverage = proportion("Sampled review coverage", {
    n: m.laterDue,
    correct: m.laterReviewed,
  });

  const reviewAcceptance = proportion("Review acceptance", {
    n: m.reviewed + m.rejected,
    correct: m.reviewed,
  });

  return {
    firstAttemptAccuracy: proportion(
      "First-attempt accuracy",
      count(firstAttempts),
    ),
    allAttemptAccuracy: proportion("All-attempt accuracy", count(allAttempts)),
    confidentAccuracy: proportion(
      "Confident accuracy",
      {
        n: firstAttempts.length,
        correct: firstAttempts.filter((a) => a.confidence === "certain" && a.correct)
          .length,
      },
    ),
    retention: proportion("Retention, probe attempts", count(probeAttempts)),
    calibration,
    completion: proportion("Completion", {
      n: input.DailyChallengesExpected,
      correct: input.DailyChallengesCompleted,
    }),
    missionEvidenceSubmitted,
    reviewedEvidence,
    blendedCoverage,
    mandatoryCoverage,
    sampledCoverage,
    reviewAcceptance,
    reapplication: proportion("Reapplication", {
      n: input.followupsAnswered,
      correct: input.followupsApplied,
    }),
  };
}

/**
 * Knowledge gain, 5.1.5. Uses the same items at baseline and at the end re-test.
 * Withheld below 20 matched attempts (5.1.14, AC-81).
 */
export function knowledgeGain(
  baseline: Array<{ questionId: string; correct: boolean }>,
  endRetest: Array<{ questionId: string; correct: boolean }>,
): {
  gain: number | null;
  matched: number;
  baselineAccuracy: number | null;
  endAccuracy: number | null;
  withheld: boolean;
  limitation: string;
} {
  const baselineById = new Map(baseline.map((a) => [a.questionId, a.correct]));
  const matched = endRetest.filter((a) => baselineById.has(a.questionId));
  const limitation =
    "Change on a repeated test. Repeating the same items inflates the gain, so this is not a measure of durable learning.";

  if (matched.length < 20) {
    return {
      gain: null,
      matched: matched.length,
      baselineAccuracy: null,
      endAccuracy: null,
      withheld: true,
      limitation,
    };
  }
  const baseCorrect = matched.filter(
    (a) => baselineById.get(a.questionId) === true,
  ).length;
  const endCorrect = matched.filter((a) => a.correct).length;
  const baselineAccuracy = baseCorrect / matched.length;
  const endAccuracy = endCorrect / matched.length;
  return {
    gain: endAccuracy - baselineAccuracy,
    matched: matched.length,
    baselineAccuracy,
    endAccuracy,
    withheld: false,
    limitation,
  };
}

/**
 * The Evidence level reported to clients, 5.1.14. Computed, never asserted, and
 * distinct from the game Level in levels.ts.
 */
export type EvidenceLevel = 0 | 1 | null;

export function evidenceLevel(args: {
  missionsSubmittedAny: number;
  sampledCoverage: number | null;
  reviewAcceptance: number | null;
}): { level: EvidenceLevel; label: string; reason: string } {
  if (args.missionsSubmittedAny < 1) {
    return {
      level: null,
      label: "No evidence yet",
      reason: "No mission evidence has been submitted",
    };
  }
  const coverage = args.sampledCoverage ?? 0;
  const acceptance = args.reviewAcceptance ?? 0;
  if (coverage >= 0.25 && acceptance >= 0.8) {
    return {
      level: 1,
      label: "Evidence level 1, sampled review",
      reason: `Sampled coverage ${(coverage * 100).toFixed(0)} per cent and acceptance ${(acceptance * 100).toFixed(0)} per cent`,
    };
  }
  return {
    level: 0,
    label: "Evidence level 0, submitted not verified",
    reason: `Sampled coverage ${(coverage * 100).toFixed(0)} per cent or acceptance ${(acceptance * 100).toFixed(0)} per cent below the level 1 threshold of 25 and 80`,
  };
}

/** The limitations block required on every digest (5.1.13, 6.11). */
export const LIMITATIONS_BLOCK = [
  "Phase 1 does not measure on-the-job application, only mission evidence submitted and how much of it a human reviewed.",
  "There is no link to sales outcomes.",
  "Retention is item-based and labelled by its gap.",
  "Knowledge gain is change on a repeated test, not proof of causation. There is no control group.",
] as const;
