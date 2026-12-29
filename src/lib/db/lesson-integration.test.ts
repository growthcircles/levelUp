/**
 * End to end DailyChallenge tests: the real service, against a real Postgres.
 *
 * This is the closest thing to a learner journey that can run without a
 * browser. It proves the service and the schema agree about columns, that the
 * constraints fire when the service writes, and that the whole lifecycle holds
 * together: serve, grade, resume, complete, and refuse a second DailyChallenge.
 */

import { strict as assert } from "node:assert";
import { after, before, describe, it } from "node:test";

import { addDays } from "../domain/calendar.ts";
import { gradeAnswer, serveBurst, type ServedQuestion } from "../services/lesson.ts";
import { createTestDb, type TestDb } from "./harness.ts";
import { createSqlBurstRepository, seedLearner, seedProgramme } from "./sql-lesson-repo.ts";

let t: TestDb;
let mobileCounter = 100;

before(async () => {
  t = await createTestDb();
});

after(async () => {
  if (t) await t.close();
});

/** A fresh programme and learner for each test, so state cannot leak. */
async function setup(args: { mode?: "reinforcement" | "standalone" } = {}) {
  const seeded = await seedProgramme(t, { DailyChallengeSize: 4, questionCount: 12, ...args });
  mobileCounter += 1;
  const learner = await seedLearner(t, {
    orgId: seeded.orgId,
    cohortId: seeded.cohortId,
    programmeId: seeded.programmeId,
    mobile: `+96650000${mobileCounter}`,
  });
  return { ...seeded, ...learner, repo: createSqlBurstRepository(t) };
}

const DAY_ONE = new Date(Date.UTC(2026, 0, 5));

describe("integration: serve a DailyChallenge from real data", () => {
  it("creates a DailyChallenge and returns questions with no answers attached", async () => {
    const s = await setup();
    const result = await serveBurst(s.repo, s.learnerId, {
      today: DAY_ONE,
      random: () => 0.5,
    });

    assert.equal(result.kind, "served");
    if (result.kind !== "served") return;

    assert.equal(result.DailyChallenge.questions.length, 4);
    const json = JSON.stringify(result.DailyChallenge);
    assert.equal(json.includes("correctIndex"), false);
    assert.equal(json.includes("explanation"), false);
    assert.equal(json.includes("Because the cause"), false);
    // The options are sent, because the learner must see them. What is never
    // sent is which one is right, so the correct index cannot appear.
    assert.equal(json.includes("correct_index"), false);

    // The row really exists.
    const rows = await t.sql("select id from \"DailyChallenges\" where learner_id = $1", [s.learnerId]);
    assert.equal(rows.length, 1);
    const items = await t.sql("select question_id from \"DailyChallenge_items\" where \"DailyChallenge_id\" = $1", [
      result.DailyChallenge.DailyChallengeId,
    ]);
    assert.equal(items.length, 4);
  });

  it("records the presented option order, so a resume shows the same order", async () => {
    const s = await setup();
    const first = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.3 });
    if (first.kind !== "served") return assert.fail("expected served");

    const second = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.9 });
    if (second.kind !== "served") return assert.fail("expected served");

    assert.equal(second.DailyChallenge.DailyChallengeId, first.DailyChallenge.DailyChallengeId);
    assert.deepEqual(
      second.DailyChallenge.questions.map((q: ServedQuestion) => q.options),
      first.DailyChallenge.questions.map((q: ServedQuestion) => q.options),
      "a resume must not reshuffle the options under the learner",
    );
  });

  it("refuses a second DailyChallenge once the first is complete (AC-07)", async () => {
    const s = await setup();
    const first = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (first.kind !== "served") return assert.fail("expected served");

    await s.repo.completeBurst(first.DailyChallenge.DailyChallengeId, 20, 240_000);

    const second = await serveBurst(s.repo, s.learnerId, {
      today: DAY_ONE,
      random: () => 0.5,
    });
    assert.equal(second.kind, "already_completed");
  });

  it("the database itself refuses two DailyChallenges on one day (AC-07, second layer)", async () => {
    const s = await setup();
    const first = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (first.kind !== "served") return assert.fail("expected served");

    let message = "";
    try {
      await t.sql(
        `insert into \"DailyChallenges\" (learner_id, local_date, programme_id)
         select learner_id, local_date, programme_id
         from \"DailyChallenges\" where learner_id = $1 and local_date = '2026-01-05' limit 1`,
        [s.learnerId],
      );
    } catch (e) {
      message = (e as Error).message;
    }
    assert.match(message, /bursts_unique_per_day_programme/);
  });
});

