/**
 * Diagnose why missions won't load.
 * Checks all the data needed for the mission API to work.
 * 
 * Usage: node scripts/diagnose-mission-data.mjs
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function loadEnv() {
  const out = {};
  const raw = readFileSync(join(APP_ROOT, ".env.local"), "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = loadEnv();
const service = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

console.log("🔍 Diagnosing mission loading issue...\n");

// Demo learner mobile number
const DEMO_MOBILE = "+966501234567";
const today = new Date();
const todayStr = today.toISOString().slice(0, 10);

console.log(`📅 Today's date: ${todayStr}\n`);

// 1. Find the learner
console.log("1️⃣  Looking for demo learner...");
const { data: learners } = await service
  .from("learners")
  .select("id, full_name, org_id, status")
  .eq("mobile_e164", DEMO_MOBILE)
  .limit(1);

if (!learners || learners.length === 0) {
  console.error("❌ FAIL: No learner found with mobile " + DEMO_MOBILE);
  console.log(
    "   Run: node scripts/seed-demo.mjs\n"
  );
  process.exit(1);
}

const learner = learners[0];
console.log(`✅ Found learner: ${learner.full_name} (${learner.id})`);
console.log(`   Status: ${learner.status}\n`);

// 2. Find enrolment
console.log("2️⃣  Looking for learner's enrolment...");
const { data: enrolments } = await service
  .from("enrolments")
  .select(
    `id, programme_id, cohort_id, status,
     programme:programmes(id, name, status, length_days),
     cohort:cohorts(id, start_date, window_start, window_end, status)`
  )
  .eq("learner_id", learner.id)
  .in("status", ["active", "paused"])
  .limit(1);

if (!enrolments || enrolments.length === 0) {
  console.error("❌ FAIL: No active enrolment for this learner");
  console.log("   Expected: At least 1 active/paused enrolment\n");
  process.exit(1);
}

const enrolment = enrolments[0];
const programme = enrolment.programme;
const cohort = enrolment.cohort;

console.log(`✅ Found enrolment: ${enrolment.id}`);
console.log(`   Programme: ${programme.name} (${programme.status})`);
console.log(
  `   Cohort window: ${cohort.window_start} to ${cohort.window_end}`
);
console.log(`   Status: ${enrolment.status}\n`);

// 3. Check cohort window
console.log("3️⃣  Checking cohort access window...");
const windowStart = new Date(cohort.window_start);
const windowEnd = new Date(cohort.window_end);
const todayDate = new Date(todayStr);

const beforeStart = todayDate < windowStart;
const afterEnd = todayDate > windowEnd;

if (beforeStart) {
  console.error(
    `❌ FAIL: Cohort hasn't started yet (starts ${cohort.window_start})`
  );
  process.exit(1);
}

if (afterEnd) {
  console.error(
    `❌ FAIL: Cohort has ended (ended ${cohort.window_end})`
  );
  console.log("   Run: node scripts/reset-cohort-window.mjs\n");
  process.exit(1);
}

console.log(`✅ Cohort window is OPEN`);
console.log(`   ${cohort.window_start} ≤ ${todayStr} ≤ ${cohort.window_end}\n`);

// 4. Check programme status
console.log("4️⃣  Checking programme...");
if (programme.status !== "published") {
  console.error(`❌ FAIL: Programme is ${programme.status}, not published`);
  process.exit(1);
}

console.log(`✅ Programme is published\n`);

// 5. Check missions exist
console.log("5️⃣  Looking for missions...");
const { data: missions } = await service
  .from("missions")
  .select("id, title, sort_order, status")
  .eq("programme_id", programme.id)
  .eq("status", "published")
  .order("sort_order");

if (!missions || missions.length === 0) {
  console.error("❌ FAIL: No published missions for this programme");
  process.exit(1);
}

console.log(`✅ Found ${missions.length} published missions:`);
missions.forEach((m) => {
  console.log(`   ${m.sort_order}: ${m.title}`);
});
console.log();

// 6. Check learner missions
console.log("6️⃣  Checking learner mission rows...");
const { data: learnerMissions } = await service
  .from("learner_missions")
  .select("id, mission_id, status, opened_on, due_at")
  .eq("learner_id", learner.id)
  .order("opened_on");

console.log(`✅ Found ${learnerMissions?.length ?? 0} learner mission rows`);
if (learnerMissions && learnerMissions.length > 0) {
  learnerMissions.forEach((lm) => {
    console.log(
      `   ${lm.status}: opened ${lm.opened_on}, due ${lm.due_at}`
    );
  });
}
console.log();

// 7. Summary
console.log("=" .repeat(60));
console.log("✅ ALL DATA CHECKS PASSED\n");

console.log("📋 Summary:");
console.log(`   Learner:     ${learner.full_name} (${DEMO_MOBILE})`);
console.log(`   Programme:   ${programme.name} with ${missions.length} missions`);
console.log(`   Cohort:      ${cohort.window_start} to ${cohort.window_end}`);
console.log(`   Window:      OPEN (today is ${todayStr})`);
console.log(
  `   Status:      All data ready for mission loading\n`
);

console.log("🤔 If missions still won't load:");
console.log("   1. Check browser DevTools Console for JS errors");
console.log("   2. Check Network tab: GET /api/missions response");
console.log("   3. Verify you're signed in as the demo learner");
console.log("   4. Try signing out and signing back in\n");
