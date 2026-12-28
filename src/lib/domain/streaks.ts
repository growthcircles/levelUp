/**
 * Streaks and consistency, 03-design-document.md 5.7.
 *
 * The rules look small and are not. A non-working day must not break a streak,
 * a paused day must not either, one grace day per seven working days is
 * tolerated, and one repair per programme is allowed. Each of those is a
 * separate refusal case, and each one shipped wrong in the competitor's app.
 */

import { addDays, isWorkingDay } from "./calendar.ts";

export interface DayOutcome {
  /** Organisation-local date. */
  date: Date;
  /** True when this date is a working day for this learner (5.7.8). */
  isWorking: boolean;
  /** True when the learner was paused on this date (5.7.3). */
  isPaused: boolean;
  /** True when a DailyChallenge was completed on this date. */
  completed: boolean;
}

export interface StreakState {
  current: number;
  longest: number;
  lastActiveOn: Date | null;
  /** Dates on which a grace day was applied, for audit and for the budget. */
  graceUsed: Date[];
  /** True once the single permitted repair has been spent (5.7.5). */
  repaired: boolean;
}

export function initialStreak(): StreakState {
  return {
    current: 0,
    longest: 0,
    lastActiveOn: null,
    graceUsed: [],
    repaired: false,
  };
}

const GRACE_WINDOW_WORKING_DAYS = 7;
const GRACE_PER_WINDOW = 1;

/**
 * Count working days in the trailing window that already took a grace day.
 * The budget is one per seven consecutive working days, not one per week.
 */
function graceUsedInWindow(
  graceUsed: Date[],
  upTo: Date,
  workingDays: number[],
): number {
  let workingSeen = 0;
  let cursor = addDays(upTo, -1);
  let used = 0;
  while (workingSeen < GRACE_WINDOW_WORKING_DAYS - 1) {
    if (isWorkingDay(cursor, workingDays)) {
      workingSeen += 1;
      if (graceUsed.some((g) => g.getTime() === cursor.getTime())) used += 1;
    }
    cursor = addDays(cursor, -1);
    // A year of scanning is enough to prove no grace was used; beyond that the
    // learner has been inactive long enough that a new streak should start.
    if (workingSeen === 0 && addDays(upTo, -370).getTime() > cursor.getTime()) break;
  }
  return used;
}

/**
 * Apply one day to a streak.
 *
 * A non-working day and a paused day both leave the streak untouched: neither
 * increments nor breaks (5.7.2, 5.7.3). A missed working day either spends a
 * grace day or breaks the streak, and a grace day preserves the streak without
 * incrementing it, because no DailyChallenge was completed.
 */
export function applyDay(
  state: StreakState,
  day: DayOutcome,
  workingDays: number[],
): StreakState {
  if (!day.isWorking || day.isPaused) {
    return state;
  }

  if (day.completed) {
    const current = state.current + 1;
    return {
      ...state,
      current,
      longest: Math.max(state.longest, current),
      lastActiveOn: day.date,
    };
  }

  // A missed working day. A grace day is only worth spending where there is a
  // streak to protect.
  const used = graceUsedInWindow(state.graceUsed, day.date, workingDays);
  if (state.current > 0 && used < GRACE_PER_WINDOW) {
    return {
      ...state,
      graceUsed: [...state.graceUsed, day.date],
      longest: Math.max(state.longest, state.current),
    };
  }

  return {
    ...state,
    current: 0,
    longest: Math.max(state.longest, state.current),
  };
}

/** Fold a run of days into a streak, in date order. */
export function replayDays(
  days: DayOutcome[],
  workingDays: number[],
  from: StreakState = initialStreak(),
): StreakState {
  return [...days]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .reduce((state, day) => applyDay(state, day, workingDays), from);
}

export interface RepairResult {
  state: StreakState;
  applied: boolean;
  reason?: string;
}

/**
 * Apply the single permitted streak repair, 5.7.5.
 *
 * It is spent when a returning learner completes that day's DailyChallenge, which is the
 * point: the repair is a reward for coming back, not a switch they can flick
 * before they leave.
 */
export function applyRepair(
  state: StreakState,
  args: {
    /** True when the learner completed a DailyChallenge today. */
    completedToday: boolean;
    /** The streak value before the break, from the stored record. */
    previousStreak: number;
  },
): RepairResult {
  if (state.repaired) {
    return { state, applied: false, reason: "The repair has already been used on this programme." };
  }
  if (!args.completedToday) {
    return {
      state,
      applied: false,
      reason: "A repair is applied when today's DailyChallenge is completed.",
    };
  }
  const restored = state.current + args.previousStreak;
  return {
    state: {
      ...state,
      current: restored,
      longest: Math.max(state.longest, restored),
      repaired: true,
    },
    applied: true,
  };
}

/** True when the streak has earned the seven day badge, counting grace days (5.7.4). */
export function hasSevenDayStreak(state: StreakState): boolean {
  return state.current + state.graceUsed.length >= 7;
}

// ------------------------------------------------------------- consistency

/**
 * Expected working days for a learner, 5.7.9.
 *
 * Counts from the later of the window start and the enrolment date, excludes
 * non-working days, and excludes paused intervals. This is the denominator for
 * every per-learner completion figure, so it must be computed the same way
 * everywhere.
 */
export function expectedWorkingDays(args: {
  windowStart: Date;
  enrolledOn: Date;
  /** Organisation-local today. */
  today: Date;
  workingDays: number[];
  /** Inclusive paused intervals. */
  paused: Array<{ from: Date; to: Date }>;
}): number {
  const start =
    args.enrolledOn.getTime() > args.windowStart.getTime()
      ? args.enrolledOn
      : args.windowStart;

  let count = 0;
  let cursor = start;
  const end = args.today;

  while (cursor.getTime() <= end.getTime()) {
    if (isWorkingDay(cursor, args.workingDays)) {
      const paused = args.paused.some(
        (p) =>
          cursor.getTime() >= p.from.getTime() && cursor.getTime() <= p.to.getTime(),
      );
      if (!paused) count += 1;
    }
    cursor = addDays(cursor, 1);
  }
  return count;
}

/**
 * Completion for one learner: DailyChallenges completed over expected working days.
 * Paused days are in neither the numerator nor the denominator (AC-63).
 */
export function learnerCompletion(args: {
  DailyChallengesCompleted: number;
  expected: number;
}): number | null {
  if (args.expected <= 0) return null;
  return Math.min(1, args.DailyChallengesCompleted / args.expected);
}
