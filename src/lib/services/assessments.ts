import "server-only";

import type { Confidence } from "../domain/types.ts";
import { createServiceClient } from "../supabase/service.ts";

type Db = ReturnType<typeof createServiceClient>;

/**
 * Pre/post assessment rules, spec section 7.
 *
 * Five identical questions, administered before learning and after SHOW.
 * No answer feedback during the assessment; answers are graded server side
 * against the canonical bank, so the answer key never reaches the client.
 */

/** One assessment question as the learner sees it: no answer attached. */
export interface AssessmentQuestionView {
  id: string;
  stem: string;
  /** Options in canonical order. The client shuffles the display for the post phase. */
  options: string[];
}

export async function loadAssessmentQuestions(
  programmeId: string,
  db: Db = createServiceClient(),
): Promise<AssessmentQuestionView[]> {
  const { data } = await db
    .from("questions")
    .select("id, stem, body")
    .eq("programme_id", programmeId)
    .eq("is_assessment", true)
    .eq("status", "published")
    .order("sort_order", { ascending: true });

  return (data ?? []).map((q) => ({
    id: q.id as string,
    stem: q.stem as string,
    options: ((q.body as { options?: string[] } | null)?.options ?? []).slice(),
  }));
}

export interface AssessmentAnswerInput {
  questionId: string;
  /** Index into the canonical option order. */
  selectedIndex: number;
  confidence: Confidence;
}

export type AssessmentSubmitResult =
  | { ok: true; score: number; total: number }
  | { ok: false; error: string };

/**
 * Grade and store one assessment attempt.
 *
 * Grading is server side from the canonical bank; the stored answers carry
 * `correct` per question so the summary can count high-confidence wrongs.
 */
export async function gradeAssessment(
  db: Db,
  args: {
    learnerId: string;
    programmeId: string;
    phase: "pre" | "post";
    answers: AssessmentAnswerInput[];
  },
): Promise<AssessmentSubmitResult> {
  const { data: questions } = await db
    .from("questions")
    .select("id, answer, question_type")
    .eq("programme_id", args.programmeId)
    .eq("is_assessment", true)
    .eq("status", "published")
    .order("sort_order", { ascending: true });

  if (!questions || questions.length === 0) {
    return { ok: false, error: "No assessment questions for this course." };
  }

  const byId = new Map(args.answers.map((a) => [a.questionId, a]));
  const graded: Array<{ questionId: string; selectedIndex: number; correct: boolean }> = [];
  const confidence: Confidence[] = [];
  let score = 0;

  for (const q of questions) {
    const answer = byId.get(q.id as string);
    if (!answer) {
      return { ok: false, error: "Every question needs an answer." };
    }
    const correctIndex =
      ((q.answer as { correctIndex?: number } | null)?.correctIndex) ?? -1;
    const correct = answer.selectedIndex === correctIndex;
    if (correct) score += 1;
    graded.push({
      questionId: q.id as string,
      selectedIndex: answer.selectedIndex,
      correct,
    });
    confidence.push(answer.confidence);
  }

  const { error } = await db.from("assessment_attempts").insert({
    learner_id: args.learnerId,
    programme_id: args.programmeId,
    phase: args.phase,
    question_ids: questions.map((q) => q.id as string),
    answers: graded,
    confidence,
    score,
    completed_at: new Date().toISOString(),
  });

  if (error) {
    console.error("save assessment failed", error.message);
    return { ok: false, error: "Could not save the assessment." };
  }

  return { ok: true, score, total: questions.length };
}

export interface AssessmentSummarySide {
  score: number;
  total: number;
  highConfidenceWrong: number;
}

export interface AssessmentSummary {
  baseline: AssessmentSummarySide | null;
  post: AssessmentSummarySide | null;
  /** Post minus baseline, in percentage points (null until both exist). */
  differencePoints: number | null;
}

/** Latest pre and post attempts for one learner on one programme. */
export async function loadAssessmentSummary(
  db: Db,
  learnerId: string,
  programmeId: string,
): Promise<AssessmentSummary> {
  const { data } = await db
    .from("assessment_attempts")
    .select("phase, score, answers, confidence, completed_at")
    .eq("learner_id", learnerId)
    .eq("programme_id", programmeId)
    .order("completed_at", { ascending: false });

  const rows = data ?? [];
  const latest = (phase: string) =>
    rows.find((r) => r.phase === phase) as Record<string, unknown> | undefined;

  const toSide = (row: Record<string, unknown> | undefined): AssessmentSummarySide | null => {
    if (!row) return null;
    const answers = (row.answers as Array<{ correct?: boolean }>) ?? [];
    const confidence = (row.confidence as string[]) ?? [];
    let highConfidenceWrong = 0;
    answers.forEach((a, i) => {
      if (a.correct === false && confidence[i] === "certain") highConfidenceWrong += 1;
    });
    return {
      score: row.score as number,
      total: answers.length,
      highConfidenceWrong,
    };
  };

  const baseline = toSide(latest("pre"));
  const post = toSide(latest("post"));
  const differencePoints =
    baseline && post && baseline.total > 0
      ? Math.round(((post.score - baseline.score) / baseline.total) * 100)
      : null;

  return { baseline, post, differencePoints };
}
