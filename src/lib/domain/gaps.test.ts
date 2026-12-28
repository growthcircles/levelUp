/**
 * Gap classification tests. Encodes the 5.9 table, 5.9.1 to 5.9.5, AC-35 and
 * AC-36. A gap is a claim about a cohort, so the insufficient data path matters
 * as much as the detection path.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  classifyGaps,
  DEFAULT_THRESHOLDS,
  isInsufficient,
  type TopicAttempt,
} from "./gaps.ts";

function a(over: Partial<TopicAttempt> = {}): TopicAttempt {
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

/** n attempts, of which `wrong` are wrong. */
function attempts(
  n: number,
  wrong: number,
  over: Partial<TopicAttempt> = {},
): TopicAttempt[] {
  return Array.from({ length: n }, (_, i) =>
    a({ questionId: `q${i % 5}`, correct: i >= wrong, ...over }),
  );
}

describe("gaps: confidently wrong (5.9, priority 1)", () => {
  it("fires at 30 per cent or more among certain attempts", () => {
    const list = attempts(30, 9, { confidence: "certain" });
    const r = classifyGaps(list, "reinforcement");
    const gap = r.gaps.find((g) => g.type === "confidently_wrong");
    assert.ok(gap);
    assert.equal(gap.n, 30);
    assert.ok(Math.abs(gap.value - 0.3) < 1e-9);
  });

  it("does not fire below 30 per cent", () => {
    const list = attempts(30, 8, { confidence: "certain" });
    const r = classifyGaps(list, "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "confidently_wrong"), false);
  });

  it("is withheld below 30 certain attempts (5.9.3)", () => {
    const list = attempts(29, 20, { confidence: "certain" });
    const r = classifyGaps(list, "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "confidently_wrong"), false);
    assert.equal(isInsufficient(r, "confidently_wrong", "t1"), true);
  });

  it("carries a plain interpretation for an operator", () => {
    const list = attempts(30, 15, { confidence: "certain" });
    const gap = classifyGaps(list, "reinforcement").gaps.find(
      (g) => g.type === "confidently_wrong",
    );
    assert.match(gap?.interpretation ?? "", /will not ask for help/);
  });
});

describe("gaps: retention (5.9, priority 2)", () => {
  it("fires below 50 per cent probe accuracy with 8 or more probes", () => {
    const list = attempts(8, 5, { isProbe: true, isFirstUnaided: false });
    const r = classifyGaps(list, "reinforcement");
    const gap = r.gaps.find((g) => g.type === "retention");
    assert.ok(gap);
    assert.equal(gap.n, 8);
  });

  it("is withheld below 8 probes", () => {
    const list = attempts(7, 7, { isProbe: true, isFirstUnaided: false });
    const r = classifyGaps(list, "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "retention"), false);
    assert.equal(isInsufficient(r, "retention", "t1"), true);
  });

  it("does not fire at or above 50 per cent", () => {
    const list = attempts(10, 5, { isProbe: true, isFirstUnaided: false });
    const r = classifyGaps(list, "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "retention"), false);
  });
});

describe("gaps: knowledge and the mode rule (5.9.1, 5.9.2)", () => {
  it("fires in reinforcement mode below 50 per cent first-attempt accuracy", () => {
    const list = attempts(30, 20);
    const r = classifyGaps(list, "reinforcement");
    const gap = r.gaps.find((g) => g.type === "knowledge");
    assert.ok(gap);
    assert.match(gap.interpretation, /classroom did not land/i);
  });

  it("in standalone mode only test-first questions count", () => {
    // 30 taught first attempts, all wrong: they must not make a knowledge gap.
    const taught = attempts(30, 30, { isTaughtExposure: true });
    const r = classifyGaps(taught, "standalone");
    assert.equal(r.gaps.some((g) => g.type === "knowledge"), false);
    assert.equal(isInsufficient(r, "knowledge", "t1"), true);
  });

  it("in standalone mode test-first questions can still make a gap", () => {
    const testFirst = attempts(30, 20, { isTestFirstQuestion: true });
    const r = classifyGaps(testFirst, "standalone");
    assert.ok(r.gaps.some((g) => g.type === "knowledge"));
  });

  it("in reinforcement mode taught exposures still count, so the sample is larger", () => {
    const mixed = [
      ...attempts(20, 15, { isTaughtExposure: true }),
      ...attempts(10, 5),
    ];
    const r = classifyGaps(mixed, "reinforcement");
    assert.ok(r.gaps.some((g) => g.type === "knowledge"));
  });

  it("labels a topic with 12 answers and a minimum of 30 insufficient data, and claims no gap (AC-35)", () => {
    const list = attempts(29, 29);
    const r = classifyGaps(list, "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "knowledge"), false);
    assert.equal(isInsufficient(r, "knowledge", "t1"), true);
  });
});

describe("gaps: question level (5.9, priority 4)", () => {
  it("flags a question 30 points below its topic average", () => {
    // Topic average 75 per cent; one question at 20 per cent with 20 attempts.
    const good = Array.from({ length: 60 }, () =>
      a({ questionId: "good", correct: true }),
    );
    const bad = Array.from({ length: 20 }, (_, i) =>
      a({ questionId: "bad", correct: i < 4 }),
    );
    const r = classifyGaps([...good, ...bad], "reinforcement");
    const gap = r.gaps.find((g) => g.type === "question");
    assert.ok(gap);
    assert.equal(gap.n, 20);
    assert.match(gap.interpretation, /Check the wording/);
  });

  it("excludes a question with 19 attempts from question gap classification (AC-36)", () => {
    const good = Array.from({ length: 60 }, () =>
      a({ questionId: "good", correct: true }),
    );
    const bad = Array.from({ length: 19 }, () =>
      a({ questionId: "bad", correct: false }),
    );
    const r = classifyGaps([...good, ...bad], "reinforcement");
    assert.equal(r.gaps.some((g) => g.type === "question"), false);
  });
});

describe("gaps: ordering and shape (5.9.4, 5.9.5)", () => {
  it("orders confidently wrong before retention before knowledge", () => {
    const list = [
      ...attempts(30, 15, { confidence: "certain" }),
      ...attempts(10, 8, { isProbe: true, isFirstUnaided: false }),
    ];
    const r = classifyGaps(list, "reinforcement");
    const order = r.gaps.map((g) => g.priority);
    assert.deepEqual(order, [...order].sort((x, y) => x - y));
    assert.equal(r.gaps[0]?.type, "confidently_wrong");
  });

  it("returns at most three for the digest", () => {
    const list = [
      ...attempts(30, 20, { confidence: "certain" }),
      ...attempts(10, 9, { isProbe: true }),
      ...attempts(30, 25, { questionId: "slow" }),
    ];
    const r = classifyGaps(list, "reinforcement");
    assert.ok(r.topThree.length <= 3);
  });

  it("always carries a sample size with a gap", () => {
    const list = attempts(30, 20);
    const r = classifyGaps(list, "reinforcement");
    for (const gap of r.gaps) {
      assert.ok(gap.n > 0, `${gap.type} has no sample`);
    }
  });

  it("reports insufficient data rather than a silent absence", () => {
    const r = classifyGaps([a(), a(), a()], "reinforcement");
    assert.ok(r.insufficient.length > 0);
    assert.ok(r.insufficient.every((i) => i.message.includes("Insufficient data")));
  });

  it("handles an empty cohort without throwing", () => {
    const r = classifyGaps([], "reinforcement");
    assert.deepEqual(r.gaps, []);
  });

  it("uses the documented thresholds", () => {
    assert.equal(DEFAULT_THRESHOLDS.confidentlyWrongRate, 0.3);
    assert.equal(DEFAULT_THRESHOLDS.retentionBelow, 0.5);
    assert.equal(DEFAULT_THRESHOLDS.knowledgeMinAttempts, 30);
  });

  it("separates topics rather than pooling them", () => {
    const t1 = attempts(30, 0, { topicId: "t1", topicName: "Strong" });
    const t2 = attempts(30, 25, { topicId: "t2", topicName: "Weak" });
    const r = classifyGaps([...t1, ...t2], "reinforcement");
    const gap = r.gaps.find((g) => g.type === "knowledge");
    assert.equal(gap?.topicId, "t2");
  });
});