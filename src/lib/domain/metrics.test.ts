/**
 * Measure tests, 03-design-document.md 5.1 and 8.14.
 * Each test names the clause or criterion it encodes.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  computeMeasures,
  evidenceLevel,
  firstUnaidedAttemptIds,
  knowledgeGain,
  LIMITATIONS_BLOCK,
  wilsonForProportion,
  wilsonInterval,
  type AttemptRecord,
  type MeasureInputs,
} from "./metrics.ts";

function attempt(over: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    questionId: "q1",
    correct: true,
    confidence: "certain",
    isProbe: false,
    isPractice: false,
    isTaughtExposure: false,
    isBaseline: false,
    learnerId: "l1",
    ...over,
  };
}

function inputs(over: Partial<MeasureInputs> = {}): MeasureInputs {
  return {
    attempts: [],
    DailyChallengesCompleted: 0,
    DailyChallengesExpected: 10,
    missions: {
      opened: 0,
      submitted: 0,
      firstDue: 0,
      firstReviewed: 0,
      laterDue: 0,
      laterReviewed: 0,
      reviewed: 0,
      rejected: 0,
      autoAccepted: 0,
      pendingAtClose: 0,
    },
    followupsAnswered: 0,
    followupsApplied: 0,
    ...over,
  };
}

describe("metrics: Wilson interval (8.14.5)", () => {
  it("n=15, p=0.5 gives 0.274 to 0.726, a 45 point band", () => {
    const w = wilsonForProportion(0.5, 15);
    assert.ok(w);
    assert.ok(Math.abs(w.low - 0.274) < 0.005, `low ${w.low}`);
    assert.ok(Math.abs(w.high - 0.726) < 0.005, `high ${w.high}`);
    assert.ok(Math.abs((w.high - w.low) * 100 - 45) < 1, "band is 45 points");
  });

  it("integer form delegates to the proportion form", () => {
    const a = wilsonInterval(8, 16);
    const b = wilsonForProportion(0.5, 16);
    assert.deepEqual(a, b);
  });

  it("returns null with no observations rather than a fake interval", () => {
    assert.equal(wilsonInterval(0, 0), null);
  });
});

describe("metrics: attempt classification (5.1, G-05, AC-137)", () => {
  it("a taught exposure is not a first unaided attempt", () => {
    const attempts = [
      attempt({ questionId: "q1", isTaughtExposure: true, correct: false }),
      attempt({ questionId: "q1", correct: true }),
    ];
    const first = firstUnaidedAttemptIds(attempts);
    assert.equal(first.has("q1"), true);
    const m = computeMeasures(inputs({ attempts }));
    // The first unaided attempt on q1 is the second row, which was correct.
    assert.equal(m.firstAttemptAccuracy.value, 1);
    assert.equal(m.firstAttemptAccuracy.n, 1);
  });

  it("an all teach-first cohort still has a non-empty headline denominator (AC-137)", () => {
    // Every item: taught exposure, then one unaided attempt.
    const attempts = [
      attempt({ questionId: "q1", isTaughtExposure: true }),
      attempt({ questionId: "q1" }),
      attempt({ questionId: "q2", isTaughtExposure: true }),
      attempt({ questionId: "q2", correct: false }),
    ];
    const m = computeMeasures(inputs({ attempts }));
    assert.equal(m.firstAttemptAccuracy.n, 2);
    assert.equal(m.firstAttemptAccuracy.value, 0.5);
  });

  it("baseline attempts are excluded from accuracy (AC-66)", () => {
    const attempts = [
      attempt({ questionId: "q1", isBaseline: true, correct: false }),
    ];
    const m = computeMeasures(inputs({ attempts }));
    assert.equal(m.firstAttemptAccuracy.n, 0);
    assert.equal(m.firstAttemptAccuracy.withheld, true);
  });

  it("probes feed Retention only, not accuracy", () => {
    const attempts = [
      attempt({ questionId: "q1", correct: true }),
      attempt({ questionId: "q2", isProbe: true, correct: false }),
    ];
    const m = computeMeasures(inputs({ attempts }));
    assert.equal(m.firstAttemptAccuracy.n, 1);
    assert.equal(m.retention.n, 1);
    assert.equal(m.retention.value, 0);
  });

  it("calibration is the error rate among certain attempts", () => {
    const attempts = [
      attempt({ confidence: "certain", correct: false }),
      attempt({ confidence: "certain", correct: false }),
      attempt({ confidence: "certain", correct: true }),
      attempt({ confidence: "not_sure", correct: false }),
    ];
    const m = computeMeasures(inputs({ attempts }));
    assert.equal(m.calibration.n, 3);
    assert.ok(Math.abs((m.calibration.value ?? 0) - 2 / 3) < 1e-9);
  });

  it("a figure under 30 observations is labelled indicative (8.14.3)", () => {
    const attempts = Array.from({ length: 10 }, (_, i) =>
      attempt({ questionId: `q${i}` }),
    );
    const m = computeMeasures(inputs({ attempts }));
    assert.equal(m.firstAttemptAccuracy.indicative, true);
  });
});

describe("metrics: mission measures (C12, 5.5.10, 8.11)", () => {
  it("skipping a mission lowers the figure because opened stays in the denominator", () => {
    const m = computeMeasures(
      inputs({
        missions: {
          opened: 3,
          submitted: 1,
          firstDue: 1,
          firstReviewed: 1,
          laterDue: 2,
          laterReviewed: 0,
          reviewed: 1,
          rejected: 0,
          autoAccepted: 0,
          pendingAtClose: 0,
        },
      }),
    );
    assert.ok(Math.abs((m.missionEvidenceSubmitted.value ?? 0) - 1 / 3) < 1e-9);
  });

  it("mandatory and sampled coverage are separate figures", () => {
    const m = computeMeasures(
      inputs({
        missions: {
          opened: 3,
          submitted: 3,
          firstDue: 1,
          firstReviewed: 1,
          laterDue: 2,
          laterReviewed: 0,
          reviewed: 1,
          rejected: 0,
          autoAccepted: 2,
          pendingAtClose: 0,
        },
      }),
    );
    assert.equal(m.mandatoryCoverage.value, 1, "first mission reviewed");
    assert.equal(m.sampledCoverage.value, 0, "later missions never reviewed");
    const blended = m.blendedCoverage.value ?? 0;
    const sampled = m.sampledCoverage.value ?? 0;
    assert.ok(
      blended > sampled,
      `blended ${blended} should exceed sampled ${sampled}, which is the flattery the Evidence level test avoids`,
    );
  });

  it("review acceptance counts rejected against reviewed", () => {
    const m = computeMeasures(
      inputs({
        missions: {
          opened: 4,
          submitted: 4,
          firstDue: 1,
          firstReviewed: 1,
          laterDue: 3,
          laterReviewed: 2,
          reviewed: 3,
          rejected: 1,
          autoAccepted: 0,
          pendingAtClose: 0,
        },
      }),
    );
    assert.equal(m.reviewAcceptance.value, 0.75);
  });

  it("a submission still awaiting review at freeze is its own bucket (AC-79)", () => {
    // One reviewed, one auto accepted, one still pending when the cohort froze.
    const args = {
      opened: 3,
      submitted: 3,
      firstDue: 1,
      firstReviewed: 1,
      laterDue: 2,
      laterReviewed: 0,
      reviewed: 1,
      rejected: 0,
      autoAccepted: 1,
      pendingAtClose: 1,
    };
    const m = computeMeasures(inputs({ missions: args }));

    // The three buckets are mutually exclusive: 1 + 1 + 1 = 3 submissions.
    assert.equal(
      args.reviewed + args.autoAccepted + args.pendingAtClose,
      args.submitted,
      "every submission is in exactly one bucket",
    );

    // Pending counts against coverage, because it was not human checked.
    const blended = m.blendedCoverage;
    assert.equal(blended.n, 3, "the denominator still includes the pending one");
    assert.equal(
      blended.value,
      1 / 3,
      "only the reviewed submission counts as covered, not the pending or the auto accepted",
    );
  });

  it("a pending submission is not counted as reviewed or auto accepted (AC-79)", () => {
    const withoutPending = computeMeasures(
      inputs({
        missions: {
          opened: 2,
          submitted: 2,
          firstDue: 1,
          firstReviewed: 1,
          laterDue: 1,
          laterReviewed: 0,
          reviewed: 1,
          rejected: 0,
          autoAccepted: 1,
          pendingAtClose: 0,
        },
      }),
    );
    const withPending = computeMeasures(
      inputs({
        missions: {
          opened: 2,
          submitted: 2,
          firstDue: 1,
          firstReviewed: 1,
          laterDue: 1,
          laterReviewed: 0,
          reviewed: 1,
          rejected: 0,
          autoAccepted: 1,
          pendingAtClose: 1,
        },
      }),
    );

    // Adding a pending row must not raise the reviewed figure. It may only
    // enlarge the denominator, which lowers coverage.
    assert.equal(
      withPending.reviewedEvidence.value,
      withoutPending.reviewedEvidence.value,
      "pending does not become reviewed",
    );
    assert.ok(
      (withPending.blendedCoverage.value ?? 1) <
        (withoutPending.blendedCoverage.value ?? 0),
      "pending lowers coverage by enlarging the denominator",
    );
  });
});

describe("metrics: evidence level (5.1.14)", () => {
  it("is null when nothing has been submitted", () => {
    const e = evidenceLevel({
      missionsSubmittedAny: 0,
      sampledCoverage: null,
      reviewAcceptance: null,
    });
    assert.equal(e.level, null);
    assert.match(e.label, /No evidence/);
  });

  it("is 0 when submitted but not sampled", () => {
    const e = evidenceLevel({
      missionsSubmittedAny: 3,
      sampledCoverage: 0.1,
      reviewAcceptance: 1,
    });
    assert.equal(e.level, 0);
  });

  it("is 1 when sampled coverage and acceptance both clear the thresholds", () => {
    const e = evidenceLevel({
      missionsSubmittedAny: 5,
      sampledCoverage: 0.3,
      reviewAcceptance: 0.85,
    });
    assert.equal(e.level, 1);
  });
});

describe("metrics: knowledge gain (5.1.5, AC-81)", () => {
  it("is withheld below 20 matched attempts", () => {
    const base = Array.from({ length: 10 }, (_, i) => ({
      questionId: `q${i}`,
      correct: false,
    }));
    const end = Array.from({ length: 10 }, (_, i) => ({
      questionId: `q${i}`,
      correct: true,
    }));
    const g = knowledgeGain(base, end);
    assert.equal(g.withheld, true);
    assert.equal(g.matched, 10);
  });

  it("reports gain and the test-retest limitation at 20 or more", () => {
    const base = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: i < 5,
    }));
    const end = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: i < 15,
    }));
    const g = knowledgeGain(base, end);
    assert.equal(g.withheld, false);
    assert.equal(g.matched, 20);
    assert.ok(Math.abs((g.gain ?? 0) - 0.5) < 1e-9);
    assert.match(g.limitation, /repeated test/);
  });

  it("only counts items matched at both ends", () => {
    const base = [{ questionId: "q1", correct: true }];
    const end = [
      { questionId: "q1", correct: true },
      { questionId: "q2", correct: true },
    ];
    const g = knowledgeGain(base, end);
    assert.equal(g.matched, 1);
  });
});

describe("metrics: limitations block (5.1.13)", () => {
  it("says application is not measured, in the required words", () => {
    const text = LIMITATIONS_BLOCK.join(" ");
    assert.match(text, /does not measure on-the-job application/);
    assert.match(text, /mission evidence submitted/);
    assert.equal(
      LIMITATIONS_BLOCK.some((l) => /self-reported or sampled/.test(l)),
      false,
      "the ambiguous wording in 5.1.13 must not appear",
    );
  });

  it("states there is no control group", () => {
    assert.match(LIMITATIONS_BLOCK.join(" "), /no control group/i);
  });
});
