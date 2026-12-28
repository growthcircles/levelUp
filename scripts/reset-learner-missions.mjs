/**
 * Reset a learner's mission rows to open fresh from today.
 * This fixes the case where all missions are expired.
 * 
 * Usage: node scripts/reset-learner-missions.mjs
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

function fail(step, error) {
  console.error(`\n❌ FAILED at ${step}: ${error?.message ?? error}`);
  process.exit(1);
}

const DEMO_MOBILE = "+966501234567";

console.log("🔄 Resetting learner missions to open fresh from today...\n");

// 1. Find the learner
const { data: learners } = await service
  .from("learners")
  .select("id")
  .eq("mobile_e164", DEMO_MOBILE)
  .limit(1)
  .maybeSingle();

if (!learners) {
  fail("find learner", new Error(`No learner with mobile ${DEMO_MOBILE}`));
}

const learnerId = learners.id;
console.log(`Found learner: ${learnerId}`);

// 2. Delete all learner mission rows so they'll be recreated fresh
console.log("Deleting existing mission rows...");
const { error: deleteError } = await service
  .from("learner_missions")
  .delete()
  .eq("learner_id", learnerId);

if (deleteError) fail("delete missions", deleteError);
console.log("✓ Deleted all expired mission rows\n");

// 3. Reset any submissions too so they don't block new missions
console.log("Resetting mission submissions...");
const { data: submissions } = await service
  .from("mission_submissions")
  .select("id")
  .eq("learner_id", learnerId);

if (submissions && submissions.length > 0) {
  const { error: resetError } = await service
    .from("mission_submissions")
    .delete()
    .eq("learner_id", learnerId);

  if (resetError) fail("reset submissions", resetError);
  console.log(`✓ Deleted ${submissions.length} old submissions\n`);
} else {
  console.log("✓ No submissions to reset\n");
}

console.log("=" .repeat(60));
console.log("✅ Learner missions have been reset\n");
console.log("Next steps:");
console.log("1. Sign in with the demo learner (0501234567 / shelf-check-2026)");
console.log("2. Go to /missions");
console.log("3. The first mission should now open today\n");
