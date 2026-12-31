/**
 * DailyChallenge service, 03-design-document.md 5.3, 5.4 and 6.5.
 *
 * The most important guarantee in this file is AC-12: the payload sent to the
 * learner contains no correct answer, no correct index and no explanation. That
 * is enforced by `ServedQuestion`, which has no such fields, so the answer
 * cannot leak by accident. Answers are reachable only through
 * `getQuestionsForGrading`, which the grade path calls on the server.
 */

import { gatesEnforced } from "../config/instance.ts";
import { addDays } from "../domain/calendar.ts";
import { constructBurst } from "../domain/selection.ts";
import { applyAttempt, initialState } from "../domain/spacing.ts";
import { gradeResponse } from "../domain/question-types.ts";
import type { Confidence, IntervalProfile } from "../domain/types.ts";
import type { Response } from "../domain/question-types.ts";
import type {
  DailyChallengeRepository,
  EnrolmentContext,
  StoredBurstItem,
} from "./ports.ts";
import type { QuestionType, QuestionBody } from "../domain/question-types.ts";

/** What the learner receives for one question. No answers, by construction. */
export interface ServedQuestion {
  id: string;
  stem: string;
  questionType: QuestionType;
  body: QuestionBody;
  options?: string[]; // only for single/multi choice
  teachFirst: boolean;
  cardId: string | null;
  isProbe: boolean;
  /** True for a Quick Refresh repeat, so the runner can show the right label. */
  isRepeat?: boolean;
  /** Card type for teach-first cards. */
  cardType?: "text" | "video";
  /** Video source URL when cardType is "video". */
  videoUrl?: string;
  /** Poster image URL when cardType is "video". */
  posterUrl?: string;
}

export interface ServedBurst {
  DailyChallengeId: string;
  isBaseline: boolean;
  questions: ServedQuestion[];
  /**
   * The answers already recorded for this DailyChallenge, keyed by question id.
   * A resumed session starts at the first question missing from this map, so the
   * learner returns to where they left off rather than the beginning (AC-52).
   * Only answered questions appear, so no answer the learner has not given leaks.
   */
  answered: Record<string, { correct: boolean; confidence: Confidence }>;
}

export type ServeResult =
  | { kind: "served"; DailyChallenge: ServedBurst }
  | { kind: "already_completed"; nextAvailableOn: Date }
  | { kind: "no_access"; reason: string }
  | { kind: "nothing_to_serve"; reason: string };

export interface ServeOptions {
  /** Organisation-local date, per AC-51 and AC-52. */
  today: Date;
  /** Deterministic seed for tests. */
  random?: () => number;
  /**
   * When the learner is on several programmes, which one today's DailyChallenge is for.
   * Absent, the DailyChallenge serves from every open enrolment, which is the merged
   * behaviour (AC-15).
   */
  programmeId?: string;
  /**
   * A pre-ordered bank for a new burst (LevelUp Sprint): the whole lesson's
   * questions, grouped by topic screen, in topic order. When given, the burst
   * is built from this list instead of spaced selection — no per-topic cap and
   * no survey baseline. An existing burst for today is still resumed as-is.
   */
  questionOrder?: string[];
}

export interface AnswerInput {
  questionId: string;
  /** The learner's response, shape depends on question type. */
  response: Response;
  /** Stated before the answer, per 5.2. */
  confidence: Confidence;
  /** True when a teaching card was on screen immediately before. */
  cardShown: boolean;
}

export interface GradeOutcome {
  correct: boolean;
  /** The correct answer as text, ready to show. */
  correctText: string;
  /** What the learner gave, for a mirror in the feedback. */
  givenText: string;
  explanation: string;
  teachback: string | null;
  promoted: boolean;
  confidenceGap: boolean;
  correctServedIndex: number;
  /** Served positions of every correct option, for the multiple choice reveal. */
  correctServedIndices: number[];
  rungAfter: number;
}

/** Fisher-Yates, seeded so a resumed DailyChallenge presents the same order. */
function shuffledOrder(length: number, random: () => number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = order[i];
    const b = order[j];
    if (a !== undefined && b !== undefined) {
      order[i] = b;
      order[j] = a;
    }
  }
  return order;
}

function openEnrolments(
  enrolments: EnrolmentContext[],
  today: Date,
): EnrolmentContext[] {
  return enrolments.filter(
    (e) =>
      today.getTime() >= e.windowStart.getTime() &&
      today.getTime() <= e.windowEnd.getTime(),
  );
}

