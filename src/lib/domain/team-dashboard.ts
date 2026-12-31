/**
 * Manager team-progress dashboard: pure aggregation, no database.
 *
 * The manager webpage loads raw rows through lib/services/team-dashboard.ts and
 * hands them to the two builders below. Keeping the maths here makes every
 * number testable without a browser or a database.
 *
 * Learning progress only: points, level and streak never appear in a manager
 * report (5.1.2). A "mastered" question is one at the top rung (rung >= 3, the
 * same threshold the learner app uses); practice and baseline attempts are
 * excluded from accuracy so a pre-course check never counts as learning.
 */

import { courseUseCaseHue } from "../content/course-badge.ts";

export interface TeamLearnerRaw {
  id: string;
  fullName: string;
  displayName: string | null;
}

export interface TeamProgrammeRaw {
  id: string;
  name: string;
  /** Course mode from its cohort, for the use-case colour. */
  mode?: "forward" | "rewind";
}

export interface TeamQuestionRaw {
  id: string;
  programmeId: string;
  /** Subtopic id when the question has one, else its topic id. */
  areaId: string;
  /** Subtopic name when the question has one, else its topic name. */
  areaName: string;
  isAssessment: boolean;
  stem: string;
}

export interface TeamEnrolmentRaw {
  learnerId: string;
  programmeId: string;
}

export interface TeamAttemptRaw {
  learnerId: string;
  questionId: string;
  correct: boolean;
  confidence: string | null;
  isBaseline: boolean;
  isPractice: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

export interface TeamStateRaw {
  learnerId: string;
  questionId: string;
  rung: number;
}

export interface TeamAssessmentRaw {
  learnerId: string;
  programmeId: string;
  phase: "pre" | "post";
  score: number;
  /** ISO timestamp, or null when the row predates the column. */
  completedAt: string | null;
}

export interface TeamChallengeRaw {
  learnerId: string;
  programmeId: string;
  status: string;
  isBaseline: boolean;
  /** Local date, YYYY-MM-DD. */
  localDate: string;
}

export interface TeamActivityRaw {
  id: string;
  programmeId: string;
  kind: "try" | "show";
}

export interface TeamSubmissionRaw {
  learnerId: string;
  activityId: string;
}

export interface TeamDashboardInput {
  learners: TeamLearnerRaw[];
  programmes: TeamProgrammeRaw[];
  questions: TeamQuestionRaw[];
  enrolments: TeamEnrolmentRaw[];
  attempts: TeamAttemptRaw[];
  states: TeamStateRaw[];
  assessments: TeamAssessmentRaw[];
  challenges: TeamChallengeRaw[];
  activities: TeamActivityRaw[];
  trySubmissions: TeamSubmissionRaw[];
  showSubmissions: TeamSubmissionRaw[];
}

export interface DifficultyArea {
  areaId: string;
  areaName: string;
  attempts: number;
  correct: number;
  accuracyPercent: number;
  certainWrong: number;
}

export interface ProgrammeAssessment {
  /** Mean score across the latest attempt per learner. */
  average: number;
  /** How many learners have a score for this phase. */
  count: number;
  /** Maximum score (number of assessment questions), when known. */
  total: number | null;
}

export interface ProgrammeSummary {
  programmeId: string;
  programmeName: string;
  /** Use-case hue for programme accents (Forward red 6, Rewind teal 183, etc.). */
  hue: number;
  learners: number;
  activeLearners: number;
  /** Average per-learner mastery (0-100), or null when there is no content. */
  masteryPercent: number | null;
  attempts: number;
  accuracyPercent: number | null;
  pre: ProgrammeAssessment | null;
  post: ProgrammeAssessment | null;
  /** Post average minus pre average, in score points, when both exist. */
  gain: number | null;
  assessmentTotal: number | null;
  difficulties: DifficultyArea[];
}

export interface LearnerProgrammeRow {
  programmeId: string;
  programmeName: string;
  masteryPercent: number | null;
  attempts: number;
  accuracyPercent: number | null;
  preScore: number | null;
  postScore: number | null;
  assessmentTotal: number | null;
}

export interface LearnerRow {
  learnerId: string;
  fullName: string;
  displayName: string | null;
  programmes: LearnerProgrammeRow[];
  masteryPercent: number | null;
  lastActiveOn: string | null;
}

export interface TeamDashboard {
  totals: {
    learners: number;
    programmes: number;
    activeLearners: number;
    masteryPercent: number | null;
    assessmentGain: number | null;
  };
  programmes: ProgrammeSummary[];
  learners: LearnerRow[];
}

export interface LearnerTopicRow {
  areaId: string;
  areaName: string;
  totalQuestions: number;
  mastered: number;
  attempts: number;
  correct: number;
  accuracyPercent: number | null;
}

export interface LearnerQuestionRow {
  questionId: string;
  stem: string;
  attempts: number;
  correct: number;
  accuracyPercent: number;
  certainWrong: number;
}

export interface LearnerProgrammeDetail {
  programmeId: string;
  programmeName: string;
  /** Use-case hue for programme accents. */
  hue: number;
  masteryPercent: number | null;
  masteredQuestions: number;
  totalQuestions: number;
  attempts: number;
  correct: number;
  accuracyPercent: number | null;
  dailyChallengesCompleted: number;
  lastActiveOn: string | null;
  pre: { score: number; total: number | null } | null;
  post: { score: number; total: number | null } | null;
  tryDone: number;
  tryTotal: number;
  showDone: number;
  showTotal: number;
  topics: LearnerTopicRow[];
  difficultQuestions: LearnerQuestionRow[];
}

export interface LearnerDrilldown {
  learner: { id: string; fullName: string; displayName: string | null };
  programmes: LearnerProgrammeDetail[];
}

function percent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function dateKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return iso.slice(0, 10);
}

