import { NextResponse } from "next/server";

import { cronAuthorised, unauthorised } from "../../../../lib/auth/cron.ts";
import { SupabaseMissionRepository } from "../../../../lib/services/supabase-mission-repo.ts";

/**
 * Auto accept evidence past its review deadline, 6.7 step 4.
 *
 * Runs nightly. Auto acceptance is recorded as its own status and is never
 * reported as reviewed (2, 5.1.7), which is why this job only ever writes
 * `auto_accepted` and never touches `reviewed`.
 *
 * Idempotent: the query filters on `status = 'submitted'`, so a second run
 * finds nothing to do.
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (!cronAuthorised(request)) return unauthorised();

  try {
    const repo = new SupabaseMissionRepository();
    const accepted = await repo.autoAcceptOverdue(new Date());

    return NextResponse.json({
      ok: true,
      autoAccepted: accepted,
      note:
        accepted === 0
          ? "Nothing was past its review deadline."
          : `${accepted} submission${accepted === 1 ? "" : "s"} auto accepted. These count as neither reviewed nor rejected in coverage.`,
    });
  } catch (error) {
    console.error("[cron] auto-accept failed", error);
    return NextResponse.json(
      { error: "Auto accept failed. It will retry on the next run." },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";