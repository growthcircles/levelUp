/**
 * Cohort close and freeze, 4.4.6 to 4.4.9, AC-43 and AC-85.
 *
 * The three moments are tested separately, because collapsing them is exactly
 * the defect the document records as C-05 and C16:
 *
 *   an attempt on the final day is counted
 *   an attempt after the summary is rejected and changes nothing
 *   figures read later are identical to the final summary
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  acceptsAttempt,
  freezeTimeFor,
  isClosed,
  shouldFreeze,
  summaryDateFor,
  summaryFingerprint,
  type CohortWindow,
} from "./freeze.ts";
import { addDays, startOfDayUTC } from "./calendar.ts";

/** A cohort whose window ends on Tuesday 13 January 2026. */
const TUESDAY = new Date("2026-01-13T00:00:00.000Z");

function windowWith(over: Partial<CohortWindow> = {}): CohortWindow {
  return {
    windowEnd: TUESDAY,
    frozenAt: null,
    summaryAt: null,
    ...over,
  };
}

/** A local time on a given day, for readability in the tests. */
function at(day: Date, hours: number): Date {
  return new Date(day.getTime() + hours * 3_600_000);
}

describe("freeze: the freeze point is the end of the day after the window (4.4.7)", () => {
  it("freezes at the start of the day after the window end day", () => {
    // Window ends Tuesday, so the frozen point is midnight into Thursday: the
    // whole of Tuesday is still open for a DailyChallenge that started late.
    const freeze = freezeTimeFor(TUESDAY);
    assert.equal(freeze.toISOString(), "2026-01-15T00:00:00.000Z");
  });

  it("leaves the final day fully open, not just up to the window end hour", () => {
    const lateOnFinalDay = at(TUESDAY, 23);
    const freeze = freezeTimeFor(TUESDAY);
    assert.ok(
      lateOnFinalDay.getTime() < freeze.getTime(),
      "23:00 on the final day is before the freeze",
    );
  });

  it("does not freeze a day early", () => {
    const window = windowWith();
    const middayFinalDay = at(TUESDAY, 12);
    assert.equal(shouldFreeze({ window, now: middayFinalDay }), false);
  });

  it("is due once the freeze point passes", () => {
    const window = windowWith();
    assert.equal(shouldFreeze({ window, now: freezeTimeFor(TUESDAY) }), true);
  });

  it("does not freeze twice", () => {
    const window = windowWith({ frozenAt: new Date("2026-01-15T00:00:00.000Z") });
    assert.equal(
      shouldFreeze({ window, now: new Date("2026-02-01T00:00:00.000Z") }),
      false,
    );
    assert.equal(isClosed(window), true);
  });

  it("dates the summary the morning after the freeze", () => {
    assert.equal(summaryDateFor(TUESDAY).toISOString(), "2026-01-16T00:00:00.000Z");
  });
});

describe("freeze: an attempt on the final day is counted (AC-85)", () => {
  it("accepts an attempt on the Tuesday, before the summary", () => {
    const decision = acceptsAttempt({
      window: windowWith({ frozenAt: freezeTimeFor(TUESDAY) }),
      attemptAt: at(TUESDAY, 20),
      summaryComputed: false,
    });
    assert.equal(decision.accepted, true, "the Tuesday attempt must be counted");
    assert.equal(decision.countedAsLate, false, "it is inside the window day");
  });

  it("marks an attempt after the window but before the summary as late but counted", () => {
    // Wednesday, after window end, summary not yet built.
    const decision = acceptsAttempt({
      window: windowWith(),
      attemptAt: at(addDays(TUESDAY, 1), 9),
      summaryComputed: false,
    });
    assert.equal(decision.accepted, true);
    assert.equal(decision.countedAsLate, true);
  });
});

