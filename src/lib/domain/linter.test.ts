/**
 * Linter tests, 03-design-document.md 3.5 and the audit findings it encodes.
 * The competitor's worst content defects were all mechanically detectable,
 * which is why these rules exist.
 */

import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import { lintProgramme, type LintProgramme, type LintQuestion } from "./linter.ts";

function question(over: Partial<LintQuestion> = {}): LintQuestion {
  return {
    id: "q1",
    topicId: "t1",
    stem: "A merchandiser arrives at a store and the shelf is empty. What should they do first?",
    options: [
      "Ask the store manager what happened to the stock",
      "Restock the shelf from the van immediately",
      "Report the store and leave",
    ],
    correctIndex: 0,
    explanation: "Confirming the cause first stops the same problem recurring.",
    teachFirst: false,
    difficulty: 2,
    ...over,
  };
}

function programme(over: Partial<LintProgramme> = {}): LintProgramme {
  const topics = [1, 2, 3, 4].map((i) => ({ id: `t${i}`, name: `Topic ${i}` }));
  const questions: LintQuestion[] = [];
  for (const t of topics) {
    for (let i = 0; i < 5; i += 1) {
      questions.push(
        question({
          id: `${t.id}-q${i}`,
          topicId: t.id,
          stem: `In ${t.name}, a rep faces situation ${i} on the route. What is the best first step?`,
          correctIndex: 0,
          options: [
            `Check the cause before acting ${t.id}${i}`,
            `Escalate immediately ${t.id}${i}`,
            `Wait for the next visit ${t.id}${i}`,
          ],
        }),
      );
    }
  }
  return {
    id: "p1",
    DailyChallengeSize: 8,
    lengthDays: 10,
    topics,
    questions,
    missions: [
      {
        id: "m1",
        topicId: "t1",
        title: "Audit one shelf",
        brief: "Spend 30 minutes auditing a shelf.",
        doneCriteria: "The audit takes 30 minutes and is written up.",
        evidenceType: "photo_required",
        windowHours: 72,
      },
    ],
    ...over,
  };
}

describe("linter: a clean programme passes (3.5)", () => {
  it("produces no errors", () => {
    const r = lintProgramme(programme());
    assert.equal(r.ok, true, JSON.stringify(r.errors, null, 2));
    assert.deepEqual(r.errors, []);
  });
});

describe("linter: blocking errors (3.5)", () => {
  it("catches a duplicate stem", () => {
    const p = programme();
    const q = p.questions[1];
    assert.ok(q);
    q.stem = p.questions[0]!.stem;
    const r = lintProgramme(p);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.code === "question.duplicate_stem"));
  });

  it("catches a missing explanation", () => {
    const p = programme();
    p.questions[0]!.explanation = "  ";
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "question.missing_explanation"));
  });

  it("catches fewer than three options", () => {
    const p = programme();
    p.questions[0]!.options = ["Only one", "Only two"];
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "question.too_few_options"));
  });

  it("catches duplicate options", () => {
    const p = programme();
    p.questions[0]!.options = ["Same", "Same", "Different"];
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "question.duplicate_options"));
  });

  it("catches a question tagged to a topic not in the programme", () => {
    const p = programme();
    p.questions[0]!.topicId = "ghost";
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "question.orphan_topic"));
  });

  it("catches a bank smaller than the DailyChallenge size", () => {
    const p = programme({ questions: [question()] });
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "programme.bank_too_small"));
  });

  it("catches too few topics at DailyChallenge size eight", () => {
    const p = programme();
    p.topics = p.topics.slice(0, 3);
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "programme.too_few_topics"));
  });

  it("catches missions above the length cap", () => {
    const p = programme();
    p.missions = Array.from({ length: 9 }, (_, i) => ({
      ...p.missions[0]!,
      id: `m${i}`,
    }));
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "programme.too_many_missions"));
  });

  it("catches a mission with no evidence type", () => {
    const p = programme();
    p.missions[0]!.evidenceType = null;
    const r = lintProgramme(p);
    assert.ok(r.errors.some((e) => e.code === "mission.no_evidence_type"));
  });
});

