/**
 * Reset a demo learner's Daily Challenge data so the flow starts clean.
 *
 * Used during development after testing the endpoints directly, which leaves
 * attempts behind and makes the resumed Daily Challenge look partly finished.
 *
 * Usage: node scripts/reset-learner.mjs [mobile]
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

const mobile = process.argv[2] ?? "+966501234567";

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

const cleanup = [
  ["attempts", "learner_id"],
  ["Daily Challenge_items", null],
  ["Daily Challenges", "learner_id"],
  ["question_states", "learner_id"],
  ["points_ledger", "learner_id"],
  ["learner_badges", "learner_id"],
  ["streaks", "learner_id"],
  ["learner_missions", "learner_id"],
  ["mission_submissions", "learner_id"],
];

// Daily Challenge_items has no learner column; remove it via the Daily Challenges being deleted.
const { data: Daily ChallengeRows } = await service
  .from("Daily Challenges")
  .select("id")
  .eq("learner_id", learner.id);
for (const Daily Challenge of Daily ChallengeRows ?? []) {
  await service.from("Daily Challenge_items").delete().eq("Daily Challenge_id", Daily Challenge.id);
}

for (const [table, column] of cleanup) {
  if (!column) continue;
  const { error } = await service.from(table).delete().eq(column, learner.id);
  if (error) {
    console.error(`  ${table}: ${error.message}`);
  } else {
    console.log(`  cleared ${table}`);
  }
}

console.log("\nDone. The next Daily Challenge for this learner starts fresh.");
console.log("Mission row statuses were also cleared, so missions reopen on plan.");