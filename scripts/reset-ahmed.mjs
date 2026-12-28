/**
 * Reset Ahmed's progress so the course starts from scratch.
 * Usage: node scripts/reset-ahmed.mjs
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const env = {};
for (const line of readFileSync(join(APP_ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const eq = t.indexOf("=");
  if (eq > 0) env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
}

const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const mobile = "+966501234567";

const { data: learner } = await service
  .from("learners")
  .select("id, full_name")
  .eq("mobile_e164", mobile)
  .is("released_at", null)
  .maybeSingle();

if (!learner) {
  console.error(`No learner with mobile ${mobile}`);
  process.exit(1);
}

console.log(`Resetting ${learner.full_name} (${learner.id})`);

const tables = [
  "attempts",
  "DailyChallenges",
  "question_states",
  "points_ledger",
  "learner_badges",
  "streaks",
  "learner_missions",
  "mission_submissions",
];

for (const table of tables) {
  const { error } = await service.from(table).delete().eq("learner_id", learner.id);
  if (error) {
    console.error(`  ${table}: ${error.message}`);
  } else {
    console.log(`  cleared ${table}`);
  }
}

// Also clear DailyChallenge_items via DailyChallenges cascade
console.log("  DailyChallenge_items will be cleared via cascade");

console.log("\nDone. Ahmed's progress reset. Next login starts fresh.");