import { NextResponse } from "next/server";

import { currentLearner, localDateIn } from "../../../lib/auth/session.ts";
import { LIMITS, rateLimit } from "../../../lib/auth/rate-limit.ts";
import { submitMission, syncAndReadMission } from "../../../lib/services/missions.ts";
import { SupabaseMissionRepository } from "../../../lib/services/supabase-mission-repo.ts";

/**
 * The learner's current mission, and submission of evidence.
 *
 * Opening and expiring happen on read, because the spec makes the mission
 * available when its day arrives rather than on a schedule (5.5.8).
 */

export async function GET(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  try {
    const repo = new SupabaseMissionRepository();
    // A learner who opened the mission from a course asks for that programme's
    // mission. Absent, the most recent enrolment is used.
    const url = new URL(request.url);
    const course = url.searchParams.get("course") ?? undefined;
    const view = await syncAndReadMission(
      repo,
      learner.learnerId,
      localDateIn(learner.timezone),
      course,
    );

    if (view.kind === "none_due") {
      return NextResponse.json({
        status: "none_due",
        nextOpensOn: view.nextOpensOn?.toISOString().slice(0, 10) ?? null,
        message: view.message,
      });
    }

    return NextResponse.json({
      status: "open",
      rowId: view.rowId,
      mission: {
        title: view.mission.title,
        brief: view.mission.brief,
        why: view.mission.why,
        doneCriteria: view.mission.doneCriteria,
        evidenceType: view.mission.evidenceType,
        captionMinChars: view.mission.captionMinChars,
        suggestedMinutes: view.mission.suggestedMinutes,
      },
      dueAt: view.dueAt.toISOString(),
      submission: view.submission
        ? {
            status: view.submission.status,
            submittedAt: view.submission.submittedAt.toISOString(),
            rejectReason: view.submission.rejectReason,
          }
        : null,
    });
  } catch (error) {
    console.error("read mission failed", error);
    return NextResponse.json(
      { error: "Could not load your mission. Please try again." },
      { status: 500 },
    );
  }
}

interface Body {
  rowId?: unknown;
  caption?: unknown;
  photoPath?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  const learner = await currentLearner();
  if (!learner) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const limit = rateLimit(
    `mission-submit:${learner.learnerId}`,
    LIMITS.answerPerLearner.limit,
    LIMITS.answerPerLearner.windowMs,
  );
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const rowId = typeof body.rowId === "string" ? body.rowId : null;
  const caption = typeof body.caption === "string" ? body.caption : "";
  // The upload itself happens separately; this is the stored path.
  const photoPath =
    typeof body.photoPath === "string" && body.photoPath.length > 0
      ? body.photoPath
      : null;

  if (!rowId) {
    return NextResponse.json({ error: "A mission is required" }, { status: 400 });
  }

  try {
    const repo = new SupabaseMissionRepository();
    const result = await submitMission(repo, {
      learnerId: learner.learnerId,
      missionRowId: rowId,
      caption,
      photoPath,
      now: new Date(),
    });

    if (result.kind === "rejected") {
      return NextResponse.json(
        { status: "invalid", errors: result.validation.errors },
        { status: 400 },
      );
    }

    return NextResponse.json({
      status: "submitted",
      submissionStatus: result.submission.status,
      supportMessage: result.supportMessage,
    });
  } catch (error) {
    console.error("submit mission failed", error);
    return NextResponse.json(
      { error: "Could not save your evidence. Please try again." },
      { status: 500 },
    );
  }
}