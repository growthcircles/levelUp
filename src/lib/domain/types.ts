/**
 * Domain types, mirroring 03-design-document.md v1.13.
 * Pure data. No database or framework imports anywhere under src/lib/domain.
 */

export type IntervalProfile = "short" | "medium" | "long";

export type Confidence = "not_sure" | "fairly_sure" | "certain";

/** A question as the scheduling engine sees it. The answer is never needed here. */
export interface QuestionRef {
  id: string;
  topicId: string;
  /** Which programme owns it, so a merged DailyChallenge can attribute each item. */
  programmeId: string;
  difficulty: 1 | 2 | 3;
  teachFirst: boolean;
  /** Interaction type, so a round can mix types instead of serving one first. */
  questionType?: string;
}

/** Per-learner scheduling state for one question (question_states). */
export interface QuestionState {
  questionId: string;
  rung: number;
  correctsSincePromotion: number;
  dueDate: Date;
  lastSeenOn: Date | null;
  timesSeen: number;
  timesCorrect: number;
  firstCorrect: boolean | null;
  probeGapSeen: number;
}

/** The outcome of one attempt, as it affects scheduling. */
export interface AttemptOutcome {
  correct: boolean;
  confidence: Confidence;
  /** True when a teaching card was on screen immediately before this attempt. */
  taughtExposure: boolean;
  /** True for an early review of an item not yet due (5.2.12). */
  practice: boolean;
  /** True for the final end-of-programme re-test DailyChallenge. */
  baseline: boolean;
}

export interface DailyChallengeCandidate {
  question: QuestionRef;
  state: QuestionState | null;
  /** Recent accuracy in the question's topic, 0 to 1, or null when unseen. */
  topicAccuracy: number | null;
  /** Recent overall accuracy, used to set the target difficulty. */
  recentAccuracy: number | null;
  /** True when a boost is active for this question's topic today. */
  boosted: boolean;
}

export interface DailyChallengePlanItem {
  questionId: string;
  /** Why this item was chosen. Determines points, accuracy and retention rules. */
  slot: "due" | "new" | "probe" | "practice" | "repeat";
  topicId: string;
}

export interface ConstructBurstOptions {
  DailyChallengeSize: number;
  /** Calendar date of the DailyChallenge, in the organisation timezone. */
  today: Date;
  /** Probe gap for this programme, from the interval profile. */
  probeGapDays: number;
  /** True for the learner's first ever DailyChallenge: it may be all new (5.3.3). */
  firstBurst: boolean;
  /** Number of topics published in scope, for the four-topic rule (5.3.10). */
  topicCount: number;
  /** Deterministic seed so DailyChallenges are reproducible in tests. */
  random?: () => number;
  /**
   * Question ids the learner has already seen (for the "repeat" tier). The
   * design wants only a small number of repeats: at most `repeatAllowance`
   * items are taken from this set, and only when they exist.
   */
  repeatQuestionIds?: string[];
}
