import { strict as assert } from "node:assert";
import { describe, it } from "node:test";

import {
  buildLearnerDrilldown,
  buildTeamDashboard,
  type TeamDashboardInput,
} from "./team-dashboard.ts";

const input: TeamDashboardInput = {
  learners: [
    { id: "l1", fullName: "Alice Adams", displayName: null },
    { id: "l2", fullName: "Bob Brown", displayName: "Bobby" },
    { id: "l3", fullName: "Cara Cole", displayName: null },
  ],
  programmes: [
    { id: "p1", name: "Course A" },
    { id: "p2", name: "Course B" },
  ],
  questions: [
    { id: "q1", programmeId: "p1", areaId: "a1", areaName: "Topic One", isAssessment: false, stem: "Q1" },
    { id: "q2", programmeId: "p1", areaId: "a1", areaName: "Topic One", isAssessment: false, stem: "Q2" },
    { id: "q3", programmeId: "p1", areaId: "a2", areaName: "Topic Two", isAssessment: false, stem: "Q3" },
    { id: "qa1", programmeId: "p1", areaId: "assess", areaName: "Assessment", isAssessment: true, stem: "A1" },
    { id: "qa2", programmeId: "p1", areaId: "assess", areaName: "Assessment", isAssessment: true, stem: "A2" },
    { id: "q4", programmeId: "p2", areaId: "b1", areaName: "Topic B", isAssessment: false, stem: "Q4" },
  ],
  enrolments: [
    { learnerId: "l1", programmeId: "p1" },
    { learnerId: "l2", programmeId: "p1" },
    { learnerId: "l1", programmeId: "p2" },
  ],
  attempts: [
    { learnerId: "l1", questionId: "q1", correct: true, confidence: "certain", isBaseline: false, isPractice: false, createdAt: "2026-12-20T09:00:00.000Z" },
    { learnerId: "l1", questionId: "q2", correct: false, confidence: "certain", isBaseline: false, isPractice: false, createdAt: "2026-12-21T09:00:00.000Z" },
    { learnerId: "l2", questionId: "q1", correct: true, confidence: "fairly_sure", isBaseline: false, isPractice: false, createdAt: "2026-12-22T09:00:00.000Z" },
    { learnerId: "l2", questionId: "q3", correct: false, confidence: "certain", isBaseline: false, isPractice: false, createdAt: "2026-12-22T09:05:00.000Z" },
    { learnerId: "l1", questionId: "q3", correct: false, confidence: "not_sure", isBaseline: true, isPractice: false, createdAt: "2026-12-19T09:00:00.000Z" },
    { learnerId: "l1", questionId: "q3", correct: false, confidence: "not_sure", isBaseline: false, isPractice: true, createdAt: "2026-12-19T10:00:00.000Z" },
    { learnerId: "l1", questionId: "q4", correct: true, confidence: "not_sure", isBaseline: false, isPractice: false, createdAt: "2026-12-23T09:00:00.000Z" },
  ],
  states: [
    { learnerId: "l1", questionId: "q1", rung: 3 },
    { learnerId: "l1", questionId: "q2", rung: 2 },
    { learnerId: "l2", questionId: "q1", rung: 3 },
    { learnerId: "l2", questionId: "q2", rung: 3 },
    { learnerId: "l2", questionId: "q3", rung: 1 },
    { learnerId: "l1", questionId: "q4", rung: 3 },
  ],
  assessments: [
    { learnerId: "l1", programmeId: "p1", phase: "pre", score: 1, completedAt: "2026-12-18T09:00:00.000Z" },
    { learnerId: "l1", programmeId: "p1", phase: "post", score: 2, completedAt: "2026-12-24T09:00:00.000Z" },
    { learnerId: "l2", programmeId: "p1", phase: "pre", score: 0, completedAt: "2026-12-18T10:00:00.000Z" },
    { learnerId: "l1", programmeId: "p2", phase: "pre", score: 1, completedAt: "2026-12-18T11:00:00.000Z" },
    { learnerId: "l1", programmeId: "p2", phase: "post", score: 1, completedAt: "2026-12-25T09:00:00.000Z" },
  ],
  challenges: [
    { learnerId: "l1", programmeId: "p1", status: "completed", isBaseline: false, localDate: "2026-12-20" },
    { learnerId: "l2", programmeId: "p1", status: "completed", isBaseline: true, localDate: "2026-12-19" },
  ],
  activities: [
    { id: "t1", programmeId: "p1", kind: "try" },
    { id: "s1", programmeId: "p1", kind: "show" },
    { id: "t2", programmeId: "p2", kind: "try" },
  ],
  trySubmissions: [{ learnerId: "l1", activityId: "t1" }],
  showSubmissions: [],
};

