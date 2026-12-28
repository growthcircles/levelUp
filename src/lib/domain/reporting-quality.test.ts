/**
 * Reporting: intervals, knowledge gain, topic pairing and dead distractors.
 *
 * Encodes AC-67, AC-110, AC-134 and AC-135. These are the reporting criteria
 * that make a figure honest rather than merely present: an interval says how
 * much to trust it, a matched sample says what gain was measured on, a paired
 * topic row stops mastery being inferred from coverage, and a dead distractor
 * flags an item that is easier than it looks.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { buildCohortDigest, deadDistractors, topicCoverageAndMastery } from "./reporting.ts";
import { knowledgeGain, type AttemptRecord, type MissionCounts } from "./metrics.ts";
import type { CohortMode } from "./gaps.ts";

const noMissions: MissionCounts = {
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
};

function attempt(
  questionId: string,
  correct: boolean,
  extra: Partial<AttemptRecord> = {},
): AttemptRecord {
  return {
    questionId,
    correct,
    confidence: "certain",
    isProbe: false,
    isPractice: false,
    isTaughtExposure: false,
    isBaseline: false,
    learnerId: "l1",
    ...extra,
  };
}

function digestInput(mode: CohortMode, overrides: Record<string, unknown> = {}) {
  return {
    organisationName: "Org",
    programmeName: "Prog",
    periodStart: new Date("2026-01-05"),
    periodEnd: new Date("2026-01-16"),
    enrolled: 10,
    claimed: 10,
    active: 10,
    DailyChallengesCompleted: 10,
    DailyChallengesExpected: 10,
    DailyChallengeDurationsSeconds: [240, 250, 260],
    attempts: [],
    missions: noMissions,
    retentionGapDays: 7,
    reviewerMinutes: 90,
    topics: [],
    topicAttempts: [],
    mode,
    ...overrides,
  } as Parameters<typeof buildCohortDigest>[0];
}

describe("reporting: every proportion carries a Wilson interval (AC-134)", () => {
  it("shows a 95 per cent interval beside the headline figure", () => {
    // 10 of 20 = 50 per cent. The interval must appear in the sample label.
    const attempts = Array.from({ length: 20 }, (_, i) =>
      attempt(`q${i}`, i < 10),
    );
    const digest = buildCohortDigest(digestInput("reinforcement", { attempts }));

    assert.match(
      digest.headline.sample,
      /95% CI/,
      "the headline must state its 95 per cent interval",
    );
    assert.match(digest.headline.sample, /n = 20/);
  });

  it("labels figures under 30 observations as indicative", () => {
    const attempts = Array.from({ length: 12 }, (_, i) => attempt(`q${i}`, i < 6));
    const digest = buildCohortDigest(digestInput("reinforcement", { attempts }));

    assert.match(digest.headline.sample, /indicative/);
    assert.equal(
      digest.headline.note,
      "Small sample, treat as indicative",
      "the note must say how to read it",
    );
  });

  it("does not call a large sample indicative", () => {
    const attempts = Array.from({ length: 40 }, (_, i) => attempt(`q${i}`, i < 20));
    const digest = buildCohortDigest(digestInput("reinforcement", { attempts }));

    assert.doesNotMatch(digest.headline.sample, /indicative/);
    assert.match(digest.headline.sample, /95% CI/);
  });

  it("every reported figure that has a value carries an interval or a count", () => {
    const attempts = Array.from({ length: 40 }, (_, i) => attempt(`q${i}`, i < 25));
    const digest = buildCohortDigest(digestInput("reinforcement", { attempts }));

    for (const f of [digest.headline, ...digest.supporting, ...digest.participation, ...digest.evidence]) {
      if (f.display === null) continue;
      assert.ok(f.sample.length > 0, `${f.label} must state its sample`);
    }
  });
});

describe("reporting: knowledge gain for a standalone cohort (AC-67)", () => {
  it("is end accuracy minus baseline accuracy on matched items", () => {
    const g = knowledgeGain(
      [
        { questionId: "a", correct: false },
        { questionId: "b", correct: false },
        { questionId: "c", correct: true },
        { questionId: "d", correct: true },
      ],
      [
        { questionId: "a", correct: true },
        { questionId: "b", correct: true },
        { questionId: "c", correct: true },
        { questionId: "d", correct: true },
      ],
    );
    // Only 4 matched, so withheld at the 20 threshold.
    assert.equal(g.withheld, true);
    assert.equal(g.gain, null);
  });

  it("shows the gain with its matched sample size once 20 items match", () => {
    const baseline = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      // 5 of 20 correct at baseline.
      correct: i < 5,
    }));
    const end = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      // 15 of 20 correct at the end.
      correct: i < 15,
    }));

    const g = knowledgeGain(baseline, end);
    assert.equal(g.withheld, false);
    assert.equal(g.matched, 20);
    assert.ok(Math.abs((g.gain ?? 0) - 0.5) < 1e-9, "gain is 0.5");
    assert.ok(Math.abs((g.baselineAccuracy ?? 0) - 0.25) < 1e-9);
    assert.ok(Math.abs((g.endAccuracy ?? 0) - 0.75) < 1e-9);
  });

  it("carries the causation limitation whenever it is shown", () => {
    const baseline = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: false,
    }));
    const end = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: true,
    }));
    const g = knowledgeGain(baseline, end);
    assert.match(g.limitation, /not a measure of durable learning/i);
  });

  it("reaches the digest for a standalone cohort", () => {
    const baseline = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: i < 5,
    }));
    const end = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: i < 15,
    }));

    const digest = buildCohortDigest(
      digestInput("standalone", {
        baselineAttempts: baseline,
        endRetestAttempts: end,
      }),
    );

    assert.ok(digest.knowledgeGain, "standalone must report gain");
    assert.equal(digest.knowledgeGain!.matched, 20);
    assert.match(digest.knowledgeGain!.limitation, /durable learning/i);
  });

  it("does not invent a gain for reinforcement mode", () => {
    const baseline = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: false,
    }));
    const end = Array.from({ length: 20 }, (_, i) => ({
      questionId: `q${i}`,
      correct: true,
    }));

    const digest = buildCohortDigest(
      digestInput("reinforcement", {
        baselineAttempts: baseline,
        endRetestAttempts: end,
      }),
    );

    assert.equal(
      digest.knowledgeGain,
      undefined,
      "reinforcement mode has no baseline, so no gain is reported",
    );
  });
});

describe("reporting: topic coverage and mastery are shown together (AC-110)", () => {
  const items = [
    { questionId: "q1", topicId: "t1" },
    { questionId: "q2", topicId: "t1" },
    { questionId: "q3", topicId: "t1" },
    { questionId: "q4", topicId: "t1" },
    { questionId: "q5", topicId: "t2" },
    { questionId: "q6", topicId: "t2" },
  ];
  const names = new Map([
    ["t1", "Planogram compliance"],
    ["t2", "Stock rotation"],
  ]);

  it("returns both figures for every topic", () => {
    const rows = topicCoverageAndMastery({
      items,
      attempts: [attempt("q1", true, { rungAfter: 5 }), attempt("q5", true, { rungAfter: 0 })],
      masteredItemIds: new Set(["q1"]),
      topicNames: names,
    });

    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(typeof row.coverage, "number");
      assert.equal(typeof row.mastery, "number");
      assert.ok(row.items > 0);
    }
  });

  it("coverage counts what was seen, mastery counts what is held", () => {
    const rows = topicCoverageAndMastery({
      items,
      attempts: [
        attempt("q1", true, { rungAfter: 5 }),
        attempt("q2", true, { rungAfter: 0 }),
        attempt("q3", true, { rungAfter: 5 }),
        attempt("q4", true, { rungAfter: 0 }),
      ],
      masteredItemIds: new Set(["q1", "q3"]),
      topicNames: names,
    });

    const t1 = rows.find((r) => r.topicName === "Planogram compliance")!;
    assert.equal(t1.items, 4);
    assert.equal(t1.coverage, 1, "all four items were seen");
    assert.equal(t1.mastery, 0.5, "two of four are held");

    // A topic nobody touched is zero on both, not absent.
    const t2 = rows.find((r) => r.topicName === "Stock rotation")!;
    assert.equal(t2.coverage, 0);
    assert.equal(t2.mastery, 0);
  });

  it("a topic cannot be reported as mastered without coverage beside it", () => {
    const rows = topicCoverageAndMastery({
      items,
      attempts: [attempt("q1", true, { rungAfter: 5 })],
      masteredItemIds: new Set(["q1"]),
      topicNames: names,
    });
    const t1 = rows.find((r) => r.topicName === "Planogram compliance")!;
    // One of four items mastered, so mastery is 0.25 while coverage is 0.25 too.
    assert.equal(t1.mastery, 0.25);
    assert.equal(t1.coverage, 0.25);
  });

  it("reaches the digest when items are supplied", () => {
    const digest = buildCohortDigest(
      digestInput("reinforcement", {
        items,
        topics: [
          { id: "t1", name: "Planogram compliance" },
          { id: "t2", name: "Stock rotation" },
        ],
        attempts: [attempt("q1", true, { rungAfter: 5 })],
      }),
    );

    assert.ok(digest.topics && digest.topics.length === 2);
    for (const row of digest.topics!) {
      assert.ok(row.topicName.length > 0);
      assert.equal(typeof row.coverage, "number");
      assert.equal(typeof row.mastery, "number");
    }
  });
});

describe("reporting: dead distractors (AC-135)", () => {
  it("flags an option chosen by fewer than 5 per cent of attempts", () => {
    // 40 attempts on a three option item. Option 2 is picked once, 2.5 per cent.
    const choices = [
      ...Array.from({ length: 25 }, () => ({ questionId: "q1", chosenIndex: 0, optionCount: 3 })),
      ...Array.from({ length: 14 }, () => ({ questionId: "q1", chosenIndex: 1, optionCount: 3 })),
      { questionId: "q1", chosenIndex: 2, optionCount: 3 },
    ];

    const dead = deadDistractors(choices);
    assert.equal(dead.length, 1);
    assert.equal(dead[0]!.optionIndex, 2);
    assert.ok(dead[0]!.share < 0.05);
  });

  it("leaves a healthy item alone", () => {
    const choices = [
      ...Array.from({ length: 20 }, () => ({ questionId: "q1", chosenIndex: 0, optionCount: 3 })),
      ...Array.from({ length: 10 }, () => ({ questionId: "q1", chosenIndex: 1, optionCount: 3 })),
      ...Array.from({ length: 10 }, () => ({ questionId: "q1", chosenIndex: 2, optionCount: 3 })),
    ];
    assert.equal(deadDistractors(choices).length, 0);
  });

  it("flags a never chosen option as the most dead", () => {
    const choices = [
      ...Array.from({ length: 30 }, () => ({ questionId: "q1", chosenIndex: 0, optionCount: 3 })),
      ...Array.from({ length: 10 }, () => ({ questionId: "q1", chosenIndex: 1, optionCount: 3 })),
    ];
    const dead = deadDistractors(choices);
    assert.equal(dead[0]!.optionIndex, 2);
    assert.equal(dead[0]!.share, 0);
  });

  it("reports nothing when there are no attempts", () => {
    assert.equal(deadDistractors([]).length, 0);
  });
});
