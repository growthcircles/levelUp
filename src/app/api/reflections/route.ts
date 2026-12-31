import { NextResponse } from "next/server";

import { currentLearner, localDateIn } from "../../../lib/auth/session.ts";
import { createServiceClient } from "../../../lib/supabase/service.ts";
import { saveWeeklyReflection } from "../../../lib/services/reflections.ts";

interface Body {
  courseId?: unknown;
  body?: unknown;
}

/** Save the learner's weekly check-in reflection for one course. */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let payload: Body;
  try {
    payload = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const courseId = typeof payload.courseId === "string" ? payload.courseId : null;
  const text = typeof payload.body === "string" ? payload.body : "";
  if (!courseId) {
    return NextResponse.json({ error: "A course is required" }, { status: 400 });
  }

  try {
    const result = await saveWeeklyReflection(createServiceClient(), {
      learnerId: learner.learnerId,
      programmeId: courseId,
      today: localDateIn(learner.timezone),
      body: text,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("save reflection failed", error);
    return NextResponse.json(
      { error: "Could not save. Try again." },
      { status: 500 },
    );
  }
}
