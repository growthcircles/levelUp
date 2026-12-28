/**
 * Leaderboard, 03-design-document.md 5.8.
 *
 * Weekly, within one cohort, reset at the organisation's week start. Two boards:
 * top of the week and most improved. Cumulative points are never ranked (5.8.7),
 * because a learner who joined late can never win a cumulative board and the
 * board stops meaning anything.
 */

import { addDays } from "./calendar.ts";

export interface WeeklyPoints {
  learnerId: string;
  /** Display label, already masked or chosen by the learner. */
  displayName: string;
  points: number;
  /** True when the learner opted out of public display (5.8.6). */
  optedOut: boolean;
}

export interface LeaderboardRow {
  /** Null when the learner is hidden from public display. */
  rank: number | null;
  displayName: string;
  points: number;
  isYou: boolean;
}

export interface Leaderboard {
  weekStart: Date;
  /** Top ten of the public board, opt-outs removed. */
  top: LeaderboardRow[];
  /** The viewer's own row, whether or not they are public. */
  you: LeaderboardRow | null;
}

const TOP_N = 10;

/** Order by points, highest first, then by name so the order is stable. */
function ranked(rows: WeeklyPoints[]): WeeklyPoints[] {
  return [...rows].sort(
    (a, b) => b.points - a.points || a.displayName.localeCompare(b.displayName),
  );
}

/**
 * Build the leaderboard for one cohort and one week.
 *
 * A learner who opted out is removed from the public list but still sees their
 * own position, which is the exact behaviour 5.8.6 asks for.
 */
export function buildLeaderboard(args: {
  weekStart: Date;
  points: WeeklyPoints[];
  viewerId: string;
}): Leaderboard {
  const ordered = ranked(args.points);

  // Rank before filtering, so a hidden learner still knows their true position.
  const withRanks = ordered.map((row, index) => ({ ...row, rank: index + 1 }));

  const publicRows = withRanks.filter((r) => !r.optedOut);
  const top: LeaderboardRow[] = publicRows.slice(0, TOP_N).map((r) => ({
    rank: r.rank,
    displayName: r.displayName,
    points: r.points,
    isYou: r.learnerId === args.viewerId,
  }));

  const mine = withRanks.find((r) => r.learnerId === args.viewerId);
  const you: LeaderboardRow | null = mine
    ? {
        rank: mine.rank,
        displayName: mine.displayName,
        points: mine.points,
        isYou: true,
      }
    : null;

  return { weekStart: args.weekStart, top, you };
}

export interface ImprovementRow {
  learnerId: string;
  displayName: string;
  thisWeek: number;
  lastWeek: number;
  /** Positive means more points this week than last. */
  change: number;
  optedOut: boolean;
}

/**
 * Most improved, comparing this week with the previous week (5.8.4).
 *
 * Only learners who appear in both weeks are compared, because a learner with
 * no previous week has no improvement to measure, only a first week.
 */
export function mostImproved(args: {
  thisWeek: WeeklyPoints[];
  lastWeek: WeeklyPoints[];
  limit?: number;
}): ImprovementRow[] {
  const previous = new Map(args.lastWeek.map((p) => [p.learnerId, p.points]));
  const rows: ImprovementRow[] = [];

  for (const current of args.thisWeek) {
    const before = previous.get(current.learnerId);
    if (before === undefined) continue;
    rows.push({
      learnerId: current.learnerId,
      displayName: current.displayName,
      thisWeek: current.points,
      lastWeek: before,
      change: current.points - before,
      optedOut: current.optedOut,
    });
  }

  return rows
    .filter((r) => !r.optedOut && r.change > 0)
    .sort((a, b) => b.change - a.change || a.displayName.localeCompare(b.displayName))
    .slice(0, args.limit ?? TOP_N);
}

/**
 * The next week start, for the reset job.
 * Kept here so the reset and the board cannot disagree about the boundary.
 */
export function nextWeekStart(weekStart: Date): Date {
  return addDays(weekStart, 7);
}