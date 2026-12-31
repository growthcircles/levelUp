import { NextResponse } from "next/server";

import { currentAdmin } from "../../../../lib/auth/admin.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { isDemoInstance } from "../../../../lib/config/instance.ts";

/**
 * Reset a demo learner's progress so the next presentation starts clean
 * (owner decision, Dec 2026).
 *
 * Any signed-in admin may use it. It only ever touches learning rows for ONE
 * learner, and seeded leaderboard colleagues have their own learner rows, so
 * the leaderboard survives the reset (owner rule: populated, reset-proof).
 */
const DEMO_MOBILE = "+966501234567";

export async function POST(request: Request): Promise<NextResponse> {
  if (!isDemoInstance()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const admin = await currentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: { mobile?: unknown } = {};
  try {
    body = (await request.json()) as { mobile?: unknown };
  } catch {
    // No body: fall back to the fixed demo learner.
  }
  const mobile =
    typeof body.mobile === "string" && body.mobile.trim()
      ? body.mobile.trim()
      : DEMO_MOBILE;

  const service = createServiceClient();
  const { data: learner } = await service
    .from("learners")
    .select("id, full_name")
    .eq("mobile_e164", mobile)
    .is("released_at", null)
    .maybeSingle();

  if (!learner) {
    return NextResponse.json(
      { error: `No learner with mobile ${mobile}` },
      { status: 404 },
    );
  }

  // Challenge items first (they have no learner column), then the rest.
  const { data: challengeRows } = await service
    .from("DailyChallenges")
    .select("id")
    .eq("learner_id", learner.id);
  for (const row of challengeRows ?? []) {
    await service
      .from("DailyChallenge_items")
      .delete()
      .eq("DailyChallenge_id", row.id);
  }

  const cleanup: Array<[string, string]> = [
    ["attempts", "learner_id"],
    ["question_states", "learner_id"],
    ["points_ledger", "learner_id"],
    ["learner_badges", "learner_id"],
    ["streaks", "learner_id"],
    ["learner_missions", "learner_id"],
    ["mission_submissions", "learner_id"],
  ];
  for (const [table, column] of cleanup) {
    const { error } = await service.from(table).delete().eq(column, learner.id);
    if (error) {
      console.error(`demo reset ${table}:`, error.message);
    }
  }
  await service.from("DailyChallenges").delete().eq("learner_id", learner.id);

  return NextResponse.json({
    ok: true,
    mobile,
    learner: learner.full_name,
  });
}