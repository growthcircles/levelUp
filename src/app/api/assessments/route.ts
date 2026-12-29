import { NextResponse } from "next/server";

import { currentLearner } from "../../../lib/auth/session.ts";
import { createServiceClient } from "../../../lib/supabase/service.ts";
import {
  gradeAssessment,
  loadAssessmentSummary,
  type AssessmentAnswerInput,
} from "../../../lib/services/assessments.ts";

/**
 * Pre/post assessment submission and summary, spec section 7.
 *
 * The answer key never reaches the client: questions are served by the page
 * (no answers) and grading happens here against the canonical bank.
 */

export async function GET(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const course = new URL(request.url).searchParams.get("course");
  if (!course) return NextResponse.json({ error: "course is required" }, { status: 400 });

  const summary = await loadAssessmentSummary(
    createServiceClient(),
    learner.learnerId,
    course,
  );
  return NextResponse.json(summary);
}

export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { programmeId?: unknown; phase?: unknown; answers?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const programmeId = typeof body.programmeId === "string" ? body.programmeId : null;
  const phase = body.phase === "pre" || body.phase === "post" ? body.phase : null;
  const answers = Array.isArray(body.answers)
    ? (body.answers as AssessmentAnswerInput[])
    : null;

  if (!programmeId || !phase || !answers) {
    return NextResponse.json(
      { error: "programmeId, phase and answers are required" },
      { status: 400 },
    );
  }

  // Only a learner enrolled on this programme may submit its assessment.
  const service = createServiceClient();
  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("learner_id", learner.learnerId)
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (!enrolment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  const result = await gradeAssessment(service, {
    learnerId: learner.learnerId,
    programmeId,
    phase,
    answers,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(result);
}