describe("team dashboard: programme progress", () => {
  it("summarises learners, mastery, accuracy and pre/post for a programme", () => {
    const dash = buildTeamDashboard(input);
    const p1 = dash.programmes.find((p) => p.programmeId === "p1");
    assert.ok(p1);
    assert.equal(p1.hue, 6);
    assert.equal(p1.learners, 2);
    assert.equal(p1.activeLearners, 2);
    assert.equal(p1.masteryPercent, 50);
    assert.equal(p1.attempts, 4);
    assert.equal(p1.accuracyPercent, 50);
    assert.equal(p1.assessmentTotal, 2);
    assert.deepEqual(p1.pre, { average: 0.5, count: 2, total: 2 });
    assert.deepEqual(p1.post, { average: 2, count: 1, total: 2 });
    assert.equal(p1.gain, 1.5);
  });

  it("excludes baseline and practice attempts from accuracy and activity", () => {
    const dash = buildTeamDashboard(input);
    const p1 = dash.programmes.find((p) => p.programmeId === "p1");
    assert.ok(p1);
    assert.equal(p1.attempts, 4);
    assert.equal(p1.accuracyPercent, 50);
  });

  it("orders areas of difficulty by lowest accuracy", () => {
    const dash = buildTeamDashboard(input);
    const p1 = dash.programmes.find((p) => p.programmeId === "p1");
    assert.ok(p1);
    assert.deepEqual(
      p1.difficulties.map((d) => d.areaName),
      ["Topic Two", "Topic One"],
    );
    const a1 = p1.difficulties[1];
    assert.ok(a1);
    assert.equal(a1.accuracyPercent, 67);
    assert.equal(a1.certainWrong, 1);
    const a2 = p1.difficulties[0];
    assert.ok(a2);
    assert.equal(a2.accuracyPercent, 0);
  });

  it("totals across programmes and leaves out learners with no enrolment", () => {
    const dash = buildTeamDashboard(input);
    assert.deepEqual(dash.totals, {
      learners: 2,
      programmes: 2,
      activeLearners: 2,
      masteryPercent: 75,
      assessmentGain: 0.8,
    });
    assert.equal(
      dash.learners.some((l) => l.learnerId === "l3"),
      false,
    );
  });

  it("narrows to one programme when a filter is passed", () => {
    const dash = buildTeamDashboard(input, { programmeId: "p2" });
    assert.equal(dash.programmes.length, 1);
    assert.equal(dash.programmes[0]?.programmeId, "p2");
    assert.equal(dash.totals.learners, 1);
    assert.equal(dash.learners.length, 1);
    assert.equal(dash.learners[0]?.learnerId, "l1");
    assert.deepEqual(
      dash.learners[0]?.programmes.map((p) => p.programmeId),
      ["p2"],
    );
  });

  it("lists the learners with their mastery, assessment and last activity", () => {
    const dash = buildTeamDashboard(input);
    const l1 = dash.learners.find((l) => l.learnerId === "l1");
    const l2 = dash.learners.find((l) => l.learnerId === "l2");
    assert.ok(l1 && l2);
    assert.equal(l1.masteryPercent, 67);
    assert.equal(l1.lastActiveOn, "2026-12-25");
    assert.equal(l2.masteryPercent, 67);
    assert.equal(l2.lastActiveOn, "2026-12-22");
    const l1p1 = l1.programmes.find((p) => p.programmeId === "p1");
    assert.ok(l1p1);
    assert.equal(l1p1.preScore, 1);
    assert.equal(l1p1.postScore, 2);
    assert.equal(l1p1.assessmentTotal, 2);
  });
});

describe("team dashboard: learner drill-down", () => {
  it("returns programme detail with pre/post, topics and difficult questions", () => {
    const drill = buildLearnerDrilldown(input, "l1");
    assert.ok(drill);
    assert.equal(drill.learner.fullName, "Alice Adams");
    assert.deepEqual(
      drill.programmes.map((p) => p.programmeId),
      ["p1", "p2"],
    );
    const p1 = drill.programmes[0];
    assert.ok(p1);
    assert.equal(p1.masteryPercent, 33);
    assert.equal(p1.masteredQuestions, 1);
    assert.equal(p1.totalQuestions, 3);
    assert.equal(p1.attempts, 2);
    assert.equal(p1.correct, 1);
    assert.equal(p1.accuracyPercent, 50);
    assert.equal(p1.dailyChallengesCompleted, 1);
    assert.equal(p1.lastActiveOn, "2026-12-24");
    assert.deepEqual(p1.pre, { score: 1, total: 2 });
    assert.deepEqual(p1.post, { score: 2, total: 2 });
    assert.equal(p1.tryDone, 1);
    assert.equal(p1.tryTotal, 1);
    assert.equal(p1.showDone, 0);
    assert.equal(p1.showTotal, 1);
  });

  it("sorts topics weakest first with unanswered topics last", () => {
    const drill = buildLearnerDrilldown(input, "l1");
    assert.ok(drill);
    const topics = drill.programmes[0]?.topics ?? [];
    assert.deepEqual(
      topics.map((t) => t.areaName),
      ["Topic One", "Topic Two"],
    );
    assert.equal(topics[0]?.accuracyPercent, 50);
    assert.equal(topics[0]?.mastered, 1);
    assert.equal(topics[1]?.accuracyPercent, null);
  });

  it("lists the questions to revisit worst first", () => {
    const drill = buildLearnerDrilldown(input, "l1");
    assert.ok(drill);
    const questions = drill.programmes[0]?.difficultQuestions ?? [];
    assert.deepEqual(
      questions.map((q) => q.stem),
      ["Q2", "Q1"],
    );
    assert.equal(questions[0]?.accuracyPercent, 0);
    assert.equal(questions[0]?.certainWrong, 1);
  });

  it("returns an empty programme list for a learner with no enrolment", () => {
    const drill = buildLearnerDrilldown(input, "l3");
    assert.ok(drill);
    assert.deepEqual(drill.programmes, []);
  });

  it("returns null for an unknown learner", () => {
    assert.equal(buildLearnerDrilldown(input, "nope"), null);
  });
});
