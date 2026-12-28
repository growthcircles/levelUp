/**
 * Leaderboard tests. Encodes 5.8, AC-38 and AC-39.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { addDays } from "./calendar.ts";
import {
  buildLeaderboard,
  mostImproved,
  nextWeekStart,
  type WeeklyPoints,
} from "./leaderboard.ts";

const WEEK = new Date(Date.UTC(2026, 0, 5)); // Monday 5 January 2026

function p(
  learnerId: string,
  points: number,
  over: Partial<WeeklyPoints> = {},
): WeeklyPoints {
  return {
    learnerId,
    displayName: `Learner ${learnerId}`,
    points,
    optedOut: false,
    ...over,
  };
}

describe("leaderboard: ranking (5.8.3, 5.8.5)", () => {
  it("ranks by points, highest first", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "c",
      points: [p("a", 50), p("b", 120), p("c", 90)],
    });
    // A public row carries no learner id at all, which is why the display name
    // is the only handle available here.
    assert.deepEqual(
      board.top.map((r) => r.displayName),
      ["Learner b", "Learner c", "Learner a"],
    );
    assert.equal(board.top[0]?.rank, 1);
    assert.equal(board.top[0]?.points, 120);
  });

  it("shows at most ten", () => {
    const points = Array.from({ length: 15 }, (_, i) => p(`l${i}`, 15 - i));
    const board = buildLeaderboard({ weekStart: WEEK, viewerId: "l0", points });
    assert.equal(board.top.length, 10);
  });

  it("is stable for equal points, so the order does not jitter on refresh", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("b", 10), p("a", 10), p("c", 10)],
    });
    assert.deepEqual(
      board.top.map((r) => r.displayName),
      ["Learner a", "Learner b", "Learner c"],
    );
  });
});

describe("leaderboard: opt out (5.8.6, AC-39)", () => {
  it("removes an opted out learner from the public list", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "z",
      points: [p("a", 100, { optedOut: true }), p("b", 90)],
    });
    assert.equal(board.top.some((r) => r.displayName === "Learner a"), false);
    assert.equal(board.top.length, 1);
  });

  it("still shows the opted out learner their own position", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("a", 100, { optedOut: true }), p("b", 90)],
    });
    assert.ok(board.you);
    assert.equal(board.you?.rank, 1, "their true rank, not a filtered one");
    assert.equal(board.you?.isYou, true);
  });

  it("a visible learner sees their own row flagged", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "b",
      points: [p("a", 100), p("b", 90)],
    });
    assert.equal(board.top.find((r) => r.isYou)?.displayName, "Learner b");
    assert.equal(board.you?.rank, 2);
  });

  it("a learner not on the board sees no own row rather than a false one", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "absent",
      points: [p("a", 100)],
    });
    assert.equal(board.you, null);
  });
});

describe("leaderboard: weekly reset (5.8.2, AC-38)", () => {
  it("the week start is carried so the reset cannot disagree with the board", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("a", 1)],
    });
    assert.equal(board.weekStart.toISOString().slice(0, 10), "2026-01-05");
  });

  it("advances by exactly seven days", () => {
    assert.equal(
      nextWeekStart(WEEK).toISOString().slice(0, 10),
      "2026-01-12",
    );
  });

  it("does not carry points across weeks: a fresh board starts empty", () => {
    const board = buildLeaderboard({
      weekStart: nextWeekStart(WEEK),
      viewerId: "a",
      points: [],
    });
    assert.equal(board.top.length, 0);
    assert.equal(board.you, null);
  });
});

describe("leaderboard: most improved (5.8.4)", () => {
  const last = [p("a", 50), p("b", 100), p("c", 20)];
  const now = [p("a", 90), p("b", 60), p("c", 20), p("d", 80)];

  it("compares each learner with their own previous week", () => {
    const rows = mostImproved({ thisWeek: now, lastWeek: last });
    assert.equal(rows[0]?.learnerId, "a");
    assert.equal(rows[0]?.change, 40);
  });

  it("excludes learners who went down", () => {
    const rows = mostImproved({ thisWeek: now, lastWeek: last });
    assert.equal(rows.some((r) => r.learnerId === "b"), false);
  });

  it("excludes learners with no previous week, because there is nothing to improve on", () => {
    const rows = mostImproved({ thisWeek: now, lastWeek: last });
    assert.equal(rows.some((r) => r.learnerId === "d"), false);
  });

  it("excludes learners with no change", () => {
    const rows = mostImproved({ thisWeek: now, lastWeek: last });
    assert.equal(rows.some((r) => r.learnerId === "c"), false);
  });

  it("respects an opt out", () => {
    const opted = [{ ...p("a", 90, { optedOut: true }) }, p("c", 40)];
    const rows = mostImproved({ thisWeek: opted, lastWeek: last });
    assert.equal(rows.some((r) => r.learnerId === "a"), false);
  });

  it("honours a limit", () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      p(`m${i}`, 100 + i),
    );
    const previous = Array.from({ length: 15 }, (_, i) => p(`m${i}`, 10));
    const rows = mostImproved({
      thisWeek: many,
      lastWeek: previous,
      limit: 5,
    });
    assert.equal(rows.length, 5);
  });
});

describe("leaderboard: what must never appear (5.8.7, 5.1.2)", () => {
  it("ranks on weekly points only, so a cumulative total cannot be ranked", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("a", 5), p("b", 4)],
    });
    // A late joiner with fewer cumulative points can still lead the week.
    assert.equal(board.top[0]?.displayName, "Learner a");
    assert.equal(board.top[0]?.points, 5);
  });

  it("carries no level, badge or streak field into the board", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("a", 5)],
    });
    for (const row of [...board.top, ...(board.you ? [board.you] : [])]) {
      const keys = Object.keys(row);
      for (const forbidden of ["level", "badges", "streak", "cumulative"]) {
        assert.equal(keys.includes(forbidden), false, `found ${forbidden}`);
      }
    }
  });

  it("the week start survives a daylight saving change", () => {
    // London moves to BST on 29 March 2026, a Sunday, so the week start either
    // side is unaffected. The point is that the boundary is a date, not an hour.
    const before = new Date(Date.UTC(2026, 2, 23));
    assert.equal(
      nextWeekStart(before).toISOString().slice(0, 10),
      "2026-03-30",
    );
  });

  it("handles an empty cohort without throwing", () => {
    const board = buildLeaderboard({ weekStart: WEEK, viewerId: "x", points: [] });
    assert.deepEqual(board.top, []);
    assert.equal(board.you, null);
  });

  it("a week with one learner still ranks them first", () => {
    const board = buildLeaderboard({
      weekStart: WEEK,
      viewerId: "a",
      points: [p("a", 1)],
    });
    assert.equal(board.top[0]?.rank, 1);
  });

  it("uses addDays consistently for the next window", () => {
    assert.equal(
      addDays(WEEK, 7).getTime(),
      nextWeekStart(WEEK).getTime(),
    );
  });
});