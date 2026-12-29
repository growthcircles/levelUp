import "server-only";

import type { SessionQuestion } from "../domain/lesson-session.ts";
import type { QuestionBody } from "../domain/question-types.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * One lesson (a topic) of a course, with the learner's journey through it.
 *
 * A lesson is one topic in the programme. It is complete once every question in
 * that topic has been answered at least once, which is what the learner sees as
 * "done" on the progress screen. Mastery (a rung of 3 or more) is carried too,
 * for screens that want the deeper signal.
 */
export interface LessonSummary {
  id: string;
  name: string;
  total: number;
  answered: number;
  mastered: number;
  completed: boolean;
  /** The lesson the learner is on: the first that is not yet complete. */
  active: boolean;
}

export interface LessonProgress {
  courseName: string;
  lessons: LessonSummary[];
}

/** One topic inside a lesson (a subtopic of the programme's topics table). */
export interface LessonTopicSummary {
  id: string;
  name: string;
  total: number;
  answered: number;
  /** A real day's question round (the DailyChallenge) has been completed. */
  questionsDone: boolean;
  /** This topic has a TRY activity that must be done to complete the topic. */
  tryRequired: boolean;
  /** The topic's TRY activity has been submitted. */
  tryDone: boolean;
  completed: boolean;
}

/**
 * The topics inside one lesson, with the learner's progress through each.
 * Used by the lesson intro page so it can list the lesson's four topics the
 * same way the course intro lists its four lessons.
 */
export async function loadLessonTopics(
  learnerId: string,
  topicId: string,
  db: Db = createServiceClient(),
): Promise<LessonTopicSummary[]> {
  const { data: subs } = await db
    .from("subtopics")
    .select("id, name, sort_order")
    .eq("topic_id", topicId)
    .order("sort_order", { ascending: true });
  if (!subs?.length) return [];

  const subIds = subs.map((s) => s.id as string);
  const { data: questions } = await db
    .from("questions")
    .select("id, subtopic_id")
    .eq("topic_id", topicId)
    .eq("is_assessment", false)
    .in("subtopic_id", subIds);

  const questionIds = (questions ?? []).map((q) => q.id as string);
  let attemptRows: Array<{ question_id: string }> = [];
  if (questionIds.length) {
    const { data } = await db
      .from("attempts")
      .select("question_id")
      .eq("learner_id", learnerId)
      .in("question_id", questionIds);
    attemptRows = data ?? [];
  }
  const answeredIds = new Set(attemptRows.map((a) => a.question_id));

  const bySub = new Map<string, string[]>();
  for (const q of questions ?? []) {
    const sid = q.subtopic_id as string;
    const list = bySub.get(sid);
    if (list) list.push(q.id as string);
    else bySub.set(sid, [q.id as string]);
  }

  // The TRY activity of each topic, and whether the learner has done it. The
  // TRY is part of the path (owner review, Dec 2026): a topic is only complete
  // once its questions AND its TRY are done, and the next topic stays locked
  // until then.
  const { data: tryActivities } = await db
    .from("activities")
    .select("id, subtopic_id")
    .in("subtopic_id", subIds)
    .eq("kind", "try");
  const tryBySub = new Map<string, string>();
  for (const a of tryActivities ?? []) {
    if (a.subtopic_id) tryBySub.set(a.subtopic_id as string, a.id as string);
  }
  const tryDoneIds = new Set<string>();
  const tryIds = [...new Set(tryBySub.values())];
  if (tryIds.length > 0) {
    const { data: submissions } = await db
      .from("try_submissions")
      .select("activity_id")
      .eq("learner_id", learnerId)
      .in("activity_id", tryIds);
    for (const s of submissions ?? []) tryDoneIds.add(s.activity_id as string);
  }

  // Have the day's questions been completed? A completed DailyChallenge for
  // the programme counts; the pre-course baseline marker sits in year 2000 and
  // does not.
  let questionsDone = false;
  const { data: topicRow } = await db
    .from("topics")
    .select("programme_id")
    .eq("id", topicId)
    .maybeSingle();
  const programmeId = (topicRow?.programme_id as string | undefined) ?? null;
  if (programmeId) {
    const { data: done } = await db
      .from("DailyChallenges")
      .select("id")
      .eq("learner_id", learnerId)
      .eq("programme_id", programmeId)
      .eq("status", "completed")
      .neq("local_date", "2000-01-01")
      .limit(1)
      .maybeSingle();
    questionsDone = Boolean(done);
  }

  return subs.map((s) => {
    const ids = bySub.get(s.id as string) ?? [];
    const answered = ids.filter((id) => answeredIds.has(id)).length;
    const tryActivityId = tryBySub.get(s.id as string);
    const tryRequired = Boolean(tryActivityId);
    const tryDone = tryActivityId ? tryDoneIds.has(tryActivityId) : false;
    return {
      id: s.id as string,
      name: s.name as string,
      total: ids.length,
      answered,
      questionsDone,
      tryRequired,
      tryDone,
      completed: ids.length > 0 && questionsDone && (!tryRequired || tryDone),
    };
  });
}

/**
 * The lesson-by-lesson progress for one course, so the learner can see the four
 * lessons, which one is current, and which are already done.
 *
 * Returns null when the learner is not on the course, so the page can 404 rather
 * than show another programme's lessons.
 */
