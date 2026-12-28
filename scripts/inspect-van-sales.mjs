/**
 * Inspect the seeded demo data to verify the Van Sales (Rewind) programme
 * holds van-sales content, not merchandising content.
 *
 * Usage: node scripts/inspect-van-sales.mjs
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

const { data: programmes, error: pErr } = await service
  .from("programmes")
  .select("id, name")
  .order("created_at", { ascending: true });
if (pErr) {
  console.error("programmes query failed:", pErr.message);
  process.exit(1);
}

for (const p of programmes ?? []) {
  console.log(`\n=== ${p.name} (${p.id}) ===`);

  const { data: topics } = await service
    .from("topics")
    .select("id, name, sort_order")
    .eq("programme_id", p.id)
    .order("sort_order");
  console.log("topics:", (topics ?? []).map((t) => `${t.sort_order}:${t.name}`).join(", "));

  const { data: subtopics } = await service
    .from("subtopics")
    .select("id, name, topic:topics(name)")
    .in("topic_id", (topics ?? []).map((t) => t.id))
    .order("sort_order");
  console.log("subtopics:", (subtopics ?? []).map((s) => s.name).join(", "));

  const { data: questions } = await service
    .from("questions")
    .select("id, stem, status")
    .eq("programme_id", p.id)
    .order("sort_order");
  console.log(`questions (${questions?.length ?? 0}):`);
  for (const q of questions ?? []) {
    console.log(`  - [${q.status}] ${q.stem}`);
  }

  const { data: activities } = await service
    .from("activities")
    .select("id, kind, title")
    .eq("programme_id", p.id);
  console.log("activities:", (activities ?? []).map((a) => `${a.kind}:${a.title}`).join(", "));

  const { data: cohorts } = await service
    .from("cohorts")
    .select("id, mode, status")
    .eq("programme_id", p.id);
  console.log("cohorts:", (cohorts ?? []).map((c) => `${c.mode}/${c.status}`).join(", "));
}