describe("integration: grading writes the ladder", () => {
  it("a first correct answer sets the state to the bottom rung with a tomorrow due date", async () => {
    const s = await setup();
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const correctIndex = q.options!.indexOf("Right answer");
    assert.ok(correctIndex >= 0);

    const outcome = await gradeAnswer(
      s.repo,
      s.learnerId,
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: correctIndex },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: DAY_ONE,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
      },
    );

    assert.ok(outcome);
    assert.equal(outcome?.correct, true);

    const state = await s.repo.getQuestionState(s.learnerId, q.id);
    assert.ok(state);
    assert.equal(state?.rung, 0, "a first correct does not promote");
    assert.equal(state?.correctsSincePromotion, 1);
    assert.equal(state?.dueDate.toISOString().slice(0, 10), "2026-01-06");
  });

  it("a wrong answer resets to rung zero and records the attempt", async () => {
    const s = await setup();
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const wrongIndex = q.options!.indexOf("Wrong one");
    const outcome = await gradeAnswer(
      s.repo,
      s.learnerId,
      served.DailyChallenge.DailyChallengeId,
      { questionId: q.id, response: { index: wrongIndex }, confidence: "certain", cardShown: false },
      {
        today: DAY_ONE,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
      },
    );

    assert.equal(outcome?.correct, false);
    assert.equal(outcome?.confidenceGap, true, "certain and wrong is a confidence gap");

    const rows = await t.sql<{ is_taught_exposure: boolean; is_practice: boolean }>(
      "select is_taught_exposure, is_practice from attempts where question_id = $1",
      [q.id],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.is_taught_exposure, false);
    assert.equal(rows[0]?.is_practice, false);
  });

  it("the attempt unique constraint stops a double award (AC-41)", async () => {
    const s = await setup();
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const ctx = {
      today: DAY_ONE,
      intervalProfile: "short" as const,
      isPractice: false,
      isBaseline: false,
      isProbe: false,
    };
    const input = {
      questionId: q.id,
      response: { index: q.options!.indexOf("Right answer") },
      confidence: "certain" as const,
      cardShown: false,
    };

    const first = await gradeAnswer(s.repo, s.learnerId, served.DailyChallenge.DailyChallengeId, input, ctx);
    assert.ok(first);

    // The service refuses to call the repository a second time.
    const second = await gradeAnswer(s.repo, s.learnerId, served.DailyChallenge.DailyChallengeId, input, ctx);
    assert.equal(second, null);

    // And the database refuses it even if something bypassed the service.
    let message = "";
    try {
      await t.sql(
        `insert into attempts (learner_id, \"DailyChallenge_id\", question_id, confidence, answered_index, correct)
         values ($1, $2, $3, 'certain', 0, true)`,
        [s.learnerId, served.DailyChallenge.DailyChallengeId, q.id],
      );
    } catch (e) {
      message = (e as Error).message;
    }
    assert.match(message, /attempts_unique_per_item/);
  });

  it("a practice attempt records the row and writes no state (5.2.12)", async () => {
    const s = await setup();
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    await gradeAnswer(
      s.repo,
      s.learnerId,
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: q.options!.indexOf("Right answer") },
        confidence: "not_sure",
        cardShown: false,
      },
      {
        today: DAY_ONE,
        intervalProfile: "short",
        isPractice: true,
        isBaseline: false,
        isProbe: false,
      },
    );

    assert.equal(await s.repo.getQuestionState(s.learnerId, q.id), null);
    const attempts = await t.sql(
      "select 1 from attempts where question_id = $1 and is_practice = true",
      [q.id],
    );
    assert.equal(attempts.length, 1);
  });
});

