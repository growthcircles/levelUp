import { NextResponse } from "next/server";

import { currentAdmin, guard } from "../../../../lib/auth/admin.ts";
import { releaseNumber } from "../../../../lib/services/release.ts";

/**
 * Release a mobile number, 6.12 and AC-131.
 *
 * Super admin only, through the capability that already exists for it.
 *
 * A refusal is a 409 with every blocker named, because the operator's next step
 * is to clear one of them. Returning a generic failure would leave them stuck,
 * which is the behaviour the criterion exists to prevent.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const access = await guard("release_mobile_number");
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

  const admin = await currentAdmin();
  const outcome = await releaseNumber({
    learnerId,
    actorId: access.admin.adminId,
    actorRole: access.admin.role,
  });

  if (!outcome.released) {
    return NextResponse.json(
      {
        released: false,
        blockers: outcome.decision.blockers,
        message: outcome.decision.blockers[0]?.message ?? "Not released",
        actor: admin?.email ?? null,
      },
      { status: 409 },
    );
  }

  return NextResponse.json({
    released: true,
    waivedForInactivity: outcome.decision.waivedForInactivity,
  });
}
