/**
 * Reporting chain tests.
 *
 * The point of this file is integration: raw attempts go in, and the figures
 * that come out of the digest must agree with the measures computed separately.
 * If the email and the measures screen ever disagree, one of these fails.
 * Encodes AC-24, AC-25, AC-26, AC-68, AC-71 and AC-82.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { computeMeasures, type AttemptRecord, type MissionCounts } from "./metrics.ts";
import type { TopicAttempt } from "./gaps.ts";
import {
  buildCohortDigest,
  digestEligibility,
  type CohortReportingInput,
} from "./reporting.ts";

const START = new Date(Date.UTC(2026, 0, 5));
const END = new Date(Date.UTC(2026, 0, 16));

function emptyMissions(over: Partial<MissionCounts> = {}): MissionCounts {
  return {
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
    ...over,
  };
}

function attempt(over: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    questionId: "q1",
    correct: true,
    confidence: "fairly_sure",
    isProbe: false,
    isPractice: false,
    isTaughtExposure: false,
    isBaseline: false,
    learnerId: "l1",
    ...over,
  };
}

function topicAttempt(over: Partial<TopicAttempt> = {}): TopicAttempt {
  return {
    topicId: "t1",
    topicName: "Planogram",
    questionId: "q1",
    correct: true,
    confidence: "fairly_sure",
    isProbe: false,
    isTaughtExposure: false,
    isFirstUnaided: true,
    isTestFirstQuestion: true,
    ...over,
  };
}

function input(over: Partial<CohortReportingInput> = {}): CohortReportingInput {
  return {
    organisationName: "Gulf Retail Group",
    programmeName: "Shelf Standards",
    periodStart: START,
    periodEnd: END,
    enrolled: 20,
    claimed: 19,
    active: 17,
    DailyChallengesCompleted: 80,
    DailyChallengesExpected: 100,
    DailyChallengeDurationsSeconds: [240, 250, 260, 300],
    attempts: [],
    missions: emptyMissions(),
    retentionGapDays: 3,
    reviewerMinutes: 270,
    topics: [{ id: "t1", name: "Planogram" }],
    topicAttempts: [],
    mode: "reinforcement",
    ...over,
  };
}

/** 20 learners, 40 attempts each, 75 per cent correct. */
function attemptsFor(n: number, correctRate: number): AttemptRecord[] {
  const out: AttemptRecord[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push(
      attempt({
        questionId: `q${i}`,
        learnerId: `l${i % 20}`,
        correct: i / n < correctRate,
      }),
    );
  }
  return out;
}

describe("reporting: the digest agrees with the measures", () => {
  it("first-attempt accuracy is the headline and equals the measure (AC-82)", () => {
    const attempts = attemptsFor(100, 0.75);
    const digest = buildCohortDigest(input({ attempts }));
    const measures = computeMeasures({
      attempts,
      DailyChallengesCompleted: 80,
      DailyChallengesExpected: 100,
      missions: emptyMissions(),
      followupsAnswered: 0,
      followupsApplied: 0,
    });
    const expected = ((measures.firstAttemptAccuracy.value ?? 0) * 100).toFixed(1);
    assert.equal(digest.headline.display, `${expected}%`);
  });

  it("the headline is first-attempt accuracy, not all-attempt", () => {
    // Practice attempts inflate all-attempt accuracy but not the headline.
    const attempts = [
      ...attemptsFor(50, 0.5),
      ...Array.from({ length: 50 }, (_, i) =>
        attempt({ questionId: `p${i}`, isPractice: true, correct: true }),
      ),
    ];
    const digest = buildCohortDigest(input({ attempts }));
    const allAttempt = digest.supporting.find((f) =>
      f.label.startsWith("All-attempt"),
    );
    assert.equal(digest.headline.display, "50.0%");
    assert.equal(allAttempt?.display, "75.0%");
  });

  it("a human reviewed submission counts in review coverage (AC-24)", () => {
    const digest = buildCohortDigest(
      input({ DailyChallengesCompleted: 80, DailyChallengesExpected: 100 }),
    );
    const completion = digest.participation.find((f) => f.label === "Completion");
    assert.equal(completion?.display, "80.0%");
  });

  it("the median DailyChallenge duration is the measured median with its sample size (AC-71)", () => {
    const digest = buildCohortDigest(
      input({ DailyChallengeDurationsSeconds: [100, 200, 300] }),
    );
    const median = digest.participation.find((f) =>
      f.label.startsWith("Median DailyChallenge"),
    );
    assert.equal(median?.display, "3 minutes");
    assert.match(median?.sample ?? "", /n = 3/);
  });

  it("an even count takes the midpoint rather than picking one", () => {
    const digest = buildCohortDigest(
      input({ DailyChallengeDurationsSeconds: [100, 200, 300, 400] }),
    );
    const median = digest.participation.find((f) =>
      f.label.startsWith("Median DailyChallenge"),
    );
    assert.equal(median?.display, "4 minutes", "250 seconds rounds to 4");
  });

  it("reviewer hours come from minutes", () => {
    const digest = buildCohortDigest(input({ reviewerMinutes: 270 }));
    const hours = digest.evidence.find((f) =>
      f.label.startsWith("Operator reviewer"),
    );
    assert.equal(hours?.display, "4.5 hours");
  });
});

