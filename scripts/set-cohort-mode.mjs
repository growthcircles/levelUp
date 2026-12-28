/**
 * Set a cohort's mode (forward vs rewind framing).
 *
 * Usage: node scripts/set-cohort-mode.mjs [programmeNameFragment] [standalone|reinforcement]
 * Defaults: merchandis / standalone
 * Lists every matching cohort before updating so the change is visible.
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

const fragment = (process.argv[2] ?? "merchandis").toLowerCase();
const mode = process.argv[3] === "reinforcement" ? "reinforcement" : "standalone";

const { data: programmes } = await service
  .from("programmes")
  .select("id, name")
  .ilike("name", `%${fragment}%`);

if (!programmes?.length) {
  console.error(`No programme matches "${fragment}".`);
  process.exit(1);
}

for (const p of programmes) {
  const { data: cohorts } = await service
    .from("cohorts")
    .select("id, mode, status, start_date")
    .eq("programme_id", p.id);
  console.log(`${p.name}: ${(cohorts ?? []).length} cohort(s)`);
  for (const c of cohorts ?? []) {
    console.log(`  ${c.id} mode=${c.mode} status=${c.status} starts=${c.start_date}`);
    const { error } = await service
      .from("cohorts")
      .update({ mode })
      .eq("id", c.id);
    if (error) console.error(`  update failed: ${error.message}`);
    else console.log(`  -> mode set to ${mode}`);
  }
}