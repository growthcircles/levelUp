/** Probe the demo learner's live state: attempts, challenges, cohort mode. */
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
if (!learner) { console.error("no learner"); process.exit(1); }
console.log(`Learner: ${learner.full_name} (${learner.id})`);

const { count: attemptCount } = await service
  .from("attempts")
  .select("id", { count: "exact", head: true })
  .eq("learner_id", learner.id);
console.log(`Attempts total: ${attemptCount}`);

const { data: challenges } = await service
  .from("DailyChallenges")
  .select("id, local_date, status, is_baseline, programme_id")
  .eq("learner_id", learner.id)
  .order("local_date", { ascending: false })
  .limit(10);
console.log("Recent challenges:");
for (const c of challenges ?? []) {
  console.log(`  ${c.local_date} | ${c.status} | baseline=${c.is_baseline} | prog=${c.programme_id}`);
}

const { data: enrolments } = await service
  .from("enrolments")
  .select("id, programme_id, status, cohort:cohorts(id, mode, status, start_date)")
  .eq("learner_id", learner.id);
console.log("Enrolments:");
for (const e of enrolments ?? []) {
  console.log(`  prog=${e.programme_id} status=${e.status} cohort=${JSON.stringify(e.cohort)}`);
}