describe("integration: a standalone cohort opens with a baseline (AC-66)", () => {
  it("the first DailyChallenge is flagged, creates no state, and awards nothing", async () => {
    const s = await setup({ mode: "standalone" });
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    assert.equal(served.DailyChallenge.isBaseline, true);

    const q = served.DailyChallenge.questions[0]!;
    await gradeAnswer(
      s.repo,
      s.learnerId,
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: q.options!.indexOf("Right answer") },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: DAY_ONE,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: true,
        isProbe: false,
      },
    );

    assert.equal(
      await s.repo.getQuestionState(s.learnerId, q.id),
      null,
      "a baseline is a measurement, not training",
    );
    const rows = await t.sql<{ is_baseline: boolean }>(
      "select is_baseline from attempts where question_id = $1",
      [q.id],
    );
    assert.equal(rows[0]?.is_baseline, true);
  });
});

describe("integration: the whole DailyChallenge lifecycle", () => {
  it("serves, answers every question, completes, and advances the streak", async () => {
    const s = await setup();
    const served = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");

    let correct = 0;
    for (const q of served.DailyChallenge.questions) {
      const outcome = await gradeAnswer(
        s.repo,
        s.learnerId,
        served.DailyChallenge.DailyChallengeId,
        {
          questionId: q.id,
          response: { index: q.options!.indexOf("Right answer") },
          confidence: "fairly_sure",
          cardShown: false,
        },
        {
          today: DAY_ONE,
          intervalProfile: "short",
          isPractice: false,
          isBaseline: false,
          isProbe: q.isProbe,
        },
      );
      if (outcome?.correct) correct += 1;
    }

    assert.equal(correct, 4);
    await s.repo.completeBurst(served.DailyChallenge.DailyChallengeId, correct * 10, 180_000);

    const DailyChallenges = await t.sql<{ status: string; score: number }>(
      "select status, score from \"DailyChallenges\" where id = $1",
      [served.DailyChallenge.DailyChallengeId],
    );
    assert.equal(DailyChallenges[0]?.status, "completed");
    assert.equal(DailyChallenges[0]?.score, 40);

    const streaks = await t.sql<{ current: number }>(
      "select current from streaks where learner_id = $1",
      [s.learnerId],
    );
    assert.equal(streaks.length, 1, "a completed DailyChallenge advances the streak");
    assert.equal(streaks[0]?.current, 1);

    const states = await t.sql(
      "select 1 from question_states where learner_id = $1",
      [s.learnerId],
    );
    assert.equal(states.length, 4, "every answered item got a scheduling state");
  });

  it("the next day serves a new DailyChallenge with the items due", async () => {
    const s = await setup();
    const dayOne = await serveBurst(s.repo, s.learnerId, { today: DAY_ONE, random: () => 0.5 });
    if (dayOne.kind !== "served") return assert.fail("expected served");

    for (const q of dayOne.DailyChallenge.questions) {
      await gradeAnswer(
        s.repo,
        s.learnerId,
        dayOne.DailyChallenge.DailyChallengeId,
        {
          questionId: q.id,
          response: { index: q.options!.indexOf("Right answer") },
          confidence: "certain",
          cardShown: false,
        },
        {
          today: DAY_ONE,
          intervalProfile: "short",
          isPractice: false,
          isBaseline: false,
          isProbe: false,
        },
      );
    }
    await s.repo.completeBurst(dayOne.DailyChallenge.DailyChallengeId, 40, 180_000);

    const dayTwo = await serveBurst(s.repo, s.learnerId, {
      today: addDays(DAY_ONE, 1),
      random: () => 0.5,
    });
    assert.equal(dayTwo.kind, "served");
    if (dayTwo.kind !== "served") return;

    assert.notEqual(dayTwo.DailyChallenge.DailyChallengeId, dayOne.DailyChallenge.DailyChallengeId);
    // The four answered items were due today, so they come back first.
    const dueIds = new Set(dayOne.DailyChallenge.questions.map((q) => q.id));
    const returned = dayTwo.DailyChallenge.questions.filter((q: ServedQuestion) => dueIds.has(q.id));
    assert.equal(returned.length, 4, "the due items are served before new ones");
  });
});
