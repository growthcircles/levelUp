/**
 * DailyChallenge service tests. The centrepiece is AC-12: no answer may reach the client.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { addDays } from "../domain/calendar.ts";
import { gradeAnswer, recordedFeedback, serveBurst, type ServedQuestion } from "./lesson.ts";
import { InMemoryRepo, type SeedEnrolment, type SeedQuestion } from "./fake-repo.ts";

const MON = new Date(Date.UTC(2026, 0, 5));

function enrolment(over: Partial<SeedEnrolment> = {}): SeedEnrolment {
  return {
    enrolmentId: "e1",
    cohortId: "c1",
    programmeId: "p1",
    mode: "reinforcement",
    intervalProfile: "short",
    probeGapDays: 3,
    DailyChallengeSize: 8,
    calendarDays: [1, 2, 3, 4, 5],
    windowStart: addDays(MON, -1),
    windowEnd: addDays(MON, 30),
    ...over,
  };
}

function question(id: string, topic: string, over: Partial<SeedQuestion> = {}): SeedQuestion {
  return {
    id,
    programmeId: "p1",
    topicId: topic,
    stem: `Scenario ${id}: what should happen next?`,
    options: ["Alpha action", "Beta action", "Gamma action", "Delta action"],
    correctIndex: 0,
    explanation: "Alpha is correct because it addresses the cause first.",
    teachback: "Checking the cause prevents a repeat.",
    difficulty: 2,
    ...over,
  };
}

function repoWithBank(count = 24): InMemoryRepo {
  const repo = new InMemoryRepo();
  repo.enrolments.set("l1", [enrolment()]);
  for (let i = 0; i < count; i += 1) {
    const q = question(`q${i}`, `t${i % 4}`);
    repo.questions.set(q.id, q);
  }
  repo.topicCount = 4;
  return repo;
}

describe("serve: payload safety (AC-12, AC-54)", () => {
  it("never includes the correct index, the explanation or the teachback", async () => {
    const repo = repoWithBank();
    const result = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    assert.equal(result.kind, "served");
    if (result.kind !== "served") return;

    const json = JSON.stringify(result.DailyChallenge);
    assert.equal(json.includes("correctIndex"), false, "correctIndex leaked");
    assert.equal(json.includes("explanation"), false, "explanation leaked");
    assert.equal(json.includes("teachback"), false, "teachback leaked");
    assert.equal(json.includes("Alpha is correct"), false, "answer text leaked");

    for (const q of result.DailyChallenge.questions) {
      assert.equal(Object.hasOwn(q, "correctIndex"), false);
      assert.equal(Object.hasOwn(q, "explanation"), false);
    }
  });

  it("serves the configured DailyChallenge size with no repeated items", async () => {
    const repo = repoWithBank();
    const result = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    assert.equal(result.kind, "served");
    if (result.kind !== "served") return;
    assert.equal(result.DailyChallenge.questions.length, 8);
    const ids = result.DailyChallenge.questions.map((q: ServedQuestion) => q.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("shuffles options but keeps the text set identical", async () => {
    const repo = repoWithBank();
    const result = await serveBurst(repo, "l1", {
      today: MON,
      random: () => 0.9,
    });
    if (result.kind !== "served") return assert.fail("expected served");
    for (const q of result.DailyChallenge.questions) {
      assert.deepEqual(
        [...(q.options || [])].sort(),
        ["Alpha action", "Beta action", "Gamma action", "Delta action"].sort(),
      );
    }
  });
});

describe("serve: pre-ordered bank (LevelUp Sprint)", () => {
  it("serves the whole bank in the given order and never as a survey baseline", async () => {
    const repo = repoWithBank(16);
    const order = Array.from({ length: 16 }, (_, i) => `q${15 - i}`);
    const result = await serveBurst(repo, "l1", {
      today: MON,
      random: () => 0.5,
      questionOrder: order,
    });
    assert.equal(result.kind, "served");
    if (result.kind !== "served") return;

    // The bank is 16 questions but DailyChallengeSize is 8 and the per-topic
    // cap is 2: neither applies to a pre-ordered lesson, and the first burst
    // is not turned into a baseline survey.
    assert.equal(result.DailyChallenge.isBaseline, false);
    assert.deepEqual(
      result.DailyChallenge.questions.map((q: ServedQuestion) => q.id),
      order,
    );
  });

  it("drops ids that are not published candidates", async () => {
    const repo = repoWithBank(16);
    const result = await serveBurst(repo, "l1", {
      today: MON,
      random: () => 0.5,
      questionOrder: ["q3", "not-a-question", "q0"],
    });
    assert.equal(result.kind, "served");
    if (result.kind !== "served") return;
    assert.deepEqual(
      result.DailyChallenge.questions.map((q: ServedQuestion) => q.id),
      ["q3", "q0"],
    );
  });
});

describe("serve: one DailyChallenge per local date (AC-07)", () => {
  it("refuses a second DailyChallenge on the same day after completion", async () => {
    const repo = repoWithBank();
    const first = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (first.kind !== "served") return assert.fail("expected served");
    repo.completeExistingBurst(first.DailyChallenge.DailyChallengeId);

    const second = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    assert.equal(second.kind, "already_completed");
    if (second.kind !== "already_completed") return;
    assert.equal(second.nextAvailableOn.toISOString().slice(0, 10), "2026-01-06");
  });

  it("resumes the open DailyChallenge rather than creating a second one", async () => {
    const repo = repoWithBank();
    const first = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (first.kind !== "served") return assert.fail("expected served");
    const second = await serveBurst(repo, "l1", { today: MON, random: () => 0.7 });
    if (second.kind !== "served") return assert.fail("expected served");

    assert.equal(second.DailyChallenge.DailyChallengeId, first.DailyChallenge.DailyChallengeId);
    assert.deepEqual(
      second.DailyChallenge.questions.map((q: ServedQuestion) => q.id),
      first.DailyChallenge.questions.map((q: ServedQuestion) => q.id),
    );
    assert.equal(repo.DailyChallenges.size, 1, "only one DailyChallenge row");
  });

  it("serves a new DailyChallenge the next day", async () => {
    const repo = repoWithBank();
    const first = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (first.kind !== "served") return assert.fail("expected served");
    repo.completeExistingBurst(first.DailyChallenge.DailyChallengeId);

    const next = await serveBurst(repo, "l1", {
      today: addDays(MON, 1),
      random: () => 0.5,
    });
    assert.equal(next.kind, "served");
  });
});

describe("serve: access windows (AC-05, AC-06)", () => {
  it("refuses outside the cohort window", async () => {
    const repo = repoWithBank();
    const result = await serveBurst(repo, "l1", {
      today: addDays(MON, 60),
      random: () => 0.5,
    });
    assert.equal(result.kind, "no_access");
  });

  it("refuses with no live enrolment", async () => {
    const repo = new InMemoryRepo();
    const result = await serveBurst(repo, "nobody", { today: MON });
    assert.equal(result.kind, "no_access");
  });

  it("refuses when no questions are published", async () => {
    const repo = new InMemoryRepo();
    repo.enrolments.set("l1", [enrolment()]);
    const result = await serveBurst(repo, "l1", { today: MON });
    assert.equal(result.kind, "nothing_to_serve");
  });
});

describe("serve: baseline (AC-66)", () => {
  it("a standalone cohort's first DailyChallenge is a baseline", async () => {
    const repo = repoWithBank();
    repo.enrolments.set("l1", [enrolment({ mode: "standalone" })]);
    const result = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (result.kind !== "served") return assert.fail("expected served");
    assert.equal(result.DailyChallenge.isBaseline, true);
  });

  it("the first DailyChallenge is always a baseline (pre-survey), whatever the mode", async () => {
    const repo = repoWithBank(); // mode defaults to "reinforcement"
    const result = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (result.kind !== "served") return assert.fail("expected served");
    assert.equal(result.DailyChallenge.isBaseline, true);
  });
});

describe("grade: the served index is mapped back through the shuffle", () => {
  it("marks the wrong option wrong even when the options were reordered", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    // The served order is a permutation of the canonical order. Find where the
    // known-correct option text actually sits in the served list.
    const corrected = q.options!.indexOf("Alpha action");
    const wrongServed = (corrected + 1) % (q.options?.length ?? 0);

    const DailyChallenge = await repo.findBurst("l1", MON);
    assert.ok(DailyChallenge);
    const items = await repo.getBurstItems(DailyChallenge.id);
    const item = items.find((i) => i.questionId === q.id);
    assert.ok(item);
    const optionOrder = item.optionOrder;

    // Answering a served position that is NOT the canonical correct one must be
    // marked wrong.
    const wrongOutcome = await gradeAnswer(
      repo,
      "l1",
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: wrongServed },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: MON,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
        optionOrder,
      },
    );
    assert.ok(wrongOutcome);
    assert.equal(wrongOutcome?.correct, false, "a wrong option must grade wrong");

    // And the correct served position must be marked right.
    const q2 = served.DailyChallenge.questions[1]!;
    const corrected2 = q2.options!.indexOf("Alpha action");
    const rightOutcome = await gradeAnswer(
      repo,
      "l1",
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q2.id,
        response: { index: corrected2 },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: MON,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
        optionOrder: items.find((i) => i.questionId === q2.id)?.optionOrder,
      },
    );
    assert.ok(rightOutcome);
    assert.equal(rightOutcome?.correct, true, "the correct option must grade right");
  });

  it("reveals the correct text and its served position, not the canonical one", async () => {
    // The bug this covers: the reveal used the canonical index against the served
    // list, so a wrong answer was followed by a different wrong option presented
    // as the correct one.
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const DailyChallenge = await repo.findBurst("l1", MON);
    const item = (await repo.getBurstItems(DailyChallenge!.id)).find(
      (i) => i.questionId === q.id,
    )!;

    const servedCorrect = q.options!.indexOf("Alpha action");
    const wrongServed = (servedCorrect + 1) % (q.options?.length ?? 0);

    const outcome = await gradeAnswer(
      repo,
      "l1",
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: wrongServed },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: MON,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
        optionOrder: item.optionOrder,
      },
    );

    assert.ok(outcome);
    assert.equal(outcome?.correct, false);

    // The text must be the correct option, not whatever sat at the canonical index.
    assert.equal(
      outcome?.correctText,
      "Alpha action",
      "the reveal must name the correct option's text",
    );

    // And the served index must point at it in the list the learner saw.
    assert.equal(
      q.options![outcome!.correctServedIndex],
      "Alpha action",
      "the served index must land on the correct option",
    );

    // The old bug would have shown this instead.
    assert.notEqual(
      outcome!.correctServedIndex,
      wrongServed,
      "the reveal must not point at the answer the learner chose",
    );
  });

  it("stores the canonical index, not the served position", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;
    const DailyChallenge = await repo.findBurst("l1", MON);
    const item = (await repo.getBurstItems(DailyChallenge!.id)).find(
      (i) => i.questionId === q.id,
    )!;

    const servedCorrect = q.options!.indexOf("Alpha action");
    await gradeAnswer(
      repo,
      "l1",
      served.DailyChallenge.DailyChallengeId,
      {
        questionId: q.id,
        response: { index: servedCorrect },
        confidence: "certain",
        cardShown: false,
      },
      {
        today: MON,
        intervalProfile: "short",
        isPractice: false,
        isBaseline: false,
        isProbe: false,
        optionOrder: item.optionOrder,
      },
    );

    const saved = repo.savedAttempts.find((a) => a.questionId === q.id);
    assert.ok(saved);
    // The attempt row stores the response object; the index it carries is the
    // canonical one (the DB column is `attempts.answered_index`), never the
    // shuffled position the learner tapped.
    const stored = saved?.response as { index?: number } | undefined;
    assert.equal(
      stored?.index,
      item.optionOrder[servedCorrect],
      "the stored index must be canonical",
    );
  });
});

describe("grade: feedback and state (5.4.3, AC-41)", () => {
  it("returns the explanation on every answer and the teachback only when wrong", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const right = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, {
      questionId: q.id,
      response: { index: q.options!.indexOf("Alpha action") },
      confidence: "certain",
      cardShown: false,
    }, {
      today: MON,
      intervalProfile: "short",
      isPractice: false,
      isBaseline: false,
      isProbe: q.isProbe,
    });
    assert.ok(right);
    assert.equal(right?.correct, true);
    assert.ok(right?.explanation);
    assert.equal(right?.teachback, null);

    const q2 = served.DailyChallenge.questions[1]!;
    const wrong = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, {
      questionId: q2.id,
      response: { index: q2.options!.indexOf("Beta action") },
      confidence: "not_sure",
      cardShown: false,
    }, {
      today: MON,
      intervalProfile: "short",
      isPractice: false,
      isBaseline: false,
      isProbe: q2.isProbe,
    });
    assert.ok(wrong);
    assert.equal(wrong?.correct, false);
    assert.equal(wrong?.correctServedIndex, q.options!.indexOf("Alpha action"));
    assert.ok(wrong?.teachback);
  });

  it("refuses a duplicate attempt on the same question, leaving one row (AC-41, AC-129)", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;
    const ctx = {
      today: MON,
      intervalProfile: "short" as const,
      isPractice: false,
      isBaseline: false,
      isProbe: q.isProbe,
    };
    const input = {
      questionId: q.id,
      response: { index: 0 },
      confidence: "certain" as const,
      cardShown: false,
    };
    const first = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, input, ctx);
    const second = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, input, ctx);
    assert.ok(first);
    assert.equal(second, null);
    assert.equal(repo.savedAttempts.filter((a) => a.questionId === q.id).length, 1);
  });

  it("returns the same feedback for a repeat of a recorded answer (idempotent)", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;
    const item = (await repo.getBurstItems(served.DailyChallenge.DailyChallengeId)).find(
      (i) => i.questionId === q.id,
    );
    const ctx = {
      today: MON,
      intervalProfile: "short" as const,
      isPractice: false,
      isBaseline: false,
      isProbe: q.isProbe,
      optionOrder: item?.optionOrder,
    };
    const input = {
      questionId: q.id,
      response: { index: q.options!.indexOf("Beta action") },
      confidence: "certain" as const,
      cardShown: false,
    };
    const first = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, input, ctx);
    assert.ok(first);
    assert.equal(first.correct, false);

    const replay = await recordedFeedback(
      repo,
      served.DailyChallenge.DailyChallengeId,
      q.id,
    );
    assert.ok(replay, "a duplicate reply must still carry the result");
    assert.equal(replay.correct, false);
    assert.equal(replay.correctText, first.correctText);
    assert.equal(replay.correctText, first.correctText);
    assert.equal(replay.explanation, first.explanation);
    assert.equal(replay.teachback, first.teachback);
  });

  it("has no recorded feedback for a question that was not answered yet", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;
    const replay = await recordedFeedback(repo, served.DailyChallenge.DailyChallengeId, q.id);
    assert.equal(replay, null);
  });

  it("a taught exposure sets state but does not count as a confirmation (AC-119)", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    const out = await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, {
      questionId: q.id,
      response: { index: q.options!.indexOf("Alpha action") },
      confidence: "certain",
      cardShown: true,
    }, {
      today: MON,
      intervalProfile: "short",
      isPractice: false,
      isBaseline: false,
      isProbe: false,
    });
    assert.ok(out);
    const state = await repo.getQuestionState("l1", q.id);
    assert.ok(state);
    assert.equal(state?.correctsSincePromotion, 0, "taught exposure is not a confirmation");
    assert.equal(state?.rung, 0);
    assert.equal(state?.lastSeenOn?.toISOString().slice(0, 10), "2026-01-05");

    // AC-119: the attempt itself must be recorded as a taught first exposure, not
    // only reflected in scheduling state, or reporting cannot tell it apart from
    // an unaided answer.
    const saved = repo.savedAttempts.find((a) => a.questionId === q.id);
    assert.ok(saved, "the attempt is recorded");
    assert.equal(
      saved?.isTaughtExposure,
      true,
      "the row is marked as a taught first exposure",
    );
    assert.equal(saved?.isPractice, false, "a taught exposure is not practice");
  });

  it("practice records an attempt but writes no scheduling state (5.2.12)", async () => {
    const repo = repoWithBank();
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    const q = served.DailyChallenge.questions[0]!;

    await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, {
      questionId: q.id,
      response: { index: 0 },
      confidence: "not_sure",
      cardShown: false,
    }, {
      today: MON,
      intervalProfile: "short",
      isPractice: true,
      isBaseline: false,
      isProbe: false,
    });
    assert.equal(await repo.getQuestionState("l1", q.id), null);
    assert.equal(repo.savedAttempts.length, 1);
  });

  it("a baseline attempt writes no scheduling state (AC-66)", async () => {
    const repo = repoWithBank();
    repo.enrolments.set("l1", [enrolment({ mode: "standalone" })]);
    const served = await serveBurst(repo, "l1", { today: MON, random: () => 0.5 });
    if (served.kind !== "served") return assert.fail("expected served");
    assert.equal(served.DailyChallenge.isBaseline, true);
    const q = served.DailyChallenge.questions[0]!;

    await gradeAnswer(repo, "l1", served.DailyChallenge.DailyChallengeId, {
      questionId: q.id,
      response: { index: 0 },
      confidence: "certain",
      cardShown: false,
    }, {
      today: MON,
      intervalProfile: "short",
      isPractice: false,
      isBaseline: true,
      isProbe: false,
    });
    assert.equal(await repo.getQuestionState("l1", q.id), null);
  });
});