describe("linter: the competitor's defects, caught as warnings (3.5)", () => {
  it("catches an answer that is obviously longer than its distractors", () => {
    const p = programme();
    p.questions[0]!.options = [
      "Confirm the cause with the store manager before restocking anything at all today",
      "Restock",
      "Leave",
    ];
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "question.answer_giveaway"));
  });

  it("catches 'all of the above'", () => {
    const p = programme();
    p.questions[0]!.options = ["All of the above", "Something", "Other"];
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "question.all_of_the_above"));
  });

  it("catches negative phrasing", () => {
    const p = programme();
    p.questions[0]!.stem = "Which of these actions is NOT acceptable on a store visit?";
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "question.negative_phrasing"));
  });

  it("catches a verbatim answer that repeats its stem", () => {
    const p = programme();
    p.questions[0]!.stem =
      "How should a merchandiser restock an empty shelf during a store visit today?";
    p.questions[0]!.options = [
      "A merchandiser should restock an empty shelf during a store visit today",
      "Ask the manager",
      "Leave the store",
    ];
    const r = lintProgramme(p);
    assert.ok(
      r.warnings.some(
        (w) => w.code === "question.verbatim_answer" || w.code === "question.definition_stem",
      ),
    );
  });

  it("catches a definition stem whose answer echoes it (AC-103)", () => {
    const p = programme();
    p.questions[0]!.stem = "What is the definition of perfect execution on the route?";
    p.questions[0]!.options = [
      "The definition of perfect execution on the route",
      "A plan",
      "A report",
    ];
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "question.definition_stem"));
  });

  it("catches an unguessable test-first question", () => {
    const p = programme();
    p.questions[0]!.teachFirst = false;
    p.questions[0]!.stem = "What should happen next?";
    p.questions[0]!.options = ["Alpha procedure", "Beta protocol", "Gamma method"];
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "question.unguessable"));
  });

  it("catches a mission that contradicts itself on time (AC-93)", () => {
    const p = programme();
    p.missions[0]!.brief = "Spend 1 hour on this audit.";
    p.missions[0]!.doneCriteria = "The audit takes 30 minutes and is written up.";
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "mission.duration_conflict"));
  });

  it("catches leftover copy from a duplicated programme (AC-92)", () => {
    const p = programme({ sourceTerms: ["C.A.R.E. Model", "daily visits"] });
    p.questions[0]!.explanation =
      "Use the C.A.R.E. Model here, and coordinate daily visits with the rep.";
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "copy.leftover_term"));
  });

  it("catches an idiom that will not survive translation (8.6.4)", () => {
    const p = programme();
    p.questions[0]!.explanation =
      "At the end of the day, the shelf matters more than the report.";
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "copy.idiom"));
  });

  it("catches a very long sentence", () => {
    const p = programme();
    p.questions[0]!.explanation =
      "When a merchandiser arrives at a store and finds that the shelf is empty and the manager is unavailable and the stock is locked in the back room, the correct first action is to confirm the cause with whoever is on duty before doing anything else at all on that visit.";
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "copy.long_sentence"));
  });

  it("warns when a topic has fewer than five questions", () => {
    const p = programme();
    p.questions = p.questions.filter((q) => !(q.topicId === "t4" && q.id.endsWith("q4")));
    const r = lintProgramme(p);
    assert.ok(r.warnings.some((w) => w.code === "topic.thin_coverage"));
  });
});

describe("linter: shape", () => {
  it("separates errors from warnings and states ok accordingly", () => {
    const p = programme();
    p.questions[0]!.explanation = "";
    p.questions[1]!.options = ["All of the above", "B", "C"];
    const r = lintProgramme(p);
    assert.equal(r.ok, false);
    assert.ok(r.errors.every((e) => e.severity === "error"));
    assert.ok(r.warnings.every((w) => w.severity === "warning"));
  });
});
