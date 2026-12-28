/**
 * Reset the demo cohort window to today and tomorrow, so missions are always available.
 * Run after seed-demo.mjs if the mission window has closed.
 * 
 * Usage: node scripts/reset-cohort-window.mjs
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
  console.error(`\nFAILED at ${step}: ${error?.message ?? error}`);
  process.exit(1);
}

const today = new Date();
const start = new Date(today.getTime() - 1 * 86_400_000);
const end = new Date(today.getTime() + 30 * 86_400_000);
const iso = (d) => d.toISOString().slice(0, 10);

console.log(`Resetting cohort window to ${iso(start)} - ${iso(end)}...\n`);

// Find the demo cohort (Essentials of Merchandising programme in Gulf Retail Group org)
const { data: cohorts, error: findError } = await service
  .from("cohorts")
  .select("id, programme:programmes(name), org:organisations(name)")
  .eq("status", "live")
  .limit(1);

if (findError) fail("find cohorts", findError);

if (!cohorts || cohorts.length === 0) {
  console.log(
    "No live cohorts found. Run 'node scripts/seed-demo.mjs' first.\n"
  );
  process.exit(0);
}

const cohort = cohorts[0];
console.log(`Found cohort: ${cohort.id}`);

const { error: updateError } = await service
  .from("cohorts")
  .update({
    start_date: iso(start),
    end_date: iso(end),
    window_start: iso(start),
    window_end: iso(end),
    status: "live",
  })
  .eq("id", cohort.id);

if (updateError) fail("update cohort", updateError);

console.log(`✓ Cohort window updated to ${iso(start)} - ${iso(end)}`);
console.log(`\nMissions will now be available for demo learners.\n`);
