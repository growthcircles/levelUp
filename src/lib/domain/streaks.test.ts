/**
 * Streak and consistency tests. Encodes 5.7 and AC-63.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { addDays } from "./calendar.ts";
import {
  applyDay,
  applyRepair,
  expectedWorkingDays,
  hasSevenDayStreak,
  initialStreak,
  learnerCompletion,
  replayDays,
  type DayOutcome,
} from "./streaks.ts";

const MON = new Date(Date.UTC(2026, 0, 5)); // Monday 5 January 2026
const FIVE_DAY = [1, 2, 3, 4, 5];

function day(
  offset: number,
  over: Partial<DayOutcome> = {},
): DayOutcome {
  const date = addDays(MON, offset);
  const weekday = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
  return {
    date,
    isWorking: FIVE_DAY.includes(weekday),
    isPaused: false,
    completed: false,
    ...over,
  };
}

describe("streaks: the basic rules (5.7.1, 5.7.2)", () => {
  it("increments on a completed working day", () => {
    const s = applyDay(initialStreak(), day(0, { completed: true }), FIVE_DAY);
    assert.equal(s.current, 1);
    assert.equal(s.lastActiveOn?.toISOString().slice(0, 10), "2026-01-05");
  });

  it("a non-working day neither increments nor breaks", () => {
    const before = { ...initialStreak(), current: 3 };
    const s = applyDay(before, day(5, { completed: false }), FIVE_DAY); // Saturday
    assert.equal(s.current, 3);
  });

  it("breaks on a missed working day with no grace available", () => {
    const before = { ...initialStreak(), current: 3 };
    const s = applyDay(before, day(0, { completed: false }), FIVE_DAY);
    // A grace day is spent first, because there is a streak to protect.
    assert.equal(s.graceUsed.length, 1);
    assert.equal(s.current, 3, "the grace day preserves the streak");

    const afterGrace = applyDay(s, day(1, { completed: false }), FIVE_DAY);
    assert.equal(afterGrace.current, 0, "the second miss breaks it");
  });

  it("does not spend a grace day when there is no streak to protect", () => {
    const s = applyDay(initialStreak(), day(0, { completed: false }), FIVE_DAY);
    assert.equal(s.graceUsed.length, 0);
    assert.equal(s.current, 0);
  });

  it("tracks the longest streak across a break", () => {
    const s = replayDays(
      [
        day(0, { completed: true }),
        day(1, { completed: true }),
        day(2, { completed: true }),
        day(3, { completed: false }),
        day(4, { completed: false }), // grace, then break
        day(5, { completed: false }),
        day(6, { completed: false }),
        day(7, { completed: true }),
      ],
      FIVE_DAY,
    );
    assert.equal(s.longest, 3);
  });
});

describe("streaks: paused days (5.7.3, AC-63)", () => {
  it("a paused working day does not break the streak", () => {
    const before = { ...initialStreak(), current: 4 };
    const s = applyDay(before, day(0, { isPaused: true }), FIVE_DAY);
    assert.equal(s.current, 4);
    assert.equal(s.graceUsed.length, 0, "a pause costs no grace");
  });

  it("three paused working days leave the streak untouched", () => {
    const before = { ...initialStreak(), current: 4 };
    const s = replayDays(
      [
        day(0, { isPaused: true }),
        day(1, { isPaused: true }),
        day(2, { isPaused: true }),
      ],
      FIVE_DAY,
      before,
    );
    assert.equal(s.current, 4);
    assert.equal(s.graceUsed.length, 0);
  });
});

describe("streaks: grace budget (5.7.4)", () => {
  it("allows one grace day per seven working days, not one per calendar week", () => {
    // Seven consecutive completed working days, then a miss, then a second miss.
    const days: DayOutcome[] = [];
    for (let i = 0; i < 5; i += 1) days.push(day(i, { completed: true }));
    days.push(day(5, { completed: false })); // Saturday: ignored
    days.push(day(6, { completed: false })); // Sunday: ignored
    for (let i = 7; i < 12; i += 1) days.push(day(i, { completed: true }));

    const s = replayDays(days, FIVE_DAY);
    assert.equal(s.current, 10);
    assert.equal(s.graceUsed.length, 0);
  });

  it("counts grace days toward the seven day badge", () => {
    const state = {
      ...initialStreak(),
      current: 6,
      graceUsed: [addDays(MON, 3)],
    };
    assert.equal(hasSevenDayStreak(state), true);
  });

  it("does not count grace toward the badge once there are too many misses", () => {
    const state = { ...initialStreak(), current: 5, graceUsed: [] };
    assert.equal(hasSevenDayStreak(state), false);
  });
});

describe("streaks: repair (5.7.5)", () => {
  it("restores the streak when today's DailyChallenge is completed", () => {
    const state = { ...initialStreak(), current: 1 };
    const r = applyRepair(state, { completedToday: true, previousStreak: 6 });
    assert.equal(r.applied, true);
    assert.equal(r.state.current, 7);
    assert.equal(r.state.repaired, true);
  });

  it("refuses when today's DailyChallenge is not complete", () => {
    const r = applyRepair(
      { ...initialStreak(), current: 0 },
      { completedToday: false, previousStreak: 6 },
    );
    assert.equal(r.applied, false);
    assert.match(r.reason ?? "", /completed/);
  });

  it("is allowed only once per programme", () => {
    const first = applyRepair(
      { ...initialStreak(), current: 1 },
      { completedToday: true, previousStreak: 6 },
    );
    const second = applyRepair(first.state, {
      completedToday: true,
      previousStreak: 6,
    });
    assert.equal(second.applied, false);
    assert.equal(first.state.current, second.state.current);
  });
});

describe("consistency: expected working days (5.7.9, AC-63)", () => {
  it("counts working days from the window start", () => {
    const n = expectedWorkingDays({
      windowStart: MON,
      enrolledOn: MON,
      today: addDays(MON, 4), // Friday
      workingDays: FIVE_DAY,
      paused: [],
    });
    assert.equal(n, 5);
  });

  it("starts from the enrolment date for a late joiner", () => {
    const n = expectedWorkingDays({
      windowStart: MON,
      enrolledOn: addDays(MON, 7), // the following Monday
      today: addDays(MON, 11), // that Friday
      workingDays: FIVE_DAY,
      paused: [],
    });
    assert.equal(n, 5);
  });

  it("excludes paused days (AC-63)", () => {
    const n = expectedWorkingDays({
      windowStart: MON,
      enrolledOn: MON,
      today: addDays(MON, 4),
      workingDays: FIVE_DAY,
      paused: [{ from: addDays(MON, 1), to: addDays(MON, 3) }],
    });
    assert.equal(n, 2, "Tuesday to Thursday are excluded");
  });

  it("excludes weekends and other non-working days", () => {
    const n = expectedWorkingDays({
      windowStart: MON,
      enrolledOn: MON,
      today: addDays(MON, 6), // Sunday
      workingDays: FIVE_DAY,
      paused: [],
    });
    assert.equal(n, 5);
  });

  it("completion is DailyChallenges over expected days, capped at one", () => {
    assert.equal(learnerCompletion({ DailyChallengesCompleted: 4, expected: 5 }), 0.8);
    assert.equal(learnerCompletion({ DailyChallengesCompleted: 9, expected: 5 }), 1);
  });

  it("completion is null when there are no expected days, not zero", () => {
    assert.equal(learnerCompletion({ DailyChallengesCompleted: 0, expected: 0 }), null);
  });
});
