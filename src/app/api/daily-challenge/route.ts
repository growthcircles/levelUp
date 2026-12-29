import { NextResponse } from "next/server";

import { currentLearner, localDateIn } from "../../../lib/auth/session.ts";
import { LIMITS, rateLimit } from "../../../lib/auth/rate-limit.ts";
import { serveBurst } from "../../../lib/services/lesson.ts";
import { SupabaseLessonRepository } from "../../../lib/services/supabase-lesson-repo.ts";
import { createServiceClient } from "../../../lib/supabase/service.ts";

/**
 * Serve today's DailyChallenge.
 *
 * The response body is a `ServedBurst`, which by construction has no answers in
 * it (AC-12). Nothing in this handler may add the correct index or the
 * explanation, because the learner's payload must not carry them.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const limit = rateLimit(
    `serve:${learner.learnerId}`,
    LIMITS.servePerLearner.limit,
    LIMITS.servePerLearner.windowMs,
  );
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) },
      },
    );
  }

  try {
    const repo = new SupabaseLessonRepository();
    const today = localDateIn(learner.timezone);

    // A learner who picked a course on the home screen asks for that programme's
    // DailyChallenge. Absent, the merged behaviour across open enrolments stays (AC-15).
    const url = new URL(request.url);
    const course = url.searchParams.get("course") ?? undefined;

    let result: Awaited<ReturnType<typeof serveBurst>>;
    try {
      result = await serveBurst(repo, learner.learnerId, { today, programmeId: course });
    } catch (firstError) {
      // A freshly booted serverless instance can fail its very first dependency
      // call. serveBurst is find-or-create (idempotent), so one retry is safe and
      // keeps the first learner of a new deployment from seeing an error.
      console.error("serve DailyChallenge failed, retrying once", firstError);
      await new Promise((resolve) => setTimeout(resolve, 400));
      result = await serveBurst(repo, learner.learnerId, { today, programmeId: course });
    }

    // DEMO_UNLIMITED=1 lifts the once-per-day gate for presentations only:
    // clear ONLY today's challenge (items and attempts first —
    // they key off the challenge id). Earlier history is KEPT so the course
    // stays marked "started" — wiping it re-triggered the whole first-visit
    // flow (welcome, video, pre-course) on every refresh (owner review).
    if (result.kind === "already_completed" && process.env.DEMO_UNLIMITED === "1") {
      const service = createServiceClient();
      const { data: rows } = await service
        .from("DailyChallenges")
        .select("id")
        .eq("learner_id", learner.learnerId)
        .eq("local_date", today.toISOString().slice(0, 10));
      for (const row of rows ?? []) {
        await service.from("DailyChallenge_items").delete().eq("DailyChallenge_id", row.id);
        await service.from("attempts").delete().eq("DailyChallenge_id", row.id);
      }
      await service
        .from("DailyChallenges")
        .delete()
        .eq("learner_id", learner.learnerId)
        .eq("local_date", today.toISOString().slice(0, 10));
      result = await serveBurst(repo, learner.learnerId, { today, programmeId: course });
    }

    switch (result.kind) {
      case "served":
        return NextResponse.json(result.DailyChallenge);
      case "already_completed":
        return NextResponse.json(
          {
            status: "already_completed",
            nextAvailableOn: result.nextAvailableOn.toISOString().slice(0, 10),
            message:
              "That's it for today. Nice work! Come back tomorrow for your next topic.",
          },
          { status: 200 },
        );
      case "no_access":
        return NextResponse.json(
          { status: "no_access", reason: result.reason },
          { status: 403 },
        );
      case "nothing_to_serve":
        return NextResponse.json(
          { status: "nothing_to_serve", reason: result.reason },
          { status: 200 },
        );
    }
  } catch (error) {
    // Never leak a stack trace or a database message to the learner.
    console.error("serve DailyChallenge failed", error);
    return NextResponse.json(
      { error: "Could not start your DailyChallenge. Please try again." },
      { status: 500 },
    );
  }
}

