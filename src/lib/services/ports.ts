/**
 * Repository ports for the DailyChallenge service.
 *
 * The service depends on these interfaces, never on Supabase directly, so the
 * whole request path is testable against an in-memory implementation and the
 * database layer stays replaceable.
 *
 * Note the deliberate split between presentation data (no answers) and grading
 * data (answers). Only the grading path can see `correctIndex`, and it is never
 * returned to the client (AC-12).
 */

import type {
  DailyChallengeCandidate,
  Confidence,
  IntervalProfile,
  QuestionState,
} from "../domain/types.ts";
import type { QuestionType, QuestionBody, QuestionAnswer } from "../domain/question-types.ts";

export interface EnrolmentContext {
  enrolmentId: string;
  cohortId: string;
  programmeId: string;
  mode: "reinforcement" | "standalone";
  intervalProfile: IntervalProfile;
  probeGapDays: number;
  DailyChallengeSize: number;
  /** Working days resolved at enrolment (5.7.8). */
  calendarDays: number[];
  windowStart: Date;
  windowEnd: Date;
}

/** Presentation data: what the learner needs to see. No answer. */
export interface QuestionPresentation {
  id: string;
  programmeId: string;
  stem: string;
  teachFirst: boolean;
  cardId: string | null;
  questionType: QuestionType;
  /** Type-specific body (options, items+buckets, prompt+accepted, items+order). */
  body: QuestionBody;
}

/** Grading data: contains the answer. Server side only. */
export interface QuestionForGrading {
  id: string;
  questionType: QuestionType;
  /** Type-specific correct answer (index, indices, values, order, bucketByItem). */
  correctAnswer: QuestionAnswer;
  explanation: string;
  /** Feedback shown when the answer is right (falls back to explanation). */
  feedbackCorrect?: string | null;
  /** Feedback shown when the answer is wrong (falls back to explanation). */
  feedbackIncorrect?: string | null;
  teachback: string | null;
  /** Type-specific body for rendering the correct answer text. */
  body: QuestionBody;
}

export interface DailyChallengeRow {
  id: string;
  learnerId: string;
  localDate: Date;
  /** The programme this DailyChallenge belongs to, so each course has its own DailyChallenge. */
  programmeId: string | null;
  isBaseline: boolean;
  status: "open" | "completed" | "abandoned";
  cohortIds: string[];
}

export interface StoredBurstItem {
  questionId: string;
  position: number;
  isProbe: boolean;
  /** True for a Quick Refresh repeat (wrong + Very sure in the previous round). */
  isRepeat?: boolean;
  /** Canonical option indices in the presented order (5.3.13). */
  optionOrder: number[];
  cohortId: string | null;
}

export interface AttemptSnapshot {
  /** The learner's response, shape depends on question type. */
  response: { index?: number; indices?: number[]; values?: string[]; order?: number[]; bucketByItem?: number[] };
  correct: boolean;
}

export interface DailyChallengeRepository {
  /** Live enrolments for a learner, with cohort and programme settings. */
  getEnrolments(learnerId: string): Promise<EnrolmentContext[]>;

  /** Every published candidate question across those enrolments. */
  getCandidates(
    learnerId: string,
    enrolmentIds: string[],
    today: Date,
  ): Promise<DailyChallengeCandidate[]>;

  /** Distinct topics published across these programmes, for the four-topic rule. */
  countTopics(programmeIds: string[]): Promise<number>;

  findBurst(
    learnerId: string,
    localDate: Date,
    programmeId?: string,
  ): Promise<DailyChallengeRow | null>;

  findBurstById(DailyChallengeId: string): Promise<DailyChallengeRow | null>;

  getBurstItems(DailyChallengeId: string): Promise<StoredBurstItem[]>;

  createBurst(args: {
    learnerId: string;
    localDate: Date;
    programmeId?: string;
    isBaseline: boolean;
    cohortIds: string[];
  }): Promise<DailyChallengeRow>;

  saveItems(DailyChallengeId: string, items: StoredBurstItem[]): Promise<void>;

  /** Presentation rows, no answers. */
  getPresentations(questionIds: string[]): Promise<QuestionPresentation[]>;

  /** Grading rows, with answers. Server side only. */
  getQuestionsForGrading(questionIds: string[]): Promise<QuestionForGrading[]>;

  getQuestionState(
    learnerId: string,
    questionId: string,
  ): Promise<QuestionState | null>;

  hasAttempt(DailyChallengeId: string, questionId: string): Promise<boolean>;

  /** The recorded answer for a DailyChallenge item, so a repeat reply can be idempotent. */
  getAttempt(DailyChallengeId: string, questionId: string): Promise<AttemptSnapshot | null>;

  /**
   * Every answer already recorded for a DailyChallenge, keyed by question id, so a
   * resumed session can start at the first unanswered question (AC-52: no answer
   * is lost). Only questions the learner has already answered appear, so this
   * never reveals an answer the learner has not yet given.
   */
  getAnsweredItems(
    DailyChallengeId: string,
  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;

  /**
   * Question ids the learner has answered wrongly, ordered by confidence
   * ("certain" first, then "fairly_sure", then "not_sure"). Only the top 2 are taken
   * per DailyChallenge as repeats; the rest remain available for future days.
   * This ensures a higher proportion of new questions (6) and that repeats are
   * deliberately revisits from high-confidence mistakes.
   */
  getWrongAnswersByConfidence(learnerId: string): Promise<string[]>;

  saveAttempt(args: {
    learnerId: string;
    DailyChallengeId: string;
    questionId: string;
    confidence: Confidence;
    /** The learner's response, shape depends on question type. */
    response: { index?: number; indices?: number[]; values?: string[]; order?: number[]; bucketByItem?: number[] };
    correct: boolean;
    cardShown: boolean;
    isProbe: boolean;
    isTaughtExposure: boolean;
    isPractice: boolean;
    isBaseline: boolean;
    rungBefore: number | null;
    rungAfter: number | null;
  }): Promise<void>;

  saveQuestionState(learnerId: string, state: QuestionState): Promise<void>;

  completeBurst(
    DailyChallengeId: string,
    score: number,
    durationMs: number,
  ): Promise<void>;

  /** True when this learner has any completed DailyChallenge in these programmes. */
  hasCompletedAnyBurst(
    learnerId: string,
    programmeIds: string[],
  ): Promise<boolean>;
}