/**
 * Serve today's DailyChallenge, creating it if this is the first request and refusing a
 * second DailyChallenge on the same local date (AC-07).
 */
export async function serveBurst(
  repo: DailyChallengeRepository,
  learnerId: string,
  opts: ServeOptions,
): Promise<ServeResult> {
  const enrolments = await repo.getEnrolments(learnerId);
  if (enrolments.length === 0) {
    return { kind: "no_access", reason: "No live enrolment" };
  }

  // When the learner picked a course on the home screen, only that programme's
  // DailyChallenge is built. The merge behaviour (AC-15) stays for callers that pass no
  // course, which keeps the standalone path unchanged.
  const scoped = opts.programmeId
    ? enrolments.filter((e) => e.programmeId === opts.programmeId)
    : enrolments;

  let open = openEnrolments(scoped, opts.today);
  // The demo instance is gate-free: a cohort's dates never lock a learner out,
  // so every enrolment in scope stays open. Production enforces the window.
  if (open.length === 0 && !gatesEnforced()) {
    open = scoped;
  }
  if (open.length === 0) {
    return {
      kind: "no_access",
      reason: opts.programmeId
        ? "You are not enrolled on that course"
        : "Outside every cohort window",
    };
  }

  const random = opts.random ?? Math.random;
  const programmeIds = [...new Set(open.map((e) => e.programmeId))];
  const primary = open[0] as EnrolmentContext;

  let DailyChallengeId: string;
  let isBaseline: boolean;
  let items: StoredBurstItem[];

  // Each course has its own daily DailyChallenge, so the lookup is scoped to the
  // programme. Without a course param, the primary enrolment names it.
  const DailyChallengeProgrammeId = opts.programmeId ?? primary.programmeId;
  const existing = await repo.findBurst(learnerId, opts.today, DailyChallengeProgrammeId);
  if (existing) {
    if (existing.status === "completed") {
      // One DailyChallenge per local date. The learner is told when to return.
      return {
        kind: "already_completed",
        nextAvailableOn: addDays(opts.today, 1),
      };
    }
    DailyChallengeId = existing.id;
    isBaseline = existing.isBaseline;
    items = await repo.getBurstItems(DailyChallengeId);
  } else {
    const candidates = await repo.getCandidates(
      learnerId,
      open.map((e) => e.enrolmentId),
      opts.today,
    );
    if (candidates.length === 0) {
      return {
        kind: "nothing_to_serve",
        reason: "No published questions in scope",
      };
    }

    const byId = new Map(candidates.map((c) => [c.question.id, c]));

    // Why each item is on the burst: drives points, accuracy and retention.
    let planItems: Array<{
      questionId: string;
      slot: "due" | "new" | "probe" | "practice" | "repeat";
    }>;
    if (opts.questionOrder && opts.questionOrder.length > 0) {
      // A pre-ordered bank (LevelUp Sprint): every question of the lesson in
      // the given order — each topic screen's questions together — with no
      // spaced selection, no per-topic cap and no survey baseline. The runner
      // shows a topic's picture and explanation before its questions, so the
      // order here is the learning order.
      planItems = opts.questionOrder
        .filter((questionId) => byId.has(questionId))
        .map((questionId) => ({ questionId, slot: "new" as const }));
      isBaseline = false;
    } else {
      const isFirstEver = !(await repo.hasCompletedAnyBurst(learnerId, programmeIds));
      // The first DailyChallenge a learner ever takes is the pre-survey / baseline. It
      // measures where they start, awards nothing, and writes no scheduling
      // state — so after it they are done for the day, and the first lesson
      // opens the next day.
      isBaseline = isFirstEver;

      const topicCount = await repo.countTopics(programmeIds);
      const plan = constructBurst(candidates, {
        DailyChallengeSize: primary.DailyChallengeSize,
        today: opts.today,
        probeGapDays: primary.probeGapDays,
        firstBurst: isFirstEver,
        topicCount,
        random,
        repeatQuestionIds: await repo.getWrongAnswersByConfidence(learnerId),
      });
      planItems = plan.items;
    }

    if (planItems.length === 0) {
      return { kind: "nothing_to_serve", reason: "Selection produced no items" };
    }

    const created = await repo.createBurst({
      learnerId,
      localDate: opts.today,
      programmeId: DailyChallengeProgrammeId,
      isBaseline,
      cohortIds: [...new Set(open.map((e) => e.cohortId))],
    });
    DailyChallengeId = created.id;

    const presentations = await repo.getPresentations(
      planItems.map((i) => i.questionId),
    );
    const optionCountById = new Map(
      presentations.map((p) => [
        p.id,
        p.questionType === "single_choice" || p.questionType === "multi_choice"
          ? (p.body as { options: string[] }).options.length
          : 0,
      ]),
    );

    items = planItems.map((item, position) => {
      const cand = byId.get(item.questionId);
      const optionCount = optionCountById.get(item.questionId) ?? 3;
      return {
        questionId: item.questionId,
        position,
        isProbe: item.slot === "probe",
        isRepeat: item.slot === "repeat",
        optionOrder: shuffledOrder(optionCount, random),
        cohortId:
          open.find((e) => e.programmeId === cand?.question.programmeId)
            ?.cohortId ?? null,
      };
    });

    await repo.saveItems(DailyChallengeId, items);
  }

  // A resume serves the whole DailyChallenge, in the order it was built, plus the
  // answers already recorded. The client starts at the first unanswered question,
  // so the learner returns to the exact point they left off, and the progress
  // counter still reads the true size of the DailyChallenge. Sending the whole set
  // (rather than only the unanswered items) is what keeps that count honest.
  const answered = await repo.getAnsweredItems(DailyChallengeId);

  return {
    kind: "served",
    DailyChallenge: {
      DailyChallengeId,
      isBaseline,
      questions: await present(repo, items),
      answered,
    },
  };
}

