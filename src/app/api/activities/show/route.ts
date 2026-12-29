import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { submitShow, type ShowChecklistEntry } from "../../../../lib/services/activities.ts";

/** SHOW submission, spec section 6. */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: {
    activityId?: unknown;
    checklist?: unknown;
    note?: unknown;
    photoPath?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const activityId = typeof body.activityId === "string" ? body.activityId : null;
  const checklist = Array.isArray(body.checklist)
    ? (body.checklist as ShowChecklistEntry[])
    : null;
  if (!activityId || !checklist) {
    return NextResponse.json(
      { error: "activityId and checklist are required" },
      { status: 400 },
    );
  }

  const service = createServiceClient();
  const { data: activity } = await service
    .from("activities")
    .select("programme_id")
    .eq("id", activityId)
    .maybeSingle();
  if (!activity) {
    return NextResponse.json({ error: "Activity not found" }, { status: 404 });
  }

  // Only a learner enrolled on the activity's programme may submit it.
  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("learner_id", learner.learnerId)
    .eq("programme_id", activity.programme_id as string)
    .maybeSingle();
  if (!enrolment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  const result = await submitShow(service, learner.learnerId, {
    activityId,
    checklist,
    note: typeof body.note === "string" ? body.note : "",
    photoPath: typeof body.photoPath === "string" && body.photoPath.length > 0
      ? body.photoPath
      : null,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
