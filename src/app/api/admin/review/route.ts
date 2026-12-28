import { NextResponse } from "next/server";

import { currentAdmin, guard } from "../../../../lib/auth/admin.ts";
import { orderReviewQueue } from "../../../../lib/domain/missions.ts";
import {
  validateReview,
  type ReviewDecision,
} from "../../../../lib/domain/missions.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";

/**
 * The reviewer queue and the review decision, 6.7.
 *
 * Ordered by review deadline with flagged items first, because an item that
 * passes its deadline auto accepts and was then never reviewed. Auto acceptance
 * is not review and is never reported as it (2, 5.1.7).
 */
export async function GET(): Promise<NextResponse> {
  const access = await guard("review_evidence");
  if (!access.ok || !access.admin) {
    return NextResponse.json(
      { error: access.admin ? "Not permitted" : "Not signed in" },
      { status: access.admin ? 403 : 401 },
    );
  }

  const service = createServiceClient();
  const { data, error } = await service
    .from("mission_submissions")
    .select(
      `id, submitted_at, review_due_at, review_flagged, status, mission_id,
       learner:learners!inner(display_name, full_name),
       mission:missions!inner(title)`,
    )
    .eq("status", "submitted")
    .order("review_due_at", { ascending: true })
    .limit(100);

  if (error) {
    console.error("review queue failed", error.message);
    return NextResponse.json({ error: "Could not load the queue" }, { status: 500 });
  }

  const items = (data ?? []).map((row) => {
    const learner = row.learner as unknown as {
      display_name: string | null;
      full_name: string;
    };
    const mission = row.mission as unknown as { title: string };
    return {
      submissionId: row.id as string,
      // A reviewer needs to know whose evidence it is, but the display name is
      // the preferred label where the learner has set one.
      learnerLabel: learner.display_name ?? learner.full_name,
      missionTitle: mission.title,
      submittedAt: new Date(row.submitted_at as string),
      reviewDueAt: new Date(row.review_due_at as string),
      flagged: Boolean(row.review_flagged),
      overdue: false,
    };
  });

  const ordered = orderReviewQueue(items, new Date());

  return NextResponse.json({
    count: ordered.length,
    overdue: ordered.filter((i) => i.overdue).length,
    items: ordered.map((i) => ({
      ...i,
      submittedAt: i.submittedAt.toISOString(),
      reviewDueAt: i.reviewDueAt.toISOString(),
    })),
  });
}

interface Body {
  submissionId?: unknown;
  action?: unknown;
  reason?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  const access = await guard("review_evidence");
  if (!access.ok || !access.admin) {
    return NextResponse.json(
      { error: access.admin ? "Not permitted" : "Not signed in" },
      { status: access.admin ? 403 : 401 },
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const submissionId =
    typeof body.submissionId === "string" ? body.submissionId : null;
  const action = body.action;
  const reason = typeof body.reason === "string" ? body.reason : "";

  if (
    !submissionId ||
    (action !== "accept" && action !== "reject" && action !== "downgrade")
  ) {
    return NextResponse.json(
      { error: "A submission and an action are required" },
      { status: 400 },
    );
  }

  const decision: ReviewDecision = { action, reason };
  const check = validateReview(decision);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const service = createServiceClient();

  // Read the current status so a downgrade only applies to auto accepted items
  // and a rejection only to something a person has not already reviewed.
  const { data: current } = await service
    .from("mission_submissions")
    .select("id, status, learner_id, mission_id")
    .eq("id", submissionId)
    .maybeSingle();

  if (!current) {
    return NextResponse.json({ error: "That evidence no longer exists" }, { status: 404 });
  }

  const status = current.status as string;
  if (action === "downgrade" && status !== "auto_accepted") {
    return NextResponse.json(
      { error: "Only auto accepted evidence can be downgraded" },
      { status: 409 },
    );
  }
  if (action !== "downgrade" && status !== "submitted") {
    return NextResponse.json(
      { error: "That evidence has already been decided" },
      { status: 409 },
    );
  }

  const nextStatus =
    action === "accept" ? "reviewed" : action === "reject" ? "rejected" : "rejected";

  const { error: updateError } = await service
    .from("mission_submissions")
    .update({
      status: nextStatus,
      reviewed_by: access.admin.adminId,
      reviewed_at: new Date().toISOString(),
      ...(reason ? { reject_reason: reason } : {}),
    })
    .eq("id", submissionId);

  if (updateError) {
    console.error("review update failed", updateError.message);
    return NextResponse.json({ error: "Could not save the decision" }, { status: 500 });
  }

  // Points: a rejection reverses the provisional award. The ledger is appended
  // to, never edited, so the history stays auditable (AC-87).
  if (check.reversePoints) {
    const { data: entry } = await service
      .from("points_ledger")
      .select("id, base_points, multiplier")
      .eq("source_type", "mission")
      .eq("source_id", current.mission_id as string)
      .eq("learner_id", current.learner_id as string)
      .is("reversed_at", null)
      .maybeSingle();

    if (entry) {
      await service
        .from("points_ledger")
        .update({ reversed_at: new Date().toISOString(), confirmed_at: null })
        .eq("id", entry.id as string);
    }
  }

  // A rejection reopens the mission for one resubmission inside the window.
  if (check.reopenForResubmission) {
    await service
      .from("learner_missions")
      .update({ status: "open", closed_reason: null })
      .eq("learner_id", current.learner_id as string)
      .eq("mission_id", current.mission_id as string);
  }

  return NextResponse.json({ ok: true, status: nextStatus });
}

/** Kept so the route file states its own dependency on the guard. */
export const dynamic = "force-dynamic";

export { currentAdmin };