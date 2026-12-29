/**
 * DailyChallenge session state machine, 03-design-document.md 5.2 and 6.5.
 *
 * The order is fixed by the spec: teaching card where one applies, then the
 * question, then confidence, then the answer, then feedback. Confidence comes
 * BEFORE the answer, because asking afterwards tells you nothing: the learner
 * already knows whether they were right (5.2).
 *
 * This is a pure reducer so the whole flow can be tested without a browser, and
 * so the screen components stay dumb.
 */

import type { Confidence } from "./types.ts";
import type {
  QuestionType,
  QuestionBody,
  FillBlankBody,
  OrderingBody,
  CategoriseBody,
} from "./question-types.ts";

export type Phase =
  | "card"
  | "question"
  | "confidence"
  | "submitting"
  | "feedback"
  | "offline_saved"
  | "complete"
  | "error";

export interface SessionQuestion {
  id: string;
  stem: string;
  questionType: QuestionType;
  body: QuestionBody;
  /** Options in presented order. The learner's index is this array's index. */
  options: string[];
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

export interface Feedback {
  correct: boolean;
  /**
   * Index of the correct option in the served order, which is the order the
   * learner saw and the one `SessionQuestion.options` is in.
   */
  correctServedIndex: number;
  /** Served positions of every correct option, for a multiple choice reveal. */
  correctServedIndices?: number[];
  /** The correct option text. Preferred over indexing, so a reveal cannot drift. */
  correctText?: string;
  explanation: string;
  teachback: string | null;
}

export interface DailyChallengeState {
  DailyChallengeId: string;
  isBaseline: boolean;
  questions: SessionQuestion[];
  /** Index of the question in play. Equals questions.length when complete. */
  index: number;
  phase: Phase;
  selectedIndex: number | null; // single_choice
  selectedIndices: number[]; // multi_choice
  values: string[]; // fill_blank
  order: number[]; // ordering
  bucketByItem: number[]; // categorise
  confidence: Confidence | null;
  feedback: Feedback | null;
  /** Recorded answers, keyed by question id, so a resume can skip them. */
  answers: Record<string, { correct: boolean; confidence: Confidence }>;
  /** True when at least one answer was saved on the phone for later upload. */
  offline?: boolean;
  /** Card IDs whose video has been fully watched (blocks card dismissal). */
  videoCompleted: string[];
  error: string | null;
}

export type DailyChallengeAction =
  | { type: "dismiss_card" }
  | { type: "mark_video_complete"; cardId: string }
  | { type: "select_option"; index: number }
  | { type: "toggle_option"; index: number }
  | { type: "confirm_selection" }
  | { type: "set_value"; blankIndex: number; value: string }
  | { type: "move_item"; fromIndex: number; toIndex: number }
  | { type: "toggle_rank"; itemIndex: number }
  | { type: "assign_bucket"; itemIndex: number; bucketIndex: number }
  | { type: "set_confidence"; confidence: Confidence }
  | { type: "grade_succeeded"; feedback: Feedback }
  | { type: "answer_saved_offline" }
  | { type: "grade_failed"; message: string }
  | { type: "advance" }
  | { type: "retry" }
  /**
   * The server says this item was already answered, which happens when a DailyChallenge
   * is resumed after an interrupted session. The item is skipped without a
   * score. Without this action the learner would be stuck on "saving", because
   * `advance` is only accepted from the feedback phase.
   */
  | { type: "skip_answered"; questionId: string };

/** Phase for a question, given whether its card should be shown first. */
function entryPhase(
  q: SessionQuestion | undefined,
  showCard: boolean,
  completedCardIds: string[] = [],
): Phase {
  if (!q) return "complete";
  if (!showCard || !q.teachFirst || !q.cardId) return "question";
  // A video card only shows until the learner has watched it.
  if (q.cardType === "video") {
    return completedCardIds.includes(q.cardId as string) ? "question" : "card";
  }
  return "card";
}

/**
 * Build a fresh session. `alreadyAnswered` lets a resumed DailyChallenge skip questions
 * that were answered before the app was closed (AC-52: no answer is lost).
 */
export function startSession(args: {
  DailyChallengeId: string;
  isBaseline: boolean;
  questions: SessionQuestion[];
  alreadyAnswered?: Record<string, { correct: boolean; confidence: Confidence }>;
}): DailyChallengeState {
  const answers = args.alreadyAnswered ?? {};
  const firstUnanswered = args.questions.findIndex((q) => !answers[q.id]);

  if (firstUnanswered === -1) {
    return {
      DailyChallengeId: args.DailyChallengeId,
      isBaseline: args.isBaseline,
      questions: args.questions,
      index: args.questions.length,
      phase: "complete",
      selectedIndex: null,
      selectedIndices: [],
      values: [],
      order: [],
      bucketByItem: [],
      confidence: null,
      feedback: null,
      answers,
      videoCompleted: [],
      offline: undefined,
      error: null,
    };
  }

  const q = args.questions[firstUnanswered];
  return {
    DailyChallengeId: args.DailyChallengeId,
    isBaseline: args.isBaseline,
    questions: args.questions,
    index: firstUnanswered,
    phase: entryPhase(q, true),
    selectedIndex: null,
    selectedIndices: [],
    values: [],
    order: [],
    bucketByItem: [],
    confidence: null,
    feedback: null,
    answers,
    videoCompleted: [],
    offline: undefined,
    error: null,
  };
}

/** The question in play, or undefined when the DailyChallenge is finished. */
export function currentQuestion(state: DailyChallengeState): SessionQuestion | undefined {
  return state.questions[state.index];
}

/** How many questions have been answered, for the progress bar. */
export function answeredCount(state: DailyChallengeState): number {
  return Object.keys(state.answers).length;
}

/** Correct answers so far. Probes count, because they are real answers. */
export function correctCount(state: DailyChallengeState): number {
  return Object.values(state.answers).filter((a) => a.correct).length;
}

/**
 * Whether the learner can advance. The reducer refuses anything else, so a
 * double tap cannot skip feedback.
 */
export function canAdvance(state: DailyChallengeState): boolean {
  return state.phase === "feedback" || state.phase === "offline_saved";
}

export function reducer(state: DailyChallengeState, action: DailyChallengeAction): DailyChallengeState {
  switch (action.type) {
    case "dismiss_card": {
      // Only meaningful while a card is showing.
      // If the current question has a video card, require it to be completed first.
      if (state.phase !== "card") return state;
      const q = currentQuestion(state);
      if (q?.cardType === "video" && !state.videoCompleted.includes(q.cardId ?? "")) {
        return state;
      }
      return { ...state, phase: "question" };
    }

    case "mark_video_complete": {
      // Remember this card's video has been watched so dismissal is allowed.
      return {
        ...state,
        videoCompleted: [...state.videoCompleted, action.cardId],
      };
    }

    case "select_option": {
      // An option can only be chosen while the question is unanswered.
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q) return state;
      if (action.index < 0 || action.index >= q.options.length) return state;
      return { ...state, selectedIndex: action.index, phase: "confidence" };
    }

    case "toggle_option": {
      // Only meaningful while a question is unanswered.
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q || q.questionType !== "multi_choice") return state;
      if (action.index < 0 || action.index >= q.options.length) return state;
      const next = [...state.selectedIndices];
      const i = next.indexOf(action.index);
      if (i === -1) next.push(action.index);
      else next.splice(i, 1);
      // Toggling stays in the question phase: a multi choice needs every
      // option tapped before the learner moves on.
      return { ...state, selectedIndices: next };
    }