/** Build the served payload, applying the stored option order where applicable. */
async function present(
  repo: DailyChallengeRepository,
  items: StoredBurstItem[],
): Promise<ServedQuestion[]> {
  const ids = items.map((i) => i.questionId);
  const presentations = await repo.getPresentations(ids);
  const gradingById = new Map(
    (await repo.getQuestionsForGrading(ids)).map((q) => [q.id, q]),
  );
  const presentationById = new Map(presentations.map((p) => [p.id, p]));

  const served: ServedQuestion[] = [];
  for (const item of items) {
    const p = presentationById.get(item.questionId);
    if (!p) continue;
    const q = gradingById.get(item.questionId);
    if (!q) continue;

    // Determine if this type has options, and if so, order them.
    let orderedOptions: string[] = [];
    if (q.questionType === "single_choice" || q.questionType === "multi_choice") {
      const b = q.body as { options: string[] };
      const options = b.options;
      orderedOptions = item.optionOrder.length === options.length
        ? item.optionOrder.map((i) => options[i] ?? "")
        : [...options];
    }

    served.push({
      id: p.id,
      stem: p.stem,
      questionType: p.questionType,
      body: p.body,
      options: orderedOptions,
      teachFirst: p.teachFirst,
      cardId: p.cardId,
      isProbe: item.isProbe,
      isRepeat: item.isRepeat ?? false,
    });
  }
  return served;
}

/**
 * Rebuild the feedback for an answer already recorded against this DailyChallenge.
 *
 * The answer endpoint is idempotent: a duplicate or retried request (a double
 * tap on a phone, or a reply lost on mobile data) gets the same result as the
 * first one instead of a bare "already answered", which the client used to
 * treat as a signal to skip the question and hide the feedback.
 */
export async function recordedFeedback(
  repo: DailyChallengeRepository,
  DailyChallengeId: string,
  questionId: string,
): Promise<{
  correct: boolean;
  correctText: string;
  givenText: string;
  explanation: string;
  teachback: string | null;
} | null> {
  const attempt = await repo.getAttempt(DailyChallengeId, questionId);
  if (!attempt) return null;

  const [q] = await repo.getQuestionsForGrading([questionId]);
  if (!q) return null;

  // Re-grade the stored response against the answer key.
  const result = gradeResponse(q.questionType, q.body, q.correctAnswer, attempt.response);

  return {
    correct: attempt.correct,
    correctText: result.correctText,
    givenText: result.givenText,
    explanation: attempt.correct
      ? (q.feedbackCorrect ?? q.explanation)
      : (q.feedbackIncorrect ?? q.explanation),
    teachback: attempt.correct ? null : q.teachback,
  };
}

/**
 * Grade one answer and return feedback. Feedback always includes the
 * explanation, and the teachback on a wrong answer (5.4.3).
 *
 * Returns null when the attempt already exists (AC-41) or the question is gone.
 */
