/**
 * DailyChallenge session tests. The flow order is the whole point: question, then
 * confidence, then answer, then feedback (5.2, 6.5).
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  answeredCount,
  canAdvance,
  correctCount,
  currentQuestion,
  reducer,
  startSession,
  summarise,
  type DailyChallengeAction,
  type DailyChallengeState,
  type SessionQuestion,
} from "./lesson-session.ts";

function question(id: string, over: Partial<SessionQuestion> = {}): SessionQuestion {
  return {
    id,
    stem: `Scenario ${id}`,
    options: ["Alpha", "Beta", "Gamma"],
    body: { options: ["Alpha", "Beta", "Gamma"] } as const,
    teachFirst: false,
    cardId: null,
    isProbe: false,
    questionType: "single_choice",
    ...over,
  };
}

function fresh(over: Partial<Parameters<typeof startSession>[0]> = {}): DailyChallengeState {
  return startSession({
    DailyChallengeId: "b1",
    isBaseline: false,
    questions: [question("q1"), question("q2"), question("q3")],
    ...over,
  });
}

function run(state: DailyChallengeState, ...actions: DailyChallengeAction[]): DailyChallengeState {
  return actions.reduce(reducer, state);
}

const ok = (correct: boolean): DailyChallengeAction => ({
  type: "grade_succeeded",
  feedback: {
    correct,
    correctServedIndex: 0,
    explanation: "Because of the cause.",
    teachback: correct ? null : "Check the cause first.",
  },
});

describe("session: the fixed order (5.2, 6.5)", () => {
  it("opens on the question, not on confidence", () => {
    assert.equal(fresh().phase, "question");
  });

  it("choosing an option moves to confidence, before any answer is sent", () => {
    const s = run(fresh(), { type: "select_option", index: 1 });
    assert.equal(s.phase, "confidence");
    assert.equal(s.selectedIndex, 1);
    assert.equal(s.feedback, null, "no feedback before the answer");
  });

  it("choosing a confidence moves to submitting", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 1 },
      { type: "set_confidence", confidence: "certain" },
    );
    assert.equal(s.phase, "submitting");
    assert.equal(s.confidence, "certain");
  });

  it("a success shows feedback and records the answer once", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "fairly_sure" },
      ok(true),
    );
    assert.equal(s.phase, "feedback");
    assert.equal(s.feedback?.correct, true);
    assert.equal(answeredCount(s), 1);
    assert.equal(correctCount(s), 1);
  });
});

describe("session: guards against double submission", () => {
  it("a second option tap is ignored once confidence is being asked", () => {
    const s = run(fresh(), { type: "select_option", index: 0 });
    const again = reducer(s, { type: "select_option", index: 2 });
    assert.equal(again.selectedIndex, 0);
    assert.equal(again.phase, "confidence");
  });

  it("a second confidence tap cannot re-submit", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
    );
    const again = reducer(s, { type: "set_confidence", confidence: "not_sure" });
    assert.equal(again.confidence, "certain");
    assert.equal(again.phase, "submitting");
  });

  it("a duplicate grade result does not double count", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
      ok(true),
    );
    const dup = reducer(s, ok(true));
    assert.equal(answeredCount(dup), 1, "still one answer");
  });

  it("advance is refused unless feedback is showing", () => {
    const s = fresh();
    assert.equal(canAdvance(s), false);
    const advanced = reducer(s, { type: "advance" });
    assert.equal(advanced.index, 0);
  });

  it("an out of range option is refused", () => {
    const s = fresh();
    assert.equal(reducer(s, { type: "select_option", index: 9 }).phase, "question");
    assert.equal(reducer(s, { type: "select_option", index: -1 }).phase, "question");
  });
});

describe("session: a duplicate reply must not skip feedback", () => {
  it("advances only when the skip names the question in play", () => {
    let s = fresh();
    const firstId = s.questions[0]!.id;

    // The learner answers question 1 and sees feedback.
    s = run(
      s,
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
      ok(true),
    );
    assert.equal(s.phase, "feedback");
    assert.equal(s.index, 0);

    // A late duplicate reply for question 1 arrives after the learner has moved
    // to question 2. It must not advance past question 2 without feedback.
    s = reducer(s, { type: "advance" });
    const secondId = s.questions[1]!.id;
    assert.equal(s.index, 1);

    const after = reducer(s, { type: "skip_answered", questionId: firstId });
    assert.equal(after.index, 1, "a stale skip must be ignored");
    assert.equal(after.phase, "question");
    assert.notEqual(secondId, firstId);
  });

  it("skips the question in play when the server says it was answered before", () => {
    let s = fresh();
    const id = s.questions[0]!.id;
    s = run(s, { type: "select_option", index: 0 }, { type: "set_confidence", confidence: "certain" });
    assert.equal(s.phase, "submitting");

    const after = reducer(s, { type: "skip_answered", questionId: id });
    assert.equal(after.index, 1, "the answered question is skipped");
    assert.equal(after.phase, "question");
    assert.equal(after.selectedIndex, null);
    assert.equal(after.confidence, null);
  });

  it("ignores a skip once feedback is showing, so a late duplicate cannot hide the result", () => {
    let s = fresh();
    const id = s.questions[0]!.id;
    s = run(
      s,
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
      ok(false),
    );
    assert.equal(s.phase, "feedback");
    assert.equal(s.feedback?.correct, false);

    const after = reducer(s, { type: "skip_answered", questionId: id });
    assert.equal(after.phase, "feedback", "the result stays on screen");
    assert.equal(after.index, 0);
    assert.equal(after.feedback?.correct, false);
  });

  it("does nothing when the skip names a question that is not in play", () => {
    const s = fresh();
    const after = reducer(s, { type: "skip_answered", questionId: "not-in-this-DailyChallenge" });
    assert.equal(after.index, 0);
    assert.equal(after.phase, "question");
  });

  it("completes correctly when a skip removes the final question", () => {
    let s = fresh();
    for (let i = 0; i < 2; i += 1) {
      s = run(
        s,
        { type: "select_option", index: 0 },
        { type: "set_confidence", confidence: "certain" },
        ok(true),
        { type: "advance" },
      );
    }
    assert.equal(s.index, 2);
    const lastId = s.questions[2]!.id;
    s = run(
      s,
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
      { type: "skip_answered", questionId: lastId },
    );
    assert.equal(s.phase, "complete");
    assert.equal(answeredCount(s), 2, "the skipped item is not counted as answered");
  });
});

describe("session: advancing and completing", () => {
  function answerAll(correctPattern: boolean[]): DailyChallengeState {
    let s = fresh();
    for (const correct of correctPattern) {
      s = run(
        s,
        { type: "select_option", index: 0 },
        { type: "set_confidence", confidence: "certain" },
        ok(correct),
        { type: "advance" },
      );
    }
    return s;
  }

  it("advances to the next question with state reset", () => {
    const s = answerAll([true]);
    assert.equal(s.index, 1);
    assert.equal(s.phase, "question");
    assert.equal(s.selectedIndex, null);
    assert.equal(s.confidence, null);
    assert.equal(s.feedback, null);
  });

  it("completes after the last question", () => {
    const s = answerAll([true, false, true]);
    assert.equal(s.phase, "complete");
    assert.equal(answeredCount(s), 3);
    assert.equal(correctCount(s), 2);
    const sum = summarise(s);
    assert.equal(sum.complete, true);
    assert.equal(sum.total, 3);
    assert.equal(sum.answered, 3);
    assert.equal(sum.correct, 2);
    assert.equal(sum.percent, 67);
  });

  it("shows no question once complete", () => {
    const s = answerAll([true, true, true]);
    assert.equal(currentQuestion(s), undefined);
  });
});

describe("session: teaching cards (5.4.1)", () => {
  it("starts on the card when the first question is teach-first with a card (AC-16)", () => {
    const s = startSession({
      DailyChallengeId: "b1",
      isBaseline: false,
      questions: [question("q1", { teachFirst: true, cardId: "card-1" })],
    });
    assert.equal(s.phase, "card");
  });

  it("dismissing the card shows the question", () => {
    const s = run(
      startSession({
        DailyChallengeId: "b1",
        isBaseline: false,
        questions: [question("q1", { teachFirst: true, cardId: "card-1" })],
      }),
      { type: "dismiss_card" },
    );
    assert.equal(s.phase, "question");
  });

  it("does not show a card for a test-first question", () => {
    const s = startSession({
      DailyChallengeId: "b1",
      isBaseline: false,
      questions: [question("q1", { teachFirst: false, cardId: "card-1" })],
    });
    assert.equal(s.phase, "question");
  });

  it("does not show a card when none is attached", () => {
    const s = startSession({
      DailyChallengeId: "b1",
      isBaseline: false,
      questions: [question("q1", { teachFirst: true, cardId: null })],
    });
    assert.equal(s.phase, "question");
  });
});

describe("session: resume and errors (AC-52, AC-58)", () => {
  it("resumes at the first unanswered question", () => {
    const s = startSession({
      DailyChallengeId: "b1",
      isBaseline: false,
      questions: [question("q1"), question("q2"), question("q3")],
      alreadyAnswered: { q1: { correct: true, confidence: "certain" } },
    });
    assert.equal(s.index, 1);
    assert.equal(currentQuestion(s)?.id, "q2");
    assert.equal(answeredCount(s), 1);
  });

  it("resumes straight to complete when everything was answered", () => {
    const s = startSession({
      DailyChallengeId: "b1",
      isBaseline: false,
      questions: [question("q1")],
      alreadyAnswered: { q1: { correct: true, confidence: "certain" } },
    });
    assert.equal(s.phase, "complete");
  });

  it("a failed grade shows an error and allows a retry without losing the answer", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 2 },
      { type: "set_confidence", confidence: "not_sure" },
      { type: "grade_failed", message: "Network" },
    );
    assert.equal(s.phase, "error");
    assert.equal(s.error, "Network");
    assert.equal(s.selectedIndex, 2, "the choice survives the failure");
    assert.equal(s.confidence, "not_sure");

    const retried = reducer(s, { type: "retry" });
    assert.equal(retried.phase, "confidence");
    assert.equal(retried.error, null);
  });

  it("a success after an error clears the error", () => {
    const s = run(
      fresh(),
      { type: "select_option", index: 0 },
      { type: "set_confidence", confidence: "certain" },
      { type: "grade_failed", message: "Network" },
      { type: "retry" },
      { type: "set_confidence", confidence: "certain" },
      ok(true),
    );
    assert.equal(s.phase, "feedback");
    assert.equal(s.error, null);
    assert.equal(answeredCount(s), 1);
  });
});

describe("session: ordering by tapping a rank (1-4)", () => {
  const orderingQ = question("o1", {
    questionType: "ordering",
    body: { items: ["First", "Second", "Third", "Fourth"] },
  });

  it("tapping assigns ranks in tap order and tapping again removes", () => {
    let s = fresh({ questions: [orderingQ] });
    s = run(s, { type: "toggle_rank", itemIndex: 2 });
    s = run(s, { type: "toggle_rank", itemIndex: 0 });
    assert.deepEqual(s.order, [2, 0], "tap order is the ranking");
    s = run(s, { type: "toggle_rank", itemIndex: 2 });
    assert.deepEqual(s.order, [0], "tapping a ranked choice removes it");
    s = run(s, { type: "toggle_rank", itemIndex: 2 });
    assert.deepEqual(s.order, [0, 2], "and it can be ranked again");
  });
});
