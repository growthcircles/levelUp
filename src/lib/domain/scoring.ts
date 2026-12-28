/**
 * DailyChallenge scoring, 5.1 and AC-55.
 *
 * Kept out of the route so it can be tested. The rule that matters: a probe
 * attempt is scored exactly like any other, because a learner who is being
 * measured must not be penalised for being measured. Probes are reported
 * separately, but they are not excluded from the score.
 *
 * A baseline DailyChallenge still counts attempts for the score of that DailyChallenge, but the
 * completion awards no points at all (AC-66), which is handled by the caller.
 */

export interface ScorableAttempt {
  correct: boolean;
  isBaseline: boolean;
  isProbe?: boolean;
  isPractice?: boolean;
}

export interface DailyChallengeScore {
  /** Points from correct answers in this DailyChallenge: ten each. */
  score: number;
  /** Attempts that counted toward the score. */
  scored: number;
  correct: number;
  /** How many of the scored attempts were probes, for reporting. */
  probes: number;
}

/**
 * Score a DailyChallenge.
 *
 * Baseline attempts are excluded, because a starting check is not performance.
 * Probes and practice attempts are included: the document is explicit that a
 * probe is served and scored like any other item.
 */
export function scoreBurst(attempts: ScorableAttempt[]): DailyChallengeScore {
  const counted = attempts.filter((a) => !a.isBaseline);
  const correct = counted.filter((a) => a.correct).length;
  const probes = counted.filter((a) => a.isProbe === true).length;

  return {
    score: correct * 10,
    scored: counted.length,
    correct,
    probes,
  };
}