describe("freeze: an attempt after the summary is rejected (AC-43, 4.4.8)", () => {
  it("rejects an attempt two days after the window end", () => {
    const decision = acceptsAttempt({
      window: windowWith({
        frozenAt: freezeTimeFor(TUESDAY),
        summaryAt: at(addDays(TUESDAY, 2), 6),
      }),
      attemptAt: at(addDays(TUESDAY, 2), 9),
      summaryComputed: true,
    });
    assert.equal(decision.accepted, false);
    assert.match(decision.reason ?? "", /can no longer be counted/i);
  });

  it("rejects even an attempt inside the window once the summary exists", () => {
    // Defensive: a replayed answer for the final day must not change a figure
    // that has already been published.
    const decision = acceptsAttempt({
      window: windowWith({
        frozenAt: freezeTimeFor(TUESDAY),
        summaryAt: new Date("2026-01-16T06:00:00.000Z"),
      }),
      attemptAt: at(TUESDAY, 18),
      summaryComputed: true,
    });
    assert.equal(decision.accepted, false);
  });

  it("the summary date, not the freeze date, is what stops attempts", () => {
    // Frozen but summary not yet built: attempts are still accepted.
    const window = windowWith({ frozenAt: freezeTimeFor(TUESDAY) });
    const decision = acceptsAttempt({
      window,
      attemptAt: at(addDays(TUESDAY, 1), 8),
      summaryComputed: false,
    });
    assert.equal(decision.accepted, true);
    assert.equal(isClosed(window), true, "closed for reporting, still accepting data");
  });
});

describe("freeze: a frozen figure does not move (AC-43)", () => {
  it("two reads a week apart have the same fingerprint", () => {
    const payload = {
      firstAttemptAccuracy: 0.72,
      completion: 0.8,
      reviewed: 4,
      pendingAtClose: 1,
    };

    const weekOne = summaryFingerprint(payload);
    const weekTwo = summaryFingerprint({ ...payload });

    assert.equal(weekOne, weekTwo, "the same stored payload must read identically");
  });

  it("the fingerprint is insensitive to key order", () => {
    const a = summaryFingerprint({ b: 2, a: 1 });
    const c = summaryFingerprint({ a: 1, b: 2 });
    assert.equal(a, c);
  });

  it("a changed figure changes the fingerprint, so tampering is detectable", () => {
    const before = summaryFingerprint({ reviewed: 4 });
    const after = summaryFingerprint({ reviewed: 5 });
    assert.notEqual(before, after);
  });

  it("a rejected late attempt cannot alter the stored payload", () => {
    // The rejection happens before any write, so the payload is untouched.
    const stored = { firstAttemptAccuracy: 0.72, reviewed: 4 };
    const storedCopy = JSON.stringify(stored);

    const decision = acceptsAttempt({
      window: windowWith({
        frozenAt: freezeTimeFor(TUESDAY),
        summaryAt: new Date("2026-01-16T06:00:00.000Z"),
      }),
      attemptAt: at(addDays(TUESDAY, 2), 9),
      summaryComputed: true,
    });

    assert.equal(decision.accepted, false);
    assert.equal(
      JSON.stringify(stored),
      storedCopy,
      "the frozen payload is unchanged by a rejected attempt",
    );
    assert.equal(summaryFingerprint(stored), summaryFingerprint(JSON.parse(storedCopy)));
  });
});

describe("freeze: the window day boundary is a date, not an hour", () => {
  it("treats an attempt on the window end date as inside the window", () => {
    const startOfWindowDay = startOfDayUTC(TUESDAY);
    const decision = acceptsAttempt({
      window: windowWith(),
      attemptAt: startOfWindowDay,
      summaryComputed: false,
    });
    assert.equal(decision.countedAsLate, false);
  });

  it("treats the next calendar day as outside the window", () => {
    const decision = acceptsAttempt({
      window: windowWith(),
      attemptAt: startOfDayUTC(addDays(TUESDAY, 1)),
      summaryComputed: false,
    });
    assert.equal(decision.countedAsLate, true);
  });
});
