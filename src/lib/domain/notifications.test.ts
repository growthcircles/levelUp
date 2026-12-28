/**
 * Notification tests. Encodes 8.9 and AC-31 to AC-33.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { addDays } from "./calendar.ts";
import {
  buildClientCue,
  isFirstWorkingDayOfWeek,
  isInWeeklyFallback,
  shouldSendDailyNudge,
  shouldSendWeeklyFallback,
  shouldSendWindowNotice,
  type NudgeContext,
} from "./notifications.ts";

const FRI = new Date(Date.UTC(2026, 0, 9));
const MON = new Date(Date.UTC(2026, 0, 5));
const FIVE_DAY = [1, 2, 3, 4, 5];

function ctx(over: Partial<NudgeContext> = {}): NudgeContext {
  return {
    today: FRI,
    withinCohortWindow: true,
    DailyChallengeCompletedToday: false,
    isWorkingDay: true,
    isActive: true,
    contractExpired: false,
    consecutiveUnopened: 0,
    pushEnabled: true,
    streak: 3,
    ...over,
  };
}

describe("notifications: AC-31, no nudge when the DailyChallenge is done", () => {
  it("refuses when today's DailyChallenge is already complete", () => {
    const d = shouldSendDailyNudge(ctx({ DailyChallengeCompletedToday: true }));
    assert.equal(d.send, false);
    assert.match(d.reason, /already complete/);
  });

  it("sends when the DailyChallenge is outstanding", () => {
    const d = shouldSendDailyNudge(ctx());
    assert.equal(d.send, true);
    if (!d.send) return;
    assert.equal(d.kind, "daily_nudge");
  });
});

describe("notifications: AC-33, nothing outside the window", () => {
  it("refuses outside the cohort window", () => {
    const d = shouldSendDailyNudge(ctx({ withinCohortWindow: false }));
    assert.equal(d.send, false);
    assert.match(d.reason, /cohort window/);
  });

  it("refuses when the contract has expired, which outranks the cohort (6.10)", () => {
    const d = shouldSendDailyNudge(
      ctx({ contractExpired: true, withinCohortWindow: true }),
    );
    assert.equal(d.send, false);
    assert.match(d.reason, /contract/i);
  });

  it("refuses when the enrolment is not active", () => {
    assert.equal(shouldSendDailyNudge(ctx({ isActive: false })).send, false);
  });

  it("the weekly fallback also respects the window", () => {
    const d = shouldSendWeeklyFallback({
      ctx: ctx({ consecutiveUnopened: 5, withinCohortWindow: false }),
      isFirstWorkingDayOfWeek: true,
    });
    assert.equal(d.send, false);
  });
});

describe("notifications: AC-32, drop to weekly rather than stopping", () => {
  it("stops the daily nudge after three unopened", () => {
    const d = shouldSendDailyNudge(ctx({ consecutiveUnopened: 3 }));
    assert.equal(d.send, false);
    assert.match(d.reason, /weekly/);
  });

  it("still sends daily at two unopened", () => {
    assert.equal(shouldSendDailyNudge(ctx({ consecutiveUnopened: 2 })).send, true);
  });

  it("enters the fallback at the threshold", () => {
    assert.equal(isInWeeklyFallback(ctx({ consecutiveUnopened: 3 })), true);
    assert.equal(isInWeeklyFallback(ctx({ consecutiveUnopened: 2 })), false);
  });

  it("the fallback sends on the first working day of the week", () => {
    const d = shouldSendWeeklyFallback({
      ctx: ctx({ consecutiveUnopened: 4 }),
      isFirstWorkingDayOfWeek: true,
    });
    assert.equal(d.send, true);
  });

  it("the fallback does not send on other days", () => {
    const d = shouldSendWeeklyFallback({
      ctx: ctx({ consecutiveUnopened: 4 }),
      isFirstWorkingDayOfWeek: false,
    });
    assert.equal(d.send, false);
  });

  it("the fallback is silent when the DailyChallenge is done", () => {
    const d = shouldSendWeeklyFallback({
      ctx: ctx({ consecutiveUnopened: 4, DailyChallengeCompletedToday: true }),
      isFirstWorkingDayOfWeek: true,
    });
    assert.equal(d.send, false);
  });
});

describe("notifications: working days and push state", () => {
  it("does not nudge on a non-working day", () => {
    const d = shouldSendDailyNudge(ctx({ isWorkingDay: false }));
    assert.equal(d.send, false);
  });

  it("does not nudge when push is unavailable, and says so rather than failing", () => {
    const d = shouldSendDailyNudge(ctx({ pushEnabled: false }));
    assert.equal(d.send, false);
    assert.match(d.reason, /Push/);
  });
});

describe("notifications: the client cue (8.9.7)", () => {
  it("is one forwardable line with the link", () => {
    const cue = buildClientCue({
      programmeName: "Shelf Standards",
      appUrl: "https://app.example/learn",
      learnersYetToComplete: 0,
    });
    assert.equal(cue.forwardable, true);
    assert.match(cue.text, /Shelf Standards/);
    assert.match(cue.text, /https:\/\/app\.example\/learn/);
    assert.equal(cue.text.split("\n").length, 1, "one line");
  });

  it("names nobody, whatever the count", () => {
    const cue = buildClientCue({
      programmeName: "Shelf Standards",
      appUrl: "https://app.example/learn",
      learnersYetToComplete: 12,
    });
    assert.equal(/[A-Z][a-z]+ [A-Z][a-z]+/.test(cue.text.replace("Shelf Standards", "")), false);
  });

  it("carries an aggregate count when there is one", () => {
    const cue = buildClientCue({
      programmeName: "P",
      appUrl: "https://x/learn",
      learnersYetToComplete: 7,
    });
    assert.match(cue.text, /7 still to complete/);
  });
});

describe("notifications: window notice (6.10)", () => {
  it("sends within a week of the close", () => {
    const d = shouldSendWindowNotice({
      today: FRI,
      windowEnd: addDays(FRI, 4),
      alreadySent: false,
      isActive: true,
    });
    assert.equal(d.send, true);
  });

  it("does not send earlier than a week", () => {
    const d = shouldSendWindowNotice({
      today: FRI,
      windowEnd: addDays(FRI, 30),
      alreadySent: false,
      isActive: true,
    });
    assert.equal(d.send, false);
  });

  it("sends only once", () => {
    const d = shouldSendWindowNotice({
      today: FRI,
      windowEnd: addDays(FRI, 2),
      alreadySent: true,
      isActive: true,
    });
    assert.equal(d.send, false);
  });

  it("does not send after the window has closed", () => {
    const d = shouldSendWindowNotice({
      today: FRI,
      windowEnd: addDays(FRI, -1),
      alreadySent: false,
      isActive: true,
    });
    assert.equal(d.send, false);
  });
});

describe("notifications: first working day of the week", () => {
  it("is true on Monday for a Monday to Friday week", () => {
    assert.equal(
      isFirstWorkingDayOfWeek({ today: MON, weekStart: MON, workingDays: FIVE_DAY }),
      true,
    );
  });

  it("is false on Wednesday", () => {
    assert.equal(
      isFirstWorkingDayOfWeek({
        today: addDays(MON, 2),
        weekStart: MON,
        workingDays: FIVE_DAY,
      }),
      false,
    );
  });

  it("is true on Sunday for a Sunday-start week", () => {
    const SUN = addDays(MON, -1);
    assert.equal(
      isFirstWorkingDayOfWeek({
        today: SUN,
        weekStart: SUN,
        workingDays: [7, 1, 2, 3, 4],
      }),
      true,
    );
  });

  it("skips a non-working start day to the first working one", () => {
    // A Saturday start with a Monday to Friday week: Monday is first.
    const SAT = addDays(MON, -2);
    assert.equal(
      isFirstWorkingDayOfWeek({
        today: MON,
        weekStart: SAT,
        workingDays: FIVE_DAY,
      }),
      true,
    );
  });
});
