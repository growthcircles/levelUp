import { NextResponse } from "next/server";

import { guard } from "../../../../lib/auth/admin.ts";
import { deleteLearner } from "../../../../lib/services/learners-delete.ts";

/**
 * Delete a learner, 4.5 and AC-44.
 *
 * Super admin only, through the delete_learner capability.
 *
 * A partial result is reported honestly: if the evidence photos could not be
 * removed, nothing is deleted and the response says so. Deleting the database row
 * while leaving readable photos behind is the one outcome that must not happen,
 * so the order is storage first, row second.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const access = await guard("delete_learner");
  if (!access.ok || !access.admin) {
    return NextResponse.json(
      { error: access.admin ? "Not permitted" : "Not signed in" },
      { status: access.admin ? 403 : 401 },
    );
  }

  let body: { learnerId?: unknown };
  try {
    body = (await request.json()) as { learnerId?: unknown };
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }

  const learnerId = typeof body.learnerId === "string" ? body.learnerId : "";
  if (!learnerId) {
    return NextResponse.json({ error: "A learner is required" }, { status: 400 });
  }

  const outcome = await deleteLearner({
    learnerId,
    actorId: access.admin.adminId,
    actorRole: access.admin.role,
  });

  if (!outcome.deleted) {
    return NextResponse.json(
      {
        deleted: false,
        failure: outcome.failure,
        message: outcome.message,
      },
      { status: outcome.failure === "learner_not_found" ? 404 : 409 },
    );
  }

  return NextResponse.json({
    deleted: true,
    artefactsRemoved: outcome.artefactsRemoved,
    // The reference is what remains in the audit log. It names nobody.
    auditEntityRef: outcome.entityRef,
  });
}