/**
 * How points are earned. One place to change the numbers, so the awarding code
 * and any explanation stay in step.
 */
export const POINT_RULES = {
  /** Finishing a daily DailyChallenge. */
  DailyChallengeComplete: 5,
  /** Each correct answer. */
  correctAnswer: 10,
  /** Correct with full confidence on the first attempt. */
  confidentFirstAttempt: 5,
  /** A regular day: a working day with a completed DailyChallenge. */
  dailyActive: 2,
  /** A seven day streak. */
  streakSeven: 20,
  /** A mission whose evidence is accepted. */
  missionAccepted: 10,
  /** Finishing every topic in a course. */
  courseComplete: 25,
  /** A scenario card answered correctly on the first try. */
  scenarioCorrect: 5,
} as const;
