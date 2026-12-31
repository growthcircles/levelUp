/**
 * Demo leaderboard data for showcases.
 *
 * Creates a handful of demo learners in the same organisation as the demo
 * learner (0501234567), gives each an arbitrary set of points for this week and
 * some earned badges, and gives the demo learner points and badges too so the
 * Leaderboard tab is populated. Safe to re-run: it resets the demo learners'
 * rows and reuses the demo learner's fixed entry.
 *
 * Usage: node scripts/seed-demo-leaderboard.mjs
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_0-9]+)\s*=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

const { data: demo, error: demoError } = await service
  .from("learners")
  .select("id, org_id, primary_location_id")
  .eq("mobile_e164", "+966501234567")
  .is("released_at", null)
  .maybeSingle();
if (demoError || !demo) {
  console.error("Demo learner 0501234567 not found. Run seed-demo.mjs first.");
  process.exit(1);
}

/** Find a programme and its latest cohort, so peers can be enrolled on it. */
async function programmeAndCohort(name) {
  const { data: programme } = await service
    .from("programmes")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (!programme) return null;
  const { data: cohort } = await service
    .from("cohorts")
    .select("id")
    .eq("programme_id", programme.id)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return { id: programme.id, cohortId: cohort?.id ?? null };
}

const MERCH = await programmeAndCohort("Essentials of Merchandising");
if (!MERCH) {
  console.error("Essentials of Merchandising not found. Run seed-demo.mjs first.");
  process.exit(1);
}
const SPRINT = await programmeAndCohort("Pharma Sales Launch");

/** Put a demo peer on a course so the per-course board has a field. */
async function ensureEnrolment(learnerId, programme, expectedDays) {
  if (!programme?.cohortId) return;
  const { data: existing } = await service
    .from("enrolments")
    .select("id")
    .eq("cohort_id", programme.cohortId)
    .eq("learner_id", learnerId)
    .maybeSingle();
  if (existing?.id) return;
  const { error } = await service.from("enrolments").insert({
    cohort_id: programme.cohortId,
    programme_id: programme.id,
    learner_id: learnerId,
    status: "active",
    calendar_days: [7, 1, 2, 3, 4],
    expected_days: expectedDays,
    location_snapshot: demo.primary_location_id ?? null,
  });
  if (error) throw new Error(`enrolment ${learnerId}: ${error.message}`);
}

const DEMO_LEARNERS = [
  { mobile: "+966509900001", name: "Faisal Al Harbi", display: "Faisal A.", points: 310, badges: ["first_burst", "streak_7", "five_mastered"] },
  { mobile: "+966509900002", name: "Noura Al Otaibi", display: "Noura A.", points: 285, badges: ["first_burst", "perfect_week"] },
  { mobile: "+966509900003", name: "Khalid Al Qahtani", display: "Khalid Q.", points: 240, badges: ["first_burst", "mission_first"] },
  { mobile: "+966509900004", name: "Sara Al Dossari", display: "Sara D.", points: 195, badges: ["first_burst", "calibration_fixed"] },
  { mobile: "+966509900005", name: "Omar Al Shehri", display: "Omar S.", points: 160, badges: ["first_burst"] },
  { mobile: "+966509900006", name: "Layla Al Zahrani", display: "Layla Z.", points: 120, badges: ["first_burst"] },
  { mobile: "+966509900007", name: "Yousef Al Ghamdi", display: "Yousef G.", points: 85, badges: [] },
  { mobile: "+966509900008", name: "Huda Al Mutairi", display: "Huda M.", points: 45, badges: ["first_burst"] },
];

async function ensureLearner(row) {
  const { data: existing } = await service
    .from("learners")
    .select("id")
    .eq("mobile_e164", row.mobile)
    .is("released_at", null)
    .maybeSingle();
  if (existing?.id) {
    await service
      .from("learners")
      .update({ full_name: row.name, display_name: row.display, status: "active" })
      .eq("id", existing.id);
    return existing.id;
  }
  const { data, error } = await service
    .from("learners")
    .insert({
      org_id: demo.org_id,
      mobile_e164: row.mobile,
      full_name: row.name,
      display_name: row.display,
      status: "active",
      notify_window: "morning",
      primary_location_id: demo.primary_location_id ?? null,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`${row.mobile}: ${error?.message ?? "insert failed"}`);
  return data.id;
}

const now = new Date().toISOString();

for (const [index, row] of DEMO_LEARNERS.entries()) {
  const id = await ensureLearner(row);

  // Reset this demo learner's points and badges, then add the showcase values.
  await service.from("points_ledger").delete().eq("learner_id", id);
  await service.from("learner_badges").delete().eq("learner_id", id);

  const { error: pointsError } = await service.from("points_ledger").insert({
    learner_id: id,
    source_type: "DailyChallenge_complete",
    source_id: randomUUID(),
    programme_id: MERCH.id,
    base_points: row.points,
    awarded_at: now,
    provisional: false,
    multiplier: 1,
  });
  if (pointsError) throw new Error(`points for ${row.mobile}: ${pointsError.message}`);

  // Peers appear on the same course board, so enrol them on it.
  await ensureEnrolment(id, MERCH, 10);

  if (row.badges.length > 0) {
    const { error: badgeError } = await service.from("learner_badges").insert(
      row.badges.map((code) => ({
        learner_id: id,
        badge_code: code,
        scope_key: "lifetime",
        awarded_at: now,
      })),
    );
    if (badgeError) throw new Error(`badges for ${row.mobile}: ${badgeError.message}`);
  }
  // Give the first four peers a Sprint board too, so the new course's
  // leaderboard is populated for demos.
  if (SPRINT && index < 4) {
    const sprintPoints = 90 - index * 15;
    const { error: sprintError } = await service.from("points_ledger").insert({
      learner_id: id,
      source_type: "DailyChallenge_complete",
      source_id: randomUUID(),
      programme_id: SPRINT.id,
      base_points: sprintPoints,
      awarded_at: now,
      provisional: false,
      multiplier: 1,
    });
    if (sprintError) throw new Error(`sprint points for ${row.mobile}: ${sprintError.message}`);
    await ensureEnrolment(id, SPRINT, 5);
  }

  console.log(`  ${row.display} · ${row.points} pts · ${row.badges.length} badges`);
}

// The signed-in demo learner: a fixed ledger entry for this week and some badges,
// so they appear on the board and the badge shelf is populated.
const DEMO_SOURCE_ID = "00000000-0000-4000-8000-000000000001";
await service
  .from("points_ledger")
  .delete()
  .eq("learner_id", demo.id)
  .eq("source_type", "DailyChallenge_complete")
  .eq("source_id", DEMO_SOURCE_ID);
const { error: demoPointsError } = await service.from("points_ledger").insert({
  learner_id: demo.id,
  source_type: "DailyChallenge_complete",
  source_id: DEMO_SOURCE_ID,
  programme_id: MERCH.id,
  base_points: 170,
  awarded_at: now,
  provisional: false,
  multiplier: 1,
});
if (demoPointsError) throw new Error(`demo learner points: ${demoPointsError.message}`);

await service.from("learner_badges").upsert(
  ["first_burst", "five_mastered", "mission_first"].map((code) => ({
    learner_id: demo.id,
    badge_code: code,
    scope_key: "lifetime",
    awarded_at: now,
  })),
  { onConflict: "learner_id,badge_code,scope_key", ignoreDuplicates: true },
);
console.log("  Ahmed (you) · 170 pts · 3 badges");

console.log("\nDemo leaderboard data ready. Open /leaderboard.");
