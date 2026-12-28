/**
 * Remove any leftover SHOW activity from the Van Sales (Rewind) demo course.
 * Rewind courses are TRY-only — no SHOW elements.
 *
 * Usage: node scripts/cleanup-van-sales-show.mjs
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
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const { data: programmes } = await service
  .from("programmes")
  .select("id, name")
  .eq("name", "Essentials of Van Sales")
  .maybeSingle();

if (!programmes) {
  console.log("Van Sales programme not found — nothing to clean.");
  process.exit(0);
}

const { data: activities, error: aErr } = await service
  .from("activities")
  .select("id, kind, title")
  .eq("programme_id", programmes.id)
  .eq("kind", "show");

if (aErr) {
  console.error("activity query failed:", aErr.message);
  process.exit(1);
}

if (!activities || activities.length === 0) {
  console.log("No SHOW activities on Van Sales — already clean.");
  process.exit(0);
}

for (const act of activities) {
  const { error } = await service.from("activities").delete().eq("id", act.id);
  if (error) {
    console.error(`failed to delete ${act.id}: ${error.message}`);
  } else {
    console.log(`deleted SHOW activity "${act.title}" (${act.id})`);
  }
}

console.log(`cleaned ${activities.length} SHOW activity(s) from Van Sales.`);