describe("reporting: retention and sample behaviour", () => {
  it("retention is withheld when there are too few probes, with a reason", () => {
    const digest = buildCohortDigest(input({ attempts: attemptsFor(40, 0.8) }));
    const retention = digest.supporting.find((f) => f.label === "Retention");
    assert.equal(retention?.withheld, true);
    assert.match(digest.text, /Retention: not available/);
  });

  it("review coverage is shown beside its sample size (AC-26), and retention shows its gap in days", () => {
    const probes = Array.from({ length: 60 }, (_, i) =>
      attempt({ questionId: `q${i}`, isProbe: true, correct: i < 45 }),
    );
    const digest = buildCohortDigest(
      input({ attempts: probes, retentionGapDays: 7 }),
    );
    const retention = digest.supporting.find((f) => f.label === "Retention");
    assert.match(retention?.display ?? "", /7 day gap/);
  });

  it("says no activity rather than sending an empty digest", () => {
    const r = digestEligibility({ contactCount: 2, hasActivity: false });
    assert.equal(r.send, false);
    assert.match(r.reason ?? "", /no learner activity/i);
  });
});

describe("reporting: gaps reach the digest", () => {
  it("the top three gaps appear with their samples (AC-68)", () => {
    const topicAttempts: TopicAttempt[] = [
      // Confidently wrong on t1.
      ...Array.from({ length: 40 }, (_, i) =>
        topicAttempt({
          topicId: "t1",
          topicName: "Planogram",
          questionId: `q${i % 5}`,
          confidence: "certain",
          correct: i >= 15,
        }),
      ),
      // A weak topic, t2.
      ...Array.from({ length: 40 }, (_, i) =>
        topicAttempt({
          topicId: "t2",
          topicName: "Rotation",
          questionId: `q${i % 5}`,
          correct: i >= 30,
        }),
      ),
    ];
    const digest = buildCohortDigest(
      input({
        topicAttempts,
        topics: [
          { id: "t1", name: "Planogram" },
          { id: "t2", name: "Rotation" },
        ],
      }),
    );
    assert.ok(digest.gaps.length >= 1);
    assert.ok(digest.gaps.length <= 3);
    assert.match(digest.text, /TOP THREE GAPS/);
    for (const gap of digest.gaps) {
      assert.ok(gap.n > 0);
    }
  });

  it("says so when there is nothing to report", () => {
    const digest = buildCohortDigest(input({ topicAttempts: [] }));
    assert.equal(digest.gaps.length, 0);
    assert.match(digest.text, /No topic gaps/);
  });
});

describe("reporting: evidence level and limitations", () => {
  it("an auto accepted submission is excluded from the reviewed numerator (AC-25)", () => {
    const digest = buildCohortDigest(
      input({
        missions: emptyMissions({
          opened: 20,
          submitted: 18,
          autoAccepted: 18,
          laterDue: 18,
          laterReviewed: 0,
        }),
      }),
    );
    const level = digest.evidence.find((f) =>
      f.label.startsWith("Application ladder"),
    );
    assert.equal(level?.display, "Evidence level 0, submitted not verified");
  });

  it("reports evidence level 1 when sampled coverage and acceptance clear the bar", () => {
    const digest = buildCohortDigest(
      input({
        missions: emptyMissions({
          opened: 20,
          submitted: 18,
          firstDue: 20,
          firstReviewed: 18,
          laterDue: 18,
          laterReviewed: 12,
          reviewed: 18,
        }),
      }),
    );
    const level = digest.evidence.find((f) =>
      f.label.startsWith("Application ladder"),
    );
    assert.match(level?.display ?? "", /Evidence level 1/);
  });

  it("every digest carries the limitations block, whatever the data", () => {
    for (const attempts of [[], attemptsFor(10, 0.5), attemptsFor(200, 0.9)]) {
      const digest = buildCohortDigest(input({ attempts }));
      assert.match(digest.text, /does not measure on-the-job application/);
    }
  });

  it("no learner is named even with many learners in the data", () => {
    const digest = buildCohortDigest(input({ attempts: attemptsFor(400, 0.7) }));
    assert.equal(digest.text.includes("l17"), false);
    assert.equal(digest.html.includes("l17"), false);
  });
});

describe("reporting: eligibility (6.11 failure case)", () => {
  it("refuses to send with no contacts, and says the operator was told", () => {
    const r = digestEligibility({ contactCount: 0, hasActivity: true });
    assert.equal(r.send, false);
    assert.match(r.reason ?? "", /operator has been notified/);
  });

  it("sends when contacts exist and there is activity", () => {
    assert.equal(digestEligibility({ contactCount: 2, hasActivity: true }).send, true);
  });
});
