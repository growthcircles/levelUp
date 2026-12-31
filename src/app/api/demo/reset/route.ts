import { NextResponse } from "next/server";

import { currentLearner } from "../../../../lib/auth/session.ts";
import { createServiceClient } from "../../../../lib/supabase/service.ts";
import { EVIDENCE_BUCKET } from "../../../../lib/evidence/policy.ts";
import { isDemoInstance } from "../../../../lib/config/instance.ts";

/**
 * Reset demo progress (owner decision, Dec 2026).
 *
 * Scrubs the signed-in learner's progress so the next demo starts fresh:
 * challenges, attempts, question states, points, badges, streaks, missions,
 * TRY and SHOW submissions (including the stored photo), assessments and video
 * completions. Users, content, the question bank and the seeded leaderboard
 * are never touched.
 */
export async function POST(): Promise<NextResponse> {
  if (!isDemoInstance()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const learner = await currentLearner();
  if (!learner) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const service = createServiceClient();
  const learnerId = learner.learnerId;

  // The demo course (or the first enrolment) names the course intro to return to.
  const { data: enrolments } = await service
    .from("enrolments")
    .select("programme_id, programme:programmes(name)")
    .eq("learner_id", learnerId);
  const list = enrolments ?? [];
  const demo = list.find(
    (e) =>
      ((e.programme as unknown as { name?: string } | null)?.name ?? "") ===
      "Essentials of Merchandising",
  );
  const programmeId = ((demo ?? list[0])?.programme_id as string | undefined) ?? null;

  // Challenge items have no learner column, so remove them via the challenge ids.
  const { data: challengeRows } = await service
    .from("DailyChallenges")
    .select("id")
    .eq("learner_id", learnerId);
  for (const row of challengeRows ?? []) {
    await service
      .from("DailyChallenge_items")
      .delete()
      .eq("DailyChallenge_id", row.id as string);
  }

  // SHOW photos live in the private evidence bucket; collect their paths first.
  const { data: showRows } = await service
    .from("show_submissions")
    .select("photo_object_key")
    .eq("learner_id", learnerId);
  const photoPaths = (showRows ?? [])
    .map((row) => row.photo_object_key as string | null)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  if (photoPaths.length > 0) {
    const { error: storageError } = await service.storage
      .from(EVIDENCE_BUCKET)
      .remove(photoPaths);
    if (storageError) console.error("demo reset storage:", storageError.message);
  }

  const cleanup: Array<[string, string]> = [
    ["attempts", "learner_id"],
    ["question_states", "learner_id"],
    ["points_ledger", "learner_id"],
    ["learner_badges", "learner_id"],
    ["streaks", "learner_id"],
    ["learner_missions", "learner_id"],
    ["mission_submissions", "learner_id"],
    ["try_submissions", "learner_id"],
    ["show_submissions", "learner_id"],
    ["assessment_attempts", "learner_id"],
    ["video_completions", "learner_id"],
    ["reflections", "learner_id"],
  ];
  for (const [table, column] of cleanup) {
    const { error } = await service.from(table).delete().eq(column, learnerId);
    if (error) console.error(`demo reset ${table}:`, error.message);
  }
  await service.from("DailyChallenges").delete().eq("learner_id", learnerId);

  return NextResponse.json({ ok: true, programmeId });
}
