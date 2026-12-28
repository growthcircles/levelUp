import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function loadEnv() {
  const out = {};
  const raw = readFileSync(join(APP_ROOT, ".env.local"), "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = loadEnv();
const svc = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const { data: enrolments } = await svc
  .from("enrolments")
  .select("id, programme_id, learner_id, status, cohort_id")
  .eq("status", "active");
console.log("Active enrolments:", JSON.stringify(enrolments, null, 2));

const { data: learners } = await svc
  .from("learners")
  .select("id, mobile_e164, full_name")
  .eq("mobile_e164", "+966501234567");
console.log("Learner:", JSON.stringify(learners, null, 2));