function maxDate(...dates: Array<string | null>): string | null {
  let best: string | null = null;
  for (const d of dates) {
    if (d && (best === null || d > best)) best = d;
  }
  return best;
}

interface Prepared {
  learnerById: Map<string, TeamLearnerRaw>;
  programmeById: Map<string, TeamProgrammeRaw>;
  questionById: Map<string, TeamQuestionRaw>;
  learningByProgramme: Map<string, TeamQuestionRaw[]>;
  assessmentTotalByProgramme: Map<string, number>;
  masteredByLearner: Map<string, Set<string>>;
  /** Learning attempts: not practice, not baseline, question is not an assessment. */
  learningAttempts: TeamAttemptRaw[];
  enrolmentLearnersByProgramme: Map<string, string[]>;
  programmeIdsByLearner: Map<string, string[]>;
  latestAssessment: Map<string, TeamAssessmentRaw>;
  challengesByProgramme: Map<string, TeamChallengeRaw[]>;
  activitiesByProgramme: Map<string, TeamActivityRaw[]>;
  tryDoneByLearner: Map<string, Set<string>>;
  showDoneByLearner: Map<string, Set<string>>;
}

function prepare(input: TeamDashboardInput): Prepared {
  const learnerById = new Map(input.learners.map((l) => [l.id, l]));
  const programmeById = new Map(input.programmes.map((p) => [p.id, p]));
  const questionById = new Map(input.questions.map((q) => [q.id, q]));

  const learningByProgramme = new Map<string, TeamQuestionRaw[]>();
  const assessmentTotalByProgramme = new Map<string, number>();
  for (const q of input.questions) {
    if (q.isAssessment) {
      assessmentTotalByProgramme.set(
        q.programmeId,
        (assessmentTotalByProgramme.get(q.programmeId) ?? 0) + 1,
      );
    } else {
      const list = learningByProgramme.get(q.programmeId);
      if (list) list.push(q);
      else learningByProgramme.set(q.programmeId, [q]);
    }
  }

  const masteredByLearner = new Map<string, Set<string>>();
  for (const s of input.states) {
    if (s.rung < 3) continue;
    const set = masteredByLearner.get(s.learnerId);
    if (set) set.add(s.questionId);
    else masteredByLearner.set(s.learnerId, new Set([s.questionId]));
  }

  const learningAttempts = input.attempts.filter((a) => {
    if (a.isPractice || a.isBaseline) return false;
    const q = questionById.get(a.questionId);
    return Boolean(q && !q.isAssessment);
  });

  const enrolmentLearnersByProgramme = new Map<string, string[]>();
  const programmeIdsByLearner = new Map<string, string[]>();
  for (const e of input.enrolments) {
    const list = enrolmentLearnersByProgramme.get(e.programmeId);
    if (list) {
      if (!list.includes(e.learnerId)) list.push(e.learnerId);
    } else {
      enrolmentLearnersByProgramme.set(e.programmeId, [e.learnerId]);
    }
    const plist = programmeIdsByLearner.get(e.learnerId);
    if (plist) {
      if (!plist.includes(e.programmeId)) plist.push(e.programmeId);
    } else {
      programmeIdsByLearner.set(e.learnerId, [e.programmeId]);
    }
  }

  // Latest assessment attempt per learner, programme and phase.
  const latestAssessment = new Map<string, TeamAssessmentRaw>();
  for (const a of input.assessments) {
    const key = `${a.learnerId}:${a.programmeId}:${a.phase}`;
    const current = latestAssessment.get(key);
    if (!current || (a.completedAt ?? "") > (current.completedAt ?? "")) {
      latestAssessment.set(key, a);
    }
  }

  const challengesByProgramme = new Map<string, TeamChallengeRaw[]>();
  for (const c of input.challenges) {
    const list = challengesByProgramme.get(c.programmeId);
    if (list) list.push(c);
    else challengesByProgramme.set(c.programmeId, [c]);
  }

  const activitiesByProgramme = new Map<string, TeamActivityRaw[]>();
  for (const a of input.activities) {
    const list = activitiesByProgramme.get(a.programmeId);
    if (list) list.push(a);
    else activitiesByProgramme.set(a.programmeId, [a]);
  }

  const toDoneMap = (rows: TeamSubmissionRaw[]): Map<string, Set<string>> => {
    const map = new Map<string, Set<string>>();
    for (const r of rows) {
      const set = map.get(r.learnerId);
      if (set) set.add(r.activityId);
      else map.set(r.learnerId, new Set([r.activityId]));
    }
    return map;
  };

  return {
    learnerById,
    programmeById,
    questionById,
    learningByProgramme,
    assessmentTotalByProgramme,
    masteredByLearner,
    learningAttempts,
    enrolmentLearnersByProgramme,
    programmeIdsByLearner,
    latestAssessment,
    challengesByProgramme,
    activitiesByProgramme,
    tryDoneByLearner: toDoneMap(input.trySubmissions),
    showDoneByLearner: toDoneMap(input.showSubmissions),
  };
}

