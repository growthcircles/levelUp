/**
 * DailyChallenge scoring, 5.1 and AC-55.
 *
 * A probe is a measurement item. If a probe did not score, a learner would be
 * penalised for being measured, and the DailyChallenge score would quietly depend on which
 * items happened to be probes.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { scoreBurst, type ScorableAttempt } from "./scoring.ts";

function attempt(over: Partial<ScorableAttempt> = {}): ScorableAttempt {
  return {
    correct: true,
    isBaseline: false,
    isProbe: false,
    isPractice: false,
    ...over,
  };
}

describe("scoring: a probe counts like any other attempt (AC-55)", () => {
  it("awards ten points for a correct probe", () => {
    const result = scoreBurst([attempt({ isProbe: true, correct: true })]);
    assert.equal(result.score, 10, "a correct probe must score");
    assert.equal(result.correct, 1);
    assert.equal(result.scored, 1);
  });

  it("includes a probe in the scored count, not just the points", () => {
    const withoutProbe = scoreBurst([attempt({ correct: true })]);
    const withProbe = scoreBurst([
      attempt({ correct: true }),
      attempt({ correct: true, isProbe: true }),
    ]);

    assert.equal(withProbe.scored, withoutProbe.scored + 1);
    assert.equal(withProbe.score, withoutProbe.score + 10);
  });

  it("counts a wrong probe as wrong, like any other wrong answer", () => {
    const result = scoreBurst([attempt({ correct: false, isProbe: true })]);
    assert.equal(result.score, 0);
    assert.equal(result.correct, 0);
    assert.equal(result.scored, 1, "it is still a served item");
  });

  it("reports how many probes were in the DailyChallenge, separately from the score", () => {
    const result = scoreBurst([
      attempt({ isProbe: true }),
      attempt({ isProbe: true }),
      attempt(),
    ]);
    assert.equal(result.probes, 2, "probes are reported on their own");
    assert.equal(result.score, 30, "and still scored");
  });
});

describe("scoring: baseline attempts never count", () => {
  it("excludes a baseline attempt from score and count", () => {
    const result = scoreBurst([
      attempt({ isBaseline: true, correct: true }),
      attempt({ correct: true }),
    ]);
    assert.equal(result.scored, 1);
    assert.equal(result.score, 10);
  });

  it("a baseline DailyChallenge of all-correct items scores zero", () => {
    const result = scoreBurst([
      attempt({ isBaseline: true }),
      attempt({ isBaseline: true }),
    ]);
    assert.equal(result.score, 0);
    assert.equal(result.scored, 0);
  });
});

describe("scoring: an empty DailyChallenge is zero, not a crash", () => {
  it("returns zero for no attempts", () => {
    const result = scoreBurst([]);
    assert.deepEqual(result, { score: 0, scored: 0, correct: 0, probes: 0 });
  });
});
