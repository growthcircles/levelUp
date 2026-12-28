/**
 * Organisation time tests, AC-51 and AC-52.
 *
 * These are the date-boundary tests the specification asks for, run with a
 * fixed clock so they cannot pass by accident on the day they are written.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { isLocalDateOnOrAfter, localDateIn, weekStartIn } from "./orgtime.ts";

// ---- fixed instants, chosen to sit either side of midnight somewhere

/** 23:30 UTC on 5 January 2026. In Riyadh (UTC+3) this is already 6 January. */
const LATE_UTC = new Date("2026-01-05T23:30:00.000Z");

/** 01:30 UTC on 6 January 2026. In London this is still 6 January, morning. */
const EARLY_UTC = new Date("2026-01-06T01:30:00.000Z");

describe("orgtime: local date (AC-51)", () => {
  it("uses the organisation timezone, not UTC", () => {
    assert.equal(
      localDateIn("UTC", LATE_UTC).toISOString().slice(0, 10),
      "2026-01-05",
    );
    assert.equal(
      localDateIn("Asia/Riyadh", LATE_UTC).toISOString().slice(0, 10),
      "2026-01-06",
    );
  });

  it("is UTC midnight, so comparisons are exact", () => {
    const d = localDateIn("Europe/London", EARLY_UTC);
    assert.equal(d.toISOString(), "2026-01-06T00:00:00.000Z");
    assert.equal(d.getUTCHours(), 0);
    assert.equal(d.getUTCMinutes(), 0);
  });

  it("a learner in Riyadh and one in London can be on different DailyChallenge days", () => {
    const riyadh = localDateIn("Asia/Riyadh", LATE_UTC);
    const london = localDateIn("Europe/London", LATE_UTC);
    assert.notEqual(riyadh.getTime(), london.getTime());
  });

  it("handles a negative offset without rolling the date forward", () => {
    // 03:30 UTC on 6 January is still 5 January in New York (UTC-5).
    const instant = new Date("2026-01-06T03:30:00.000Z");
    assert.equal(
      localDateIn("America/New_York", instant).toISOString().slice(0, 10),
      "2026-01-05",
    );
  });

  it("advances by exactly one across midnight in the organisation zone", () => {
    const before = localDateIn("Asia/Riyadh", new Date("2026-01-05T20:59:00.000Z"));
    const after = localDateIn("Asia/Riyadh", new Date("2026-01-05T21:01:00.000Z"));
    assert.equal(before.toISOString().slice(0, 10), "2026-01-05");
    assert.equal(after.toISOString().slice(0, 10), "2026-01-06");
  });

  it("is stable across a daylight saving change (AC-52)", () => {
    // London moves to BST on 29 March 2026. Both instants are 23:30 local-ish,
    // one either side of the change, and the date must be the calendar date.
    const winter = new Date("2026-03-28T23:30:00.000Z");
    const summer = new Date("2026-03-29T22:30:00.000Z");
    assert.equal(
      localDateIn("Europe/London", winter).toISOString().slice(0, 10),
      "2026-03-28",
    );
    assert.equal(
      localDateIn("Europe/London", summer).toISOString().slice(0, 10),
      "2026-03-29",
    );
  });
});

describe("orgtime: week start and the weekly reset (5.7, 5.8)", () => {
  it("Monday start returns Monday for a Wednesday", () => {
    const wed = new Date("2026-01-07T12:00:00.000Z");
    assert.equal(
      weekStartIn("UTC", 1, wed).toISOString().slice(0, 10),
      "2026-01-05",
    );
  });

  it("Sunday start returns Sunday for a Wednesday", () => {
    const wed = new Date("2026-01-07T12:00:00.000Z");
    assert.equal(
      weekStartIn("UTC", 7, wed).toISOString().slice(0, 10),
      "2026-01-04",
    );
  });

  it("a Monday is its own week start", () => {
    const mon = new Date("2026-01-05T12:00:00.000Z");
    assert.equal(
      weekStartIn("UTC", 1, mon).toISOString().slice(0, 10),
      "2026-01-05",
    );
  });
});

describe("orgtime: window boundaries", () => {
  it("a boundary is inclusive", () => {
    const boundary = new Date("2026-01-05T00:00:00.000Z");
    assert.equal(isLocalDateOnOrAfter("UTC", boundary, LATE_UTC), true);
  });

  it("a future boundary is not yet reached", () => {
    const boundary = new Date("2026-01-10T00:00:00.000Z");
    assert.equal(isLocalDateOnOrAfter("UTC", boundary, LATE_UTC), false);
  });
});