/**
 * Programme-wide progress, areas of difficulty, pre/post scores and the learner
 * list. Passing `programmeId` narrows every figure to that one programme.
 */
export function buildTeamDashboard(
  input: TeamDashboardInput,
  options: { programmeId?: string | null } = {},
): TeamDashboard {
  const p = prepare(input);
  const filter = options.programmeId ?? null;

  // Programmes with at least one enrolment, in the input order.
  const allProgrammeIds = input.programmes
    .map((prog) => prog.id)
    .filter((id) => (p.enrolmentLearnersByProgramme.get(id)?.length ?? 0) > 0);
  const programmeIds = filter
    ? allProgrammeIds.filter((id) => id === filter)
    : allProgrammeIds;

  const activeLearnerSet = new Set<string>();
  const programmeSummaries: ProgrammeSummary[] = [];

  for (const programmeId of programmeIds) {
    const programme = p.programmeById.get(programmeId);
    if (!programme) continue;
    const learnerIds = p.enrolmentLearnersByProgramme.get(programmeId) ?? [];
    const qs = p.learningByProgramme.get(programmeId) ?? [];
    const qCount = qs.length;

    // Mastery: average of each learner's mastered share of this programme's questions.
    let masterySum = 0;
    let masteryLearners = 0;
    if (qCount > 0) {
      for (const learnerId of learnerIds) {
        const masteredSet = p.masteredByLearner.get(learnerId);
        const mastered = qs.filter((q) => masteredSet?.has(q.id)).length;
        masterySum += mastered / qCount;
        masteryLearners += 1;
      }
    }
    const masteryPercent =
      masteryLearners > 0 ? Math.round((masterySum / masteryLearners) * 100) : null;

    const pAttempts = p.learningAttempts.filter(
      (a) => p.questionById.get(a.questionId)?.programmeId === programmeId,
    );
    const correct = pAttempts.filter((a) => a.correct).length;

    const activeForProgramme = new Set<string>();
    for (const a of pAttempts) activeForProgramme.add(a.learnerId);
    for (const c of p.challengesByProgramme.get(programmeId) ?? []) {
      if (c.status === "completed" && !c.isBaseline) activeForProgramme.add(c.learnerId);
    }
    for (const id of activeForProgramme) activeLearnerSet.add(id);

    const assessmentTotal = p.assessmentTotalByProgramme.get(programmeId) ?? null;
    const phaseScores = (phase: "pre" | "post"): ProgrammeAssessment | null => {
      const scores: number[] = [];
      for (const learnerId of learnerIds) {
        const row = p.latestAssessment.get(`${learnerId}:${programmeId}:${phase}`);
        if (row) scores.push(row.score);
      }
      if (scores.length === 0) return null;
      return {
        average: round1(scores.reduce((sum, n) => sum + n, 0) / scores.length),
        count: scores.length,
        total: assessmentTotal,
      };
    };
    const pre = phaseScores("pre");
    const post = phaseScores("post");
    const gain = pre && post ? round1(post.average - pre.average) : null;

    // Areas of difficulty: accuracy per area (subtopic where present, else topic).
    const areaMap = new Map<
      string,
      { areaName: string; attempts: number; correct: number; certainWrong: number }
    >();
    for (const a of pAttempts) {
      const q = p.questionById.get(a.questionId);
      if (!q) continue;
      const current =
        areaMap.get(q.areaId) ??
        { areaName: q.areaName, attempts: 0, correct: 0, certainWrong: 0 };
      current.attempts += 1;
      if (a.correct) current.correct += 1;
      if (a.confidence === "certain" && !a.correct) current.certainWrong += 1;
      areaMap.set(q.areaId, current);
    }
    const difficulties: DifficultyArea[] = [...areaMap.entries()]
      .map(([areaId, v]) => ({
        areaId,
        areaName: v.areaName,
        attempts: v.attempts,
        correct: v.correct,
        accuracyPercent: Math.round((v.correct / v.attempts) * 100),
        certainWrong: v.certainWrong,
      }))
      .sort(
        (a, b) =>
          a.accuracyPercent - b.accuracyPercent ||
          b.attempts - a.attempts ||
          a.areaName.localeCompare(b.areaName),
      )
      .slice(0, 3);

    programmeSummaries.push({
      programmeId,
      programmeName: programme.name,
      hue: courseUseCaseHue({ programmeName: programme.name, mode: programme.mode }),
      learners: learnerIds.length,
      activeLearners: activeForProgramme.size,
      masteryPercent,
      attempts: pAttempts.length,
      accuracyPercent: percent(correct, pAttempts.length),
      pre,
      post,
      gain,
      assessmentTotal,
      difficulties,
    });
  }

  const learnerIds = new Set<string>();
  for (const id of programmeIds) {
    for (const learnerId of p.enrolmentLearnersByProgramme.get(id) ?? []) {
      learnerIds.add(learnerId);
    }
  }

  const learners: LearnerRow[] = [];
  for (const learnerId of learnerIds) {
    const learner = p.learnerById.get(learnerId);
    if (!learner) continue;
    const enrolledProgrammeIds = (p.programmeIdsByLearner.get(learnerId) ?? []).filter(
      (id) => programmeIds.includes(id),
    );

    const rows: LearnerProgrammeRow[] = [];
    for (const programmeId of enrolledProgrammeIds) {
      const programme = p.programmeById.get(programmeId);
      if (!programme) continue;
      const qs = p.learningByProgramme.get(programmeId) ?? [];
      const masteredSet = p.masteredByLearner.get(learnerId);
      const mastered = qs.filter((q) => masteredSet?.has(q.id)).length;
      const pAttempts = p.learningAttempts.filter(
        (a) =>
          a.learnerId === learnerId &&
          p.questionById.get(a.questionId)?.programmeId === programmeId,
      );
      const correct = pAttempts.filter((a) => a.correct).length;
      const preRow = p.latestAssessment.get(`${learnerId}:${programmeId}:pre`);
      const postRow = p.latestAssessment.get(`${learnerId}:${programmeId}:post`);
      rows.push({
        programmeId,
        programmeName: programme.name,
        masteryPercent: percent(mastered, qs.length),
        attempts: pAttempts.length,
        accuracyPercent: percent(correct, pAttempts.length),
        preScore: preRow ? preRow.score : null,
        postScore: postRow ? postRow.score : null,
        assessmentTotal: p.assessmentTotalByProgramme.get(programmeId) ?? null,
      });
    }

    const masteryValues = rows
      .map((r) => r.masteryPercent)
      .filter((v): v is number => v !== null);
    const masteryPercent =
      masteryValues.length > 0
        ? Math.round(masteryValues.reduce((sum, n) => sum + n, 0) / masteryValues.length)
        : null;

    const lastActiveOn = maxDate(
      ...input.attempts
        .filter((a) => a.learnerId === learnerId)
        .map((a) => dateKey(a.createdAt)),
      ...input.challenges
        .filter((c) => c.learnerId === learnerId)
        .map((c) => c.localDate),
      ...input.assessments
        .filter((a) => a.learnerId === learnerId)
        .map((a) => dateKey(a.completedAt)),
    );

    learners.push({
      learnerId,
      fullName: learner.fullName,
      displayName: learner.displayName,
      programmes: rows,
      masteryPercent,
      lastActiveOn,
    });
  }
  learners.sort((a, b) =>
    (a.displayName ?? a.fullName).localeCompare(b.displayName ?? b.fullName),
  );

  const programmeMastery = programmeSummaries
    .map((s) => s.masteryPercent)
    .filter((v): v is number => v !== null);
  const programmeGains = programmeSummaries
    .map((s) => s.gain)
    .filter((v): v is number => v !== null);

  return {
    totals: {
      learners: learners.length,
      programmes: programmeSummaries.length,
      activeLearners: activeLearnerSet.size,
      masteryPercent:
        programmeMastery.length > 0
          ? Math.round(
              programmeMastery.reduce((sum, n) => sum + n, 0) / programmeMastery.length,
            )
          : null,
      assessmentGain:
        programmeGains.length > 0
          ? round1(programmeGains.reduce((sum, n) => sum + n, 0) / programmeGains.length)
          : null,
    },
    programmes: programmeSummaries,
    learners,
  };
}

