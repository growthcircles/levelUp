import "server-only";

import {
  buildLearnerDrilldown,
  buildTeamDashboard,
  type LearnerDrilldown,
  type TeamAssessmentRaw,
  type TeamAttemptRaw,
  type TeamChallengeRaw,
  type TeamDashboard,
  type TeamDashboardInput,
  type TeamProgrammeRaw,
  type TeamQuestionRaw,
} from "../domain/team-dashboard.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

export interface TeamDashboardData extends TeamDashboard {
  orgName: string | null;
  allProgrammes: TeamProgrammeRaw[];
}

interface RawRows {
  input: TeamDashboardInput;
  orgName: string | null;
  allProgrammes: TeamProgrammeRaw[];
}

function toRows<T>(data: unknown): T[] {
  return (data ?? []) as T[];
}

/**
 * Load every raw row the dashboard builders need.
 *
 * The demo scales to a few dozen rows per table, so the loader reads the
 * relevant tables in parallel and lets the pure builders do the grouping.
 * Errors are logged and treated as empty so one missing table cannot blank the
 * whole page.
 */
async function loadRawRows(db: Db): Promise<RawRows> {
  const results = await Promise.all([
    db.from("learners").select("id, full_name, display_name").is("released_at", null),
    db
      .from("programmes")
      .select("id, name")
      .eq("status", "published")
      .order("name", { ascending: true }),
    db
      .from("questions")
      .select("id, programme_id, topic_id, subtopic_id, is_assessment, stem")
      .eq("status", "published"),
    db.from("topics").select("id, name"),
    db.from("subtopics").select("id, name"),
    db
      .from("enrolments")
      .select("learner_id, programme_id")
      .in("status", ["active", "paused"]),
    db
      .from("attempts")
      .select(
        "learner_id, question_id, correct, confidence, is_baseline, is_practice, created_at",
      ),
    db.from("question_states").select("learner_id, question_id, rung"),
    db
      .from("assessment_attempts")
      .select("learner_id, programme_id, phase, score, completed_at"),
    db
      .from("DailyChallenges")
      .select("learner_id, programme_id, status, is_baseline, local_date"),
    db.from("activities").select("id, programme_id, kind").eq("status", "published"),
    db.from("try_submissions").select("learner_id, activity_id"),
    db.from("show_submissions").select("learner_id, activity_id"),
    db.from("organisations").select("name").order("name", { ascending: true }).limit(1),
    db.from("cohorts").select("programme_id, mode"),
  ]);

  const [
    learnersRes,
    programmesRes,
    questionsRes,
    topicsRes,
    subtopicsRes,
    enrolmentsRes,
    attemptsRes,
    statesRes,
    assessmentsRes,
    challengesRes,
    activitiesRes,
    tryRes,
    showRes,
    orgRes,
    cohortsRes,
  ] = results;

  for (const res of results) {
    if (res.error) console.error("team dashboard query failed", res.error.message);
  }

  const topicName = new Map(
    toRows<{ id: string; name: string }>(topicsRes.data).map((t) => [t.id, t.name]),
  );
  const subtopicName = new Map(
    toRows<{ id: string; name: string }>(subtopicsRes.data).map((s) => [s.id, s.name]),
  );

  // A programme's mode comes from its cohort: reinforcement cohorts are Rewind.
  const modeByProgramme = new Map<string, "forward" | "rewind">();
  for (const c of toRows<{ programme_id: string | null; mode: string }>(
    cohortsRes.data,
  )) {
    if (!c.programme_id) continue;
    if (c.mode === "reinforcement") modeByProgramme.set(c.programme_id, "rewind");
    else if (!modeByProgramme.has(c.programme_id)) {
      modeByProgramme.set(c.programme_id, "forward");
    }
  }

  const programmes: TeamProgrammeRaw[] = toRows<{ id: string; name: string }>(
    programmesRes.data,
  ).map((p) => ({
    id: p.id,
    name: p.name,
    mode: modeByProgramme.get(p.id) ?? "forward",
  }));
  const questions: TeamQuestionRaw[] = toRows<Record<string, unknown>>(
    questionsRes.data,
  ).map((q) => {
    const subtopicId = (q.subtopic_id as string | null) ?? null;
    const topicId = q.topic_id as string;
    const areaId = subtopicId ?? topicId;
    const areaName =
      (subtopicId ? subtopicName.get(subtopicId) : undefined) ??
      topicName.get(topicId) ??
      "General";
    return {
      id: q.id as string,
      programmeId: q.programme_id as string,
      areaId,
      areaName,
      isAssessment: Boolean(q.is_assessment),
      stem: q.stem as string,
    };
  });

  const learners = toRows<{
    id: string;
    full_name: string;
    display_name: string | null;
  }>(learnersRes.data).map((l) => ({
    id: l.id,
    fullName: l.full_name,
    displayName: l.display_name,
  }));

  const enrolments = toRows<{ learner_id: string; programme_id: string }>(
    enrolmentsRes.data,
  ).map((e) => ({ learnerId: e.learner_id, programmeId: e.programme_id }));

  const attempts: TeamAttemptRaw[] = toRows<{
    learner_id: string;
    question_id: string;
    correct: boolean;
    confidence: string | null;
    is_baseline: boolean;
    is_practice: boolean;
    created_at: string;
  }>(attemptsRes.data).map((a) => ({
    learnerId: a.learner_id,
    questionId: a.question_id,
    correct: Boolean(a.correct),
    confidence: a.confidence,
    isBaseline: Boolean(a.is_baseline),
    isPractice: Boolean(a.is_practice),
    createdAt: a.created_at,
  }));

  const states = toRows<{ learner_id: string; question_id: string; rung: number }>(
    statesRes.data,
  ).map((s) => ({
    learnerId: s.learner_id,
    questionId: s.question_id,
    rung: Number(s.rung ?? 0),
  }));

  const assessments: TeamAssessmentRaw[] = toRows<{
    learner_id: string;
    programme_id: string;
    phase: string;
    score: number;
    completed_at: string | null;
  }>(assessmentsRes.data)
    .filter((a) => a.phase === "pre" || a.phase === "post")
    .map((a) => ({
      learnerId: a.learner_id,
      programmeId: a.programme_id,
      phase: a.phase as "pre" | "post",
      score: Number(a.score ?? 0),
      completedAt: a.completed_at,
    }));

  const challenges: TeamChallengeRaw[] = toRows<{
    learner_id: string;
    programme_id: string;
    status: string;
    is_baseline: boolean;
    local_date: string;
  }>(challengesRes.data).map((c) => ({
    learnerId: c.learner_id,
    programmeId: c.programme_id,
    status: c.status,
    isBaseline: Boolean(c.is_baseline),
    localDate: c.local_date,
  }));

  const activities = toRows<{ id: string; programme_id: string; kind: string }>(
    activitiesRes.data,
  )
    .filter((a) => a.kind === "try" || a.kind === "show")
    .map((a) => ({
      id: a.id,
      programmeId: a.programme_id,
      kind: a.kind as "try" | "show",
    }));

  const trySubmissions = toRows<{ learner_id: string; activity_id: string }>(
    tryRes.data,
  ).map((s) => ({ learnerId: s.learner_id, activityId: s.activity_id }));
  const showSubmissions = toRows<{ learner_id: string; activity_id: string }>(
    showRes.data,
  ).map((s) => ({ learnerId: s.learner_id, activityId: s.activity_id }));

  return {
    input: {
      learners,
      programmes,
      questions,
      enrolments,
      attempts,
      states,
      assessments,
      challenges,
      activities,
      trySubmissions,
      showSubmissions,
    },
    orgName: toRows<{ name: string }>(orgRes.data)[0]?.name ?? null,
    allProgrammes: programmes,
  };
}

/** The manager dashboard data, optionally narrowed to one programme. */
export async function loadTeamDashboard(
  programmeId: string | null = null,
  db: Db = createServiceClient(),
): Promise<TeamDashboardData> {
  const raw = await loadRawRows(db);
  const dashboard = buildTeamDashboard(raw.input, { programmeId });
  const enrolled = new Set(raw.input.enrolments.map((e) => e.programmeId));
  return {
    ...dashboard,
    orgName: raw.orgName,
    allProgrammes: raw.allProgrammes.filter((p) => enrolled.has(p.id)),
  };
}

/** One learner's drill-down, or null when no such learner exists. */
export async function loadLearnerDrilldown(
  learnerId: string,
  db: Db = createServiceClient(),
): Promise<LearnerDrilldown | null> {
  const raw = await loadRawRows(db);
  return buildLearnerDrilldown(raw.input, learnerId);
}