export async function loadLessonProgress(
  learnerId: string,
  programmeId: string,
  db: Db = createServiceClient(),
): Promise<LessonProgress | null> {
  const { data: enrolment } = await db
    .from("enrolments")
    .select("programme_id, programme:programmes(name)")
    .eq("learner_id", learnerId)
    .in("status", ["active", "paused"])
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (!enrolment) return null;
  const courseName =
    (enrolment.programme as unknown as { name?: string } | null)?.name ?? "Your course";

  const [{ data: topics }, { data: questions }] = await Promise.all([
    db
      .from("topics")
      .select("id, name, sort_order")
      .eq("programme_id", programmeId)
      .order("sort_order", { ascending: true }),
    db
      .from("questions")
      .select("id, topic_id")
      .eq("programme_id", programmeId)
      .eq("is_assessment", false),
  ]);

  const questionIds = (questions ?? []).map((q) => q.id as string);

  const [attemptsResult, statesResult] = questionIds.length
    ? await Promise.all([
        db
          .from("attempts")
          .select("question_id")
          .eq("learner_id", learnerId)
          .in("question_id", questionIds),
        db
          .from("question_states")
          .select("question_id, rung")
          .eq("learner_id", learnerId)
          .in("question_id", questionIds),
      ])
    : [{ data: [] as Array<{ question_id: string }> }, { data: [] as Array<{ question_id: string; rung: number }> }];

  const answeredIds = new Set((attemptsResult.data ?? []).map((a) => a.question_id as string));
  const masteredIds = new Set(
    (statesResult.data ?? [])
      .filter((s) => ((s.rung as number) ?? 0) >= 3)
      .map((s) => s.question_id as string),
  );

  // Group the questions by topic once, rather than scanning per topic.
  const byTopic = new Map<string, string[]>();
  for (const q of questions ?? []) {
    const topicId = q.topic_id as string;
    const list = byTopic.get(topicId);
    if (list) list.push(q.id as string);
    else byTopic.set(topicId, [q.id as string]);
  }

  const base = (topics ?? []).map((topic) => {
    const ids = byTopic.get(topic.id as string) ?? [];
    const answered = ids.filter((id) => answeredIds.has(id)).length;
    const mastered = ids.filter((id) => masteredIds.has(id)).length;
    return {
      id: topic.id as string,
      name: topic.name as string,
      total: ids.length,
      answered,
      mastered,
      // A topic with no questions cannot be completed, so it is never "done".
      completed: ids.length > 0 && answered >= ids.length,
    };
  });

  const firstIncomplete = base.findIndex((lesson) => !lesson.completed);
  const activeIndex =
    firstIncomplete === -1 ? Math.max(0, base.length - 1) : firstIncomplete;

  const lessons: LessonSummary[] = base.map((lesson, index) => ({
    ...lesson,
    active: index === activeIndex,
  }));

  return { courseName, lessons };
}

/**
 * Load questions for a specific lesson (topic) of a course.
 * Returns the questions in DB order with their correct answers for grading.
 */
/**
 * Convert a raw DB row for a question into a SessionQuestion shape.
 */
function mapDbQuestionToSessionQuestion(row: Record<string, unknown>): SessionQuestion {
  const questionType = row.question_type as SessionQuestion["questionType"];
  // Since migration 0011 the type specific prompt data (options, prompt,
  // items, buckets) lives in the body jsonb; options is only the legacy
  // single choice column.
  const typedBody = (row.body as Record<string, unknown> | null) ?? {};
  let options: string[] = [];

  // Build the body depending on question type.
  let body: QuestionBody;
  if (questionType === "single_choice" || questionType === "multi_choice") {
    options =
      (typedBody.options as string[] | undefined) ??
      ((row.options as string[] | null) ?? []);
    body = { options };
  } else if (questionType === "fill_blank") {
    body = {
      prompt: typedBody.prompt as string,
      accepted: (typedBody.accepted as string[][] | undefined) ?? [],
      choices: (typedBody.choices as string[] | undefined) ?? undefined,
    };
  } else if (questionType === "ordering") {
    body = { items: (typedBody.items as string[] | undefined) ?? [] };
  } else if (questionType === "categorise") {
    body = {
      items: (typedBody.items as string[] | undefined) ?? [],
      buckets: (typedBody.buckets as string[] | undefined) ?? [],
    };
  } else {
    body = { options };
  }

  return {
    id: row.id as string,
    stem: row.stem as string,
    questionType,
    body,
    options,
    teachFirst: row.teach_first as boolean,
    cardId: row.card_id as string | null,
    isProbe: false,
  };
}

/**
 * Load questions for a specific lesson (topic) of a course.
 * Returns questions as SessionQuestion objects, ready for the lesson session reducer.
 */
export async function loadLessonQuestions(
  programmeId: string,
  topicId: string,
  db: Db = createServiceClient(),
): Promise<SessionQuestion[]> {
  const { data: questions } = await db
    .from("questions")
    .select(
      "id, stem, options, correct_index, explanation, teachback, difficulty, teach_first, card_id, status, question_type, body, answer",
    )
    .eq("programme_id", programmeId)
    .eq("topic_id", topicId)
    .eq("status", "published")
    .order("sort_order", { ascending: true });

  if (!questions) return [];

  return (questions as unknown as Array<Record<string, unknown>>).map((row) =>
    mapDbQuestionToSessionQuestion(row),
  );
}