/** One learner's programme-by-programme detail, for the drill-down page. */
export function buildLearnerDrilldown(
  input: TeamDashboardInput,
  learnerId: string,
): LearnerDrilldown | null {
  const p = prepare(input);
  const learner = p.learnerById.get(learnerId);
  if (!learner) return null;

  const programmeIds = (p.programmeIdsByLearner.get(learnerId) ?? []).filter((id) =>
    p.programmeById.has(id),
  );

  const programmes: LearnerProgrammeDetail[] = [];
  for (const programmeId of programmeIds) {
    const programme = p.programmeById.get(programmeId);
    if (!programme) continue;
    const qs = p.learningByProgramme.get(programmeId) ?? [];
    const masteredSet = p.masteredByLearner.get(learnerId);
    const masteredQuestions = qs.filter((q) => masteredSet?.has(q.id)).length;
    const totalQuestions = qs.length;

    const pAttempts = p.learningAttempts.filter(
      (a) =>
        a.learnerId === learnerId &&
        p.questionById.get(a.questionId)?.programmeId === programmeId,
    );
    const correct = pAttempts.filter((a) => a.correct).length;

    const dailyChallengesCompleted = (p.challengesByProgramme.get(programmeId) ?? []).filter(
      (c) => c.learnerId === learnerId && c.status === "completed" && !c.isBaseline,
    ).length;

    const activities = p.activitiesByProgramme.get(programmeId) ?? [];
    const tryIds = activities.filter((a) => a.kind === "try").map((a) => a.id);
    const showIds = activities.filter((a) => a.kind === "show").map((a) => a.id);
    const trySet = p.tryDoneByLearner.get(learnerId);
    const showSet = p.showDoneByLearner.get(learnerId);
    const tryDone = tryIds.filter((id) => trySet?.has(id)).length;
    const showDone = showIds.filter((id) => showSet?.has(id)).length;

    const assessmentTotal = p.assessmentTotalByProgramme.get(programmeId) ?? null;
    const preRow = p.latestAssessment.get(`${learnerId}:${programmeId}:pre`);
    const postRow = p.latestAssessment.get(`${learnerId}:${programmeId}:post`);

    const questionIdsInProgramme = new Set(qs.map((q) => q.id));
    const lastActiveOn = maxDate(
      ...input.attempts
        .filter((a) => a.learnerId === learnerId && questionIdsInProgramme.has(a.questionId))
        .map((a) => dateKey(a.createdAt)),
      ...input.challenges
        .filter((c) => c.learnerId === learnerId && c.programmeId === programmeId)
        .map((c) => c.localDate),
      ...input.assessments
        .filter((a) => a.learnerId === learnerId && a.programmeId === programmeId)
        .map((a) => dateKey(a.completedAt)),
    );

    // Topics: weakest accuracy first; a topic with no answers sorts last.
    const topicMap = new Map<
      string,
      {
        areaId: string;
        areaName: string;
        totalQuestions: number;
        mastered: number;
        attempts: number;
        correct: number;
      }
    >();
    for (const q of qs) {
      const current = topicMap.get(q.areaId) ?? {
        areaId: q.areaId,
        areaName: q.areaName,
        totalQuestions: 0,
        mastered: 0,
        attempts: 0,
        correct: 0,
      };
      current.totalQuestions += 1;
      if (masteredSet?.has(q.id)) current.mastered += 1;
      topicMap.set(q.areaId, current);
    }
    for (const a of pAttempts) {
      const q = p.questionById.get(a.questionId);
      if (!q) continue;
      const current = topicMap.get(q.areaId);
      if (!current) continue;
      current.attempts += 1;
      if (a.correct) current.correct += 1;
    }
    const topics: LearnerTopicRow[] = [...topicMap.values()]
      .map((t) => ({
        areaId: t.areaId,
        areaName: t.areaName,
        totalQuestions: t.totalQuestions,
        mastered: t.mastered,
        attempts: t.attempts,
        correct: t.correct,
        accuracyPercent: percent(t.correct, t.attempts),
      }))
      .sort(
        (a, b) =>
          (a.accuracyPercent ?? 101) - (b.accuracyPercent ?? 101) ||
          a.areaName.localeCompare(b.areaName),
      );

    const questionMap = new Map<
      string,
      { questionId: string; stem: string; attempts: number; correct: number; certainWrong: number }
    >();
    for (const a of pAttempts) {
      const q = p.questionById.get(a.questionId);
      if (!q) continue;
      const current = questionMap.get(q.id) ?? {
        questionId: q.id,
        stem: q.stem,
        attempts: 0,
        correct: 0,
        certainWrong: 0,
      };
      current.attempts += 1;
      if (a.correct) current.correct += 1;
      if (a.confidence === "certain" && !a.correct) current.certainWrong += 1;
      questionMap.set(q.id, current);
    }
    const difficultQuestions: LearnerQuestionRow[] = [...questionMap.values()]
      .map((q) => ({
        ...q,
        accuracyPercent: Math.round((q.correct / q.attempts) * 100),
      }))
      .sort(
        (a, b) =>
          a.accuracyPercent - b.accuracyPercent ||
          b.attempts - a.attempts ||
          a.stem.localeCompare(b.stem),
      )
      .slice(0, 5);

    programmes.push({
      programmeId,
      programmeName: programme.name,
      hue: courseUseCaseHue({ programmeName: programme.name, mode: programme.mode }),
      masteryPercent: percent(masteredQuestions, totalQuestions),
      masteredQuestions,
      totalQuestions,
      attempts: pAttempts.length,
      correct,
      accuracyPercent: percent(correct, pAttempts.length),
      dailyChallengesCompleted,
      lastActiveOn,
      pre: preRow ? { score: preRow.score, total: assessmentTotal } : null,
      post: postRow ? { score: postRow.score, total: assessmentTotal } : null,
      tryDone,
      tryTotal: tryIds.length,
      showDone,
      showTotal: showIds.length,
      topics,
      difficultQuestions,
    });
  }

  return {
    learner: {
      id: learner.id,
      fullName: learner.fullName,
      displayName: learner.displayName,
    },
    programmes,
  };
}