    case "confirm_selection": {
      // Multi choice, fill in the blank and ordering questions collect
      // their selection while the phase stays "question"; this action moves
      // to the confidence phase once the learner is done.
      if (state.phase !== "question") return state;
      return { ...state, phase: "confidence" };
    }

    case "set_value": {
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q || q.questionType !== "fill_blank") return state;
      if (action.blankIndex < 0 || action.blankIndex >= (q.body as FillBlankBody).accepted.length)
        return state;
      const next = [...state.values];
      next[action.blankIndex] = action.value;
      // Filling stays in the question phase: a fill in the blank needs every
      // blank answered before the learner moves on.
      return { ...state, values: next };
    }

    case "move_item": {
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q || q.questionType !== "ordering") return state;
      const next = [...state.order];
      // Initialize order if empty.
      if (next.length === 0) {
        next.push(...Array.from({ length: (q.body as OrderingBody).items.length }, (_, i) => i));
      }
      if (
        action.fromIndex < 0 ||
        action.fromIndex >= next.length ||
        action.toIndex < 0 ||
        action.toIndex >= next.length
      ) {
        return state;
      }
      const [removed] = next.splice(action.fromIndex, 1);
      next.splice(action.toIndex, 0, removed as number);
      return { ...state, order: next };
    }

    case "toggle_rank": {
      // Tap-to-rank: tapping a choice appends it as the next rank (1, 2, 3 ...);
      // tapping a ranked choice removes it and the later ranks close up.
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q || q.questionType !== "ordering") return state;
      const itemCount = (q.body as OrderingBody).items.length;
      if (action.itemIndex < 0 || action.itemIndex >= itemCount) return state;
      if (state.order.includes(action.itemIndex)) {
        return { ...state, order: state.order.filter((i) => i !== action.itemIndex) };
      }
      return { ...state, order: [...state.order, action.itemIndex] };
    }

    case "assign_bucket": {
      if (state.phase !== "question") return state;
      const q = currentQuestion(state);
      if (!q || q.questionType !== "categorise") return state;
      const categorise = q.body as CategoriseBody;
      if (action.itemIndex < 0 || action.itemIndex >= categorise.items.length)
        return state;
      if (action.bucketIndex < 0 || action.bucketIndex >= categorise.buckets.length)
        return state;
      const next = [...state.bucketByItem];
      next[action.itemIndex] = action.bucketIndex;
      return { ...state, bucketByItem: next };
    }

    case "set_confidence": {
      // Confidence is only captured between choosing an option and submitting.
      // A second tap is refused by this guard, because the phase has already
      // moved to "submitting".
      if (state.phase !== "confidence") return state;
      const q = currentQuestion(state);
      const hasSelection =
        state.selectedIndex !== null ||
        state.selectedIndices.length > 0 ||
        state.values.length > 0 ||
        state.order.length > 0 ||
        state.bucketByItem.length > 0;
      // Some question types (e.g. fill_blank) allow selecting nothing as a valid
      // answer, so confidence may proceed with an empty response.
      const qType = q?.questionType ?? "single_choice";
      if (!hasSelection && qType === "single_choice") return state;
      return { ...state, confidence: action.confidence, phase: "submitting" };
    }

    case "grade_succeeded": {
      // Only apply a result to the question that is actually in play.
      if (state.phase !== "submitting" && state.phase !== "error") return state;
      const q = currentQuestion(state);
      if (!q || state.confidence === null) return state;
      return {
        ...state,
        phase: "feedback",
        feedback: action.feedback,
        error: null,
        answers: {
          ...state.answers,
          [q.id]: { correct: action.feedback.correct, confidence: state.confidence },
        },
      };
    }

    case "answer_saved_offline": {
      // The phone has no connection. Count the item as answered locally so the
      // learner can finish the DailyChallenge; it uploads when the connection returns.
      if (state.phase !== "submitting") return state;
      const q = currentQuestion(state);
      if (!q || state.confidence === null) return state;
      return {
        ...state,
        phase: "offline_saved",
        offline: true,
        error: null,
        answers: {
          ...state.answers,
          [q.id]: { correct: false, confidence: state.confidence },
        },
      };
    }

    case "grade_failed": {
      if (state.phase !== "submitting") return state;
      return { ...state, phase: "error", error: action.message };
    }

    case "retry": {
      // From an error, go back to where the learner can submit again.
      if (state.phase !== "error") return state;
      return { ...state, phase: "confidence", error: null };
    }

    case "skip_answered": {
      // Accepted from the answering phases, because the deadlock this fixes
      // happens before feedback is reached. Never from feedback: a late
      // duplicate reply must not advance past the result the learner is
      // reading.
      if (state.phase !== "submitting" && state.phase !== "confidence") {
        return state;
      }
      // Only skip if it refers to the question actually in play. A late reply
      // for a question the learner has already moved past must not advance the
      // DailyChallenge a second time, which would hide the next question's feedback.
      const inPlay = state.questions[state.index];
      if (!inPlay || inPlay.id !== action.questionId) return state;
      const nextIndex = state.index + 1;
      const nextQuestion = state.questions[nextIndex];
      return {
        ...state,
        index: nextIndex,
        phase: entryPhase(nextQuestion, true, state.videoCompleted),
        selectedIndex: null,
        confidence: null,
        feedback: null,
        error: null,
      };
    }

    case "advance": {
      if (state.phase !== "feedback" && state.phase !== "offline_saved") {
        return state;
      }
      const nextIndex = state.index + 1;
      const next = state.questions[nextIndex];
      return {
        ...state,
        index: nextIndex,
        phase: entryPhase(next, true, state.videoCompleted),
        selectedIndex: null,
        selectedIndices: [],
        values: [],
        order: [],
        bucketByItem: [],
        confidence: null,
        feedback: null,
        error: null,
      };
    }

    default:
      return state;
  }
}

/** Everything the completion screen needs. */
export function summarise(state: DailyChallengeState): {
  total: number;
  answered: number;
  correct: number;
  percent: number;
  complete: boolean;
} {
  const total = state.questions.length;
  const answered = answeredCount(state);
  const correct = correctCount(state);
  return {
    total,
    answered,
    correct,
    percent: total === 0 ? 0 : Math.round((correct / total) * 100),
    complete: answered >= total,
  };
}
