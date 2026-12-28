/**
 * Learner behaviours that live in a component rather than a pure function.
 *
 * AC-117 and AC-108 are about what a screen does, not what a calculation returns,
 * so they are guarded by reading the component that implements them. These are
 * regression guards: they fail if someone adds a confirmation step to signing out,
 * or puts a job-impact question back on the completion screen (5.10.5).
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, "..", "..", "..");

const signOut = readFileSync(
  join(APP, "src", "components", "learner", "SignOutButton.tsx"),
  "utf8",
);
const DailyChallengeRunner = readFileSync(
  join(APP, "src", "components", "learner", "DailyChallengeRunner.tsx"),
  "utf8",
);

/**
 * Comments are removed before the check.
 *
 * The first version of this test failed against the comment that documents the
 * rule, which is the opposite of what it was looking for. Scanning code rather
 * than prose is the honest form.
 */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

describe("sign out: one tap, no confirmation (AC-117)", () => {
  it("posts to the logout route", () => {
    assert.match(signOut, /fetch\("\/api\/auth\/logout"/);
  });

  it("asks nothing before ending the session", () => {
    // A confirm dialog is the exact behaviour the criterion forbids.
    assert.doesNotMatch(signOut, /window\.confirm/, "no confirmation dialog");
    assert.doesNotMatch(signOut, /confirm\(/, "no confirmation step");
    assert.doesNotMatch(signOut, /Are you sure/i, "no are-you-sure prompt");
  });

  it("leaves the app on the same tap", () => {
    // A full load, so a cached authenticated page cannot survive the sign out.
    assert.match(signOut, /window\.location\.assign\("\/login"\)/);
  });
});

describe("DailyChallenge complete: no job impact question on the day of learning (AC-108)", () => {
  it("does not ask whether the learning affected the learner's job", () => {
    // 5.10.5: asking on the day of learning is the defect this guards.
    const code = withoutComments(DailyChallengeRunner);
    assert.doesNotMatch(
      code,
      /did this (help|affect)|job impact|affected your work|changed your job/i,
    );
  });

  it("still shows a completion state, so the screen is not empty", () => {
    assert.match(DailyChallengeRunner, /DailyChallenge complete/);
  });

  it("keeps the baseline wording separate from the normal completion", () => {
    assert.match(DailyChallengeRunner, /starting check is done/);
  });
});
