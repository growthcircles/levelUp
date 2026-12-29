import { NextResponse } from "next/server";

import { currentLearner } from "../../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../../lib/supabase/service.ts";

/**
 * Marker for the pre-course completion hook.
 *
 * When a Forward learner finishes their pre-course assessment they still need
 * `course.started` to be true before the lessons page guard lets them in.
 * `started` is derived from the learner's `attempts` table, and the pre-course
 * assessment writes nothing there. This route records a dummy marker attempt so
 * `listLearnerCourses` treats the programme as started.
 *
 * A tiny DailyChallenge plus one attempt on any question of the programme is
 * enough. The DailyChallenge uses a fixed past local_date so it can never
 * collide with today's real daily challenge (unique per learner / date /
 * programme).
 */
const PRE_COURSE_MARKER_DATE = "2000-01-01";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id: programmeId } = await params;
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const service = createServiceClient();

  // Only a learner enrolled on this programme may mark it started.
  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("learner_id", learner.learnerId)
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (!enrolment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  // Hang the marker attempt on any question belonging to this programme.
  const { data: questionRows, error: questionError } = await service
    .from("questions")
    .select("id")
    .eq("programme_id", programmeId)
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();

  const questionId = questionRows?.id ?? null;

  if (questionError || !questionId) {
    console.error("complete-pre-course: no question for programme", questionError);
    return NextResponse.json({ error: "No question for programme" }, { status: 404 });
  }

  // Reuse an existing marker DailyChallenge if present, otherwise create one on
  // a fixed past date (never today).
  let DailyChallengeId: string;
  const { data: existing } = await service
    .from("DailyChallenges")
    .select("id")
    .eq("learner_id", learner.learnerId)
    .eq("programme_id", programmeId)
    .eq("local_date", PRE_COURSE_MARKER_DATE)
    .maybeSingle();

  if (existing?.id) {
    DailyChallengeId = existing.id as string;
  } else {
    const { data: created, error: createError } = await service
      .from("DailyChallenges")
      .insert({
        learner_id: learner.learnerId,
        local_date: PRE_COURSE_MARKER_DATE,
        programme_id: programmeId,
        is_baseline: false,
        cohort_ids: [],
        status: "completed",
      })
      .select("id")
      .single();

    if (createError || !created) {
      console.error("complete-pre-course: could not create marker DailyChallenge", createError);
      return NextResponse.json({ error: "Could not save" }, { status: 500 });
    }
    DailyChallengeId = created.id as string;
  }

  // Insert the marker attempt. A repeated call hits the unique key on
  // (DailyChallenge_id, question_id), which is fine — the course is already
  // marked started.
  const { error: attemptError } = await service.from("attempts").insert({
    learner_id: learner.learnerId,
    DailyChallenge_id: DailyChallengeId,
    question_id: questionId,
    confidence: "certain",
    answered_index: 0,
    correct: true,
  });

  if (attemptError) {
    const isDuplicate =
      attemptError.message.includes("duplicate key") ||
      attemptError.message.includes("unique");
    if (!isDuplicate) {
      console.error("complete-pre-course: could not save marker attempt", attemptError.message);
      return NextResponse.json({ error: "Could not save" }, { status: 500 });
    }
  }

  return NextResponse.json({ success: true, started: true });
}
