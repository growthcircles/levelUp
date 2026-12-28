/**
 * Releasing a mobile number, 6.12 and AC-131.
 *
 * A number is a scarce global identifier. Releasing it while something is still
 * hanging off the record orphans evidence or changes a figure after the fact, so
 * every precondition is tested here, including the ones that only appear when a
 * learner has been idle for a year.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  INACTIVITY_RELEASE_DAYS,
  canReleaseNumber,
  releaseRefusalSummary,
  type ReleaseFacts,
} from "./release.ts";

function facts(over: Partial<ReleaseFacts> = {}): ReleaseFacts {
  return {
    activeEnrolments: 0,
    submissionsAwaitingReview: 0,
    openCoachThreads: 0,
    provisionalPoints: 0,
    alreadyReleased: false,
    daysInactive: 2,
    ...over,
  };
}

describe("release: an active enrolment refuses the release (AC-131)", () => {
  it("refuses and names the active enrolment", () => {
    const decision = canReleaseNumber(facts({ activeEnrolments: 1 }));

    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers.length, 1);
    assert.equal(decision.blockers[0]!.code, "active_enrolment");
    assert.match(
      decision.blockers[0]!.message,
      /active enrolment/i,
      "the blocker must be named in words an operator can act on",
    );
    assert.match(decision.blockers[0]!.message, /withdraw or complete/i);
  });

  it("names the count when there is more than one", () => {
    const decision = canReleaseNumber(facts({ activeEnrolments: 3 }));
    assert.match(decision.blockers[0]!.message, /3 active enrolments/);
    assert.equal(decision.blockers[0]!.count, 3);
  });
});

describe("release: the other three preconditions also refuse", () => {
  it("refuses while a submission awaits review, so the evidence is not orphaned", () => {
    const decision = canReleaseNumber(facts({ submissionsAwaitingReview: 1 }));
    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers[0]!.code, "submission_awaiting_review");
    assert.match(decision.blockers[0]!.message, /awaiting review/i);
  });

  it("refuses while a coaching thread is open", () => {
    const decision = canReleaseNumber(facts({ openCoachThreads: 1 }));
    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers[0]!.code, "open_coach_thread");
    assert.match(decision.blockers[0]!.message, /coaching thread/i);
  });

  it("refuses while points are still provisional", () => {
    const decision = canReleaseNumber(facts({ provisionalPoints: 2 }));
    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers[0]!.code, "provisional_points");
    assert.match(decision.blockers[0]!.message, /provisional/i);
  });

  it("reports every blocker, not just the first", () => {
    const decision = canReleaseNumber(
      facts({
        activeEnrolments: 1,
        submissionsAwaitingReview: 1,
        openCoachThreads: 1,
        provisionalPoints: 1,
      }),
    );
    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers.length, 4);
    assert.deepEqual(
      decision.blockers.map((b) => b.code),
      [
        "active_enrolment",
        "submission_awaiting_review",
        "open_coach_thread",
        "provisional_points",
      ],
      "ordered as a person would clear them",
    );
    const summary = releaseRefusalSummary(decision);
    assert.ok(summary);
    assert.match(summary, /3 other issues/);
  });
});

describe("release: allowed when nothing is outstanding", () => {
  it("allows a clean, recently active learner", () => {
    const decision = canReleaseNumber(facts());
    assert.equal(decision.allowed, true);
    assert.equal(decision.blockers.length, 0);
    assert.equal(decision.waivedForInactivity, false);
    assert.equal(releaseRefusalSummary(decision), null);
  });

  it("refuses a number that is already released", () => {
    const decision = canReleaseNumber(facts({ alreadyReleased: true }));
    assert.equal(decision.allowed, false);
    assert.equal(decision.blockers[0]!.code, "already_released");
  });
});

describe("release: twelve months idle waives the checks (6.12)", () => {
  it("allows release after a year idle even with an open thread", () => {
    const decision = canReleaseNumber(
      facts({
        daysInactive: INACTIVITY_RELEASE_DAYS,
        activeEnrolments: 0,
        openCoachThreads: 1,
      }),
    );
    assert.equal(decision.allowed, true, "the inactivity rule permits it");
    assert.equal(decision.waivedForInactivity, true);
  });

  it("does not waive one day short of the year", () => {
    const decision = canReleaseNumber(
      facts({
        daysInactive: INACTIVITY_RELEASE_DAYS - 1,
        activeEnrolments: 1,
      }),
    );
    assert.equal(decision.allowed, false);
    assert.equal(decision.waivedForInactivity, false);
  });

  it("treats a learner who was never active as not yet idle long enough", () => {
    // null means no activity on record, which is not the same as a year of it.
    const decision = canReleaseNumber(
      facts({ daysInactive: null, activeEnrolments: 1 }),
    );
    assert.equal(decision.allowed, false);
  });

  it("still refuses an already released number, whatever the idle time", () => {
    const decision = canReleaseNumber(
      facts({ daysInactive: 400, alreadyReleased: true }),
    );
    assert.equal(decision.allowed, false);
  });
});