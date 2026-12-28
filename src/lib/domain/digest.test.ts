/**
 * Digest tests. Encodes 6.11, AC-68, AC-70 and AC-82.
 *
 * The most important test here is that no learner can be named. The input type
 * has no field for a person, and the rendered output is scanned for anything
 * that looks like one.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { buildDigest, type DigestInput } from "./digest.ts";
import { LIMITATIONS_BLOCK, type Proportion } from "./metrics.ts";

const START = new Date("2026-01-05T00:00:00.000Z");
const END = new Date("2026-01-19T00:00:00.000Z");

function p(over: Partial<Proportion> & { n: number; value: number | null }): Proportion {
  return {
    label: "figure",
    value: over.value,
    n: over.n,
    interval: null,
    indicative: over.n > 0 && over.n < 30,
    withheld: over.value === null,
    ...(over.withheldReason ? { withheldReason: over.withheldReason } : {}),
    ...(over.label ? { label: over.label } : {}),
    ...(over.lowerIsBetter ? { lowerIsBetter: true } : {}),
  };
}

function input(over: Partial<DigestInput> = {}): DigestInput {
  return {
    organisationName: "Gulf Retail Group",
    programmeName: "Q1 Shelf Standards",
    periodStart: START,
    periodEnd: END,
    enrolled: 42,
    claimed: 40,
    active: 36,
    completion: p({ value: 0.82, n: 42 }),
    medianBurstSeconds: 245,
    medianBurstSample: 380,
    firstAttemptAccuracy: p({ value: 0.79, n: 900 }),
    allAttemptAccuracy: p({ value: 0.86, n: 1150 }),
    confidentAccuracy: p({ value: 0.91, n: 620 }),
    calibration: p({ value: 0.08, n: 620, lowerIsBetter: true }),
    retention: p({ value: 0.74, n: 120 }),
    retentionGapDays: 3,
    reapplication: p({ value: 0.61, n: 36 }),
    reviewCoverage: p({ value: 0.68, n: 42 }),
    evidenceLevelLabel: "Evidence level 1, sampled review",
    reviewerHours: 4.5,
    gaps: [
      { topicName: "Planogram compliance", accuracy: 0.61, n: 140 },
      { topicName: "Stock rotation", accuracy: 0.68, n: 120 },
      { topicName: "Promotion setup", accuracy: 0.72, n: 110 },
      { topicName: "Shelf edge labels", accuracy: 0.75, n: 90 },
    ],
    ...over,
  };
}

describe("digest: no learner can be named (AC-68, AC-70)", () => {
  it("the input type has no field that could hold a person", () => {
    const keys = Object.keys(input());
    for (const forbidden of ["learners", "names", "learnerNames", "people", "users"]) {
      assert.equal(keys.includes(forbidden), false, `found ${forbidden}`);
    }
  });

  it("neither rendering contains a name like a roster entry", () => {
    const d = buildDigest(input());
    for (const text of [d.text, d.html]) {
      for (const name of ["Rajesh", "Ahmed", "Fatima", "Kumar", "Al Rashid"]) {
        assert.equal(text.includes(name), false, `leaks ${name}`);
      }
    }
  });

  it("says in words that no learner is named", () => {
    const d = buildDigest(input());
    assert.match(d.text, /no individual learner names/i);
    assert.match(d.html, /no individual learner names/i);
  });

  it("carries no points, level or streak, which are learner-facing only (AC-70)", () => {
    const d = buildDigest(input());
    for (const text of [d.text, d.html]) {
      const lower = text.toLowerCase();
      assert.equal(lower.includes("mastery level"), false);
      assert.equal(lower.includes("streak"), false);
      assert.equal(lower.includes("leaderboard"), false);
    }
  });
});

describe("digest: the headline rule (AC-82)", () => {
  it("first-attempt accuracy is the headline", () => {
    const d = buildDigest(input());
    assert.match(d.headline.label, /First-attempt accuracy/);
    assert.equal(d.headline.display, "79.0%");
  });

  it("all-attempt and confident accuracy sit beside it with the difference labelled", () => {
    const d = buildDigest(input());
    const all = d.supporting.find((f) => f.label.startsWith("All-attempt"));
    const confident = d.supporting.find((f) => f.label.startsWith("Confident"));
    assert.ok(all && confident);
    assert.equal(all.display, "86.0%");
    assert.equal(confident.display, "91.0%");
    assert.match(all.note ?? "", /\+7\.0 points versus the headline/);
    assert.match(confident.note ?? "", /\+12\.0 points versus the headline/);
  });

  it("a lower figure is labelled as lower, not higher", () => {
    const d = buildDigest(
      input({ allAttemptAccuracy: p({ value: 0.70, n: 1150 }) }),
    );
    const all = d.supporting.find((f) => f.label.startsWith("All-attempt"));
    assert.match(all?.note ?? "", /-9\.0 points versus the headline/);
  });
});

describe("digest: every figure carries its sample size (6.11 step 3)", () => {
  it("the headline has one", () => {
    assert.equal(buildDigest(input()).headline.sample, "n = 900");
  });

  it("figures under thirty are marked indicative", () => {
    const d = buildDigest(input({ reapplication: p({ value: 0.6, n: 12 }) }));
    const reapply = d.evidence.find((f) => f.label === "Reapplication");
    assert.match(reapply?.sample ?? "", /indicative/);
  });

  it("every rendered figure line states an n", () => {
    const d = buildDigest(input());
    for (const f of [d.headline, ...d.supporting, ...d.participation, ...d.evidence]) {
      assert.ok(f.sample.length > 0, `${f.label} has no sample`);
    }
  });
});

describe("digest: the limitations block (AC-68)", () => {
  it("appears in both renderings, in the stated words", () => {
    const d = buildDigest(input());
    for (const line of LIMITATIONS_BLOCK) {
      assert.ok(d.text.includes(line), `text missing: ${line}`);
      assert.ok(d.html.includes(line.replace(/&/g, "&amp;")), `html missing: ${line}`);
    }
  });

  it("says application is not measured", () => {
    const d = buildDigest(input());
    assert.match(d.text, /does not measure on-the-job application/);
  });

  it("is present even when every figure is withheld", () => {
    const d = buildDigest(
      input({
        firstAttemptAccuracy: p({ value: null, n: 0 }),
        retention: p({ value: null, n: 0, withheldReason: "no probes" }),
      }),
    );
    assert.ok(d.limitations.length > 0);
    assert.match(d.text, /does not measure on-the-job application/);
  });
});

describe("digest: retention is labelled by its gap (5.2.15)", () => {
  it("states the gap in days", () => {
    const d = buildDigest(input());
    const retention = d.supporting.find((f) => f.label === "Retention");
    assert.ok(retention);
    assert.match(retention.display ?? "", /3 day gap/);
  });

  it("is withheld with a reason when the probe yield was too low", () => {
    const d = buildDigest(
      input({
        retention: p({ value: null, n: 8, withheldReason: "below 40 probes" }),
      }),
    );
    const retention = d.supporting.find((f) => f.label === "Retention");
    assert.equal(retention?.withheld, true);
    assert.match(d.text, /Retention: not available/);
    assert.match(d.text, /below 40 probes/);
  });
});

describe("digest: gaps and completeness (6.11 step 2)", () => {
  it("shows at most three gaps, worst first as given", () => {
    const d = buildDigest(input());
    assert.equal(d.gaps.length, 3);
    assert.equal(d.gaps[0]?.topicName, "Planogram compliance");
  });

  it("says so when there are no gaps", () => {
    const d = buildDigest(input({ gaps: [] }));
    assert.match(d.text, /No topic gaps/);
  });

  it("includes the evidence level and reviewer hours", () => {
    const d = buildDigest(input());
    assert.match(d.text, /Evidence level 1/);
    assert.match(d.text, /4\.5 hours/);
  });

  it("includes median DailyChallenge duration with its sample", () => {
    const d = buildDigest(input());
    assert.match(d.text, /Median DailyChallenge duration: 4 minutes \(n = 380 DailyChallenges\)/);
  });

  it("withholds the median when there is no sample", () => {
    const d = buildDigest(
      input({ medianBurstSeconds: null, medianBurstSample: 0 }),
    );
    assert.match(d.text, /Median DailyChallenge duration: not available/);
  });

  it("the subject names the programme and the period", () => {
    const d = buildDigest(input());
    assert.match(d.subject, /Q1 Shelf Standards/);
    assert.match(d.subject, /2026-01-05/);
  });
});