export async function gradeAnswer(
  repo: DailyChallengeRepository,
  learnerId: string,
  DailyChallengeId: string,
  input: AnswerInput,
  ctx: {
    today: Date;
    intervalProfile: IntervalProfile;
    isPractice: boolean;
    isBaseline: boolean;
    isProbe: boolean;
    /**
     * The stored presentation order, canonical index at each served position.
     * The learner's index refers to the served order, so it must be mapped back
     * before it is compared with the canonical answer. Without this, every answer to a
     * shuffled question is graded against the wrong option.
     */
    optionOrder?: number[];
  },
): Promise<GradeOutcome | null> {
  if (await repo.hasAttempt(DailyChallengeId, input.questionId)) return null;

  const [q] = await repo.getQuestionsForGrading([input.questionId]);
  if (!q) return null;

  const prior = await repo.getQuestionState(learnerId, input.questionId);
  const base = prior ?? initialState(input.questionId, ctx.today);

  // Map the learner's served response to canonical indices for choice types.
  let response = input.response;
  if (ctx.optionOrder && ctx.optionOrder.length > 0) {
    if (q.questionType === "single_choice" && response.index !== undefined) {
      const canonical = ctx.optionOrder[response.index];
      if (canonical !== undefined) response = { ...response, index: canonical };
    } else if (q.questionType === "multi_choice" && response.indices) {
      const mapped = response.indices.map((i) => ctx.optionOrder?.[i] ?? i);
      response = { ...response, indices: mapped };
    }
  }

  // Grade using the domain function.
  const gradeResult = gradeResponse(q.questionType, q.body, q.correctAnswer, response);

  // A card shown immediately before is a taught first exposure, which sets
  // scheduling state but is not an unaided attempt (5.4.1, G-05).
  const isTaughtExposure =
    input.cardShown && prior === null && !ctx.isPractice;

  const result = applyAttempt(
    base,
    {
      correct: gradeResult.correct,
      confidence: input.confidence,
      taughtExposure: isTaughtExposure,
      practice: ctx.isPractice,
      baseline: ctx.isBaseline,
    },
    ctx.intervalProfile,
    ctx.today,
  );

  // Persist the canonical index, not the served position. The stored row is the
  // one `recordedFeedback` re-grades, so it must be comparable with the answer
  // key: the column `attempts.answered_index` holds the canonical index, and a
  // re-grade against a shuffled served index would name the wrong option (the
  // defect this whole path exists to prevent). `response` is already canonical
  // here, mapped through the stored presentation order above.
  const responseToStore: Response = {
    ...input.response,
    ...(q.questionType === "single_choice" && response.index !== undefined
      ? { index: response.index }
      : {}),
    ...(q.questionType === "multi_choice" && response.indices
      ? { indices: response.indices }
      : {}),
  };

  await repo.saveAttempt({
    learnerId,
    DailyChallengeId,
    questionId: q.id,
    confidence: input.confidence,
    response: responseToStore,
    correct: gradeResult.correct,
    cardShown: input.cardShown,
    isProbe: ctx.isProbe,
    isTaughtExposure,
    isPractice: ctx.isPractice,
    isBaseline: ctx.isBaseline,
    rungBefore: prior?.rung ?? null,
    rungAfter: result.state.rung,
  });

  // Practice and baseline change no scheduling state, so they are not persisted.
  // Served position(s) of the correct answer(s), for the client reveal.
  let correctServedIndex = 0;
  let correctServedIndices: number[] = [];
  if (ctx.optionOrder && ctx.optionOrder.length > 0) {
    if (q.questionType === "single_choice") {
      const a = q.correctAnswer as { correctIndex: number };
      if (typeof a.correctIndex === "number") {
        const pos = ctx.optionOrder.findIndex((i) => i === a.correctIndex);
        if (pos !== -1) correctServedIndex = pos;
      }
    } else if (q.questionType === "multi_choice") {
      const a = q.correctAnswer as { correctIndices: number[] };
      correctServedIndices = (a.correctIndices ?? [])
        .map((ci) => ctx.optionOrder?.findIndex((o) => o === ci) ?? -1)
        .filter((pos) => pos !== -1)
        .sort((x, y) => x - y);
    }
  }


  if (!ctx.isPractice && !ctx.isBaseline) {
    await repo.saveQuestionState(learnerId, result.state);
  }

  return {
    correct: gradeResult.correct,
    correctText: gradeResult.correctText,
    givenText: gradeResult.givenText,
    explanation: gradeResult.correct
      ? (q.feedbackCorrect ?? q.explanation)
      : (q.feedbackIncorrect ?? q.explanation),
    teachback: gradeResult.correct ? null : q.teachback,
    promoted: result.promoted,
    confidenceGap: result.confidenceGap,
    rungAfter: result.state.rung,
    correctServedIndex,
    correctServedIndices,
  };
}
