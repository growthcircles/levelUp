/**
 * Spacing engine, 03-design-document.md 5.2.
 *
 * The rules are small and exact, which is why they live here with tests rather
 * than inside a request handler.
 *
 * Promotion (5.2, 5.2.4):
 *   required = 2 when rung = 0 and no correct since the last promotion, else 1.
 *   Correct: counter += 1; on reaching required, rung += 1 (capped) and reset.
 *   Wrong: counter = 0, rung = 0, due tomorrow.
 *   Experience: due = today + interval[rung] using the rung AFTER promotion.
 *
 * A taught first exposure (5.4.1, G-05) sets rung 0, a due date and last seen,
 * but does NOT increment the counter. That is why the teach-first path reaches
 * the top rung one day later than the test-first path.
 *
 * Practice (5.2.12) changes nothing at all.
 */

import { addDays } from "./calendar.ts";
import type {
  AttemptOutcome,
  IntervalProfile,
  QuestionState,
} from "./types.ts";

/** Intervals by rung, and the probe gap, per 5.2. */
export const INTERVALS: Record<IntervalProfile, readonly number[]> = {
  short: [1, 2, 4, 8],
  medium: [1, 3, 7, 14],
  long: [1, 3, 7, 16, 35],
} as const;

export const PROBE_GAP: Record<IntervalProfile, number> = {
  short: 3,
  medium: 7,
  long: 14,
} as const;

export function intervalFor(profile: IntervalProfile, rung: number): number {
  const table = INTERVALS[profile];
  const idx = Math.min(Math.max(rung, 0), table.length - 1);
  return table[idx] as number;
}

export function topRung(profile: IntervalProfile): number {
  return INTERVALS[profile].length - 1;
}

/** Choose a profile from programme length, per 5.2.2. */
export function profileForLength(lengthDays: number): IntervalProfile {
  if (lengthDays <= 14) return "short";
  if (lengthDays <= 28) return "medium";
  return "long";
}

/** Fresh state for an item the learner has not met. */
export function initialState(questionId: string, today: Date): QuestionState {
  return {
    questionId,
    rung: 0,
    correctsSincePromotion: 0,
    dueDate: addDays(today, 0),
    lastSeenOn: null,
    timesSeen: 0,
    timesCorrect: 0,
    firstCorrect: null,
    probeGapSeen: 0,
  };
}

export interface ApplyResult {
  state: QuestionState;
  /** True when this attempt moved the item up a rung. */
  promoted: boolean;
  /** True when the attempt was a confidence gap: certain and wrong. */
  confidenceGap: boolean;
  /** True when this attempt was excluded from the headline measures. */
  excludedFromAccuracy: boolean;
}

/**
 * Apply one attempt to a scheduling state.
 *
 * `today` is the organisation-local date of the attempt. Returns a new state;
 * never mutates the input.
 */
export function applyAttempt(
  state: QuestionState,
  outcome: AttemptOutcome,
  profile: IntervalProfile,
  today: Date,
): ApplyResult {
  const top = topRung(profile);

  // Practice changes no scheduling state at all (5.2.12).
  if (outcome.practice) {
    return {
      state: { ...state, lastSeenOn: state.lastSeenOn },
      promoted: false,
      confidenceGap: false,
      excludedFromAccuracy: true,
    };
  }

  // Baseline is a measurement, not training: it awards no points and creates no
  // scheduling state (AC-66). The caller records the attempt; the item is still
  // new to the programme.
  if (outcome.baseline) {
    return {
      state,
      promoted: false,
      confidenceGap: false,
      excludedFromAccuracy: true,
    };
  }

  const seenBefore = state.lastSeenOn !== null || state.timesSeen > 0;

  // A taught first exposure sets state but is not an unaided attempt, so it
  // does not count as a correct (5.4.1, G-05).
  if (outcome.taughtExposure) {
    if (!seenBefore) {
      const next: QuestionState = {
        ...state,
        rung: 0,
        correctsSincePromotion: 0,
        dueDate: addDays(today, intervalFor(profile, 0)),
        lastSeenOn: today,
        timesSeen: 0, // not a knowledge attempt
      };
      return {
        state: next,
        promoted: false,
        confidenceGap: false,
        excludedFromAccuracy: true,
      };
    }
    // A card shown again on an item already met is treated as an ordinary
    // review, because it is no longer a first exposure.
  }

  if (outcome.correct) {
    const required = state.rung === 0 && state.correctsSincePromotion === 0 ? 2 : 1;
    let counter = state.correctsSincePromotion + 1;
    let rung = state.rung;
    let promoted = false;
    if (counter >= required) {
      rung = Math.min(rung + 1, top);
      counter = 0;
      promoted = true;
    }
    const next: QuestionState = {
      ...state,
      rung,
      correctsSincePromotion: counter,
      dueDate: addDays(today, intervalFor(profile, rung)),
      lastSeenOn: today,
      timesSeen: state.timesSeen + 1,
      timesCorrect: state.timesCorrect + 1,
      firstCorrect: state.firstCorrect ?? true,
    };
    return {
      state: next,
      promoted,
      confidenceGap: false,
      excludedFromAccuracy: false,
    };
  }

  // Wrong, at any confidence (5.2.6).
  const next: QuestionState = {
    ...state,
    rung: 0,
    correctsSincePromotion: 0,
    dueDate: addDays(today, intervalFor(profile, 0)),
    lastSeenOn: today,
    timesSeen: state.timesSeen + 1,
    firstCorrect: state.firstCorrect ?? false,
  };
  return {
    state: next,
    promoted: false,
    confidenceGap: outcome.confidence === "certain",
    excludedFromAccuracy: false,
  };
}

/** An item is mastered when it sits at the top rung of its profile (glossary). */
export function isMastered(
  state: QuestionState,
  profile: IntervalProfile,
): boolean {
  return state.rung >= topRung(profile);
}

/** An item is due when its due date is on or before today. */
export function isDue(state: QuestionState, today: Date): boolean {
  return state.dueDate.getTime() <= today.getTime();
}