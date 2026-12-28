/**
 * Smoke test against the real Supabase project.
 *
 * Proves three things that could not be proven before today:
 *   1. The service key can read the tables the migrations created.
 *   2. The publishable key is refused question rows, which is the isolation
 *      rule behind AC-12.
 *   3. The publishable key is refused learner rows, which is 3.3.1.
 *
 * It seeds one organisation, one programme and one learner so the checks have
 * something to read, and reports what it created so the rows can be removed.
 *
 * Usage: node scripts/smoke-test.mjs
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
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (value) out[key] = value;
  }
  return out;
}

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = env.SUPABASE_SECRET_KEY;

if (!url || !publishable || !secret) {
  console.error("Missing Supabase keys in .env.local");
  process.exit(1);
}

const service = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anon = createClient(url, publishable, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

// ---- 1. the service key can read the schema
const { count: tableCount, error: countError } = await service
  .from("badges")
  .select("code", { count: "exact", head: true });
check(
  "service key reads the badge catalogue",
  !countError && tableCount === 8,
  countError ? countError.message : `${tableCount} badges`,
);

// ---- 2. seed a minimal graph
const stamp = Date.now();
const { data: org, error: orgError } = await service
  .from("organisations")
  .insert({
    name: `Smoke Org ${stamp}`,
    timezone: "Asia/Riyadh",
    week_start: 7,
    default_country: "SA",
    working_days: [7, 1, 2, 3, 4],
    contract_start: "2026-01-01",
    contract_end: "2027-01-01",
  })
  .select("id")
  .single();
check("service key can insert an organisation", !orgError, orgError?.message);

const { data: programme, error: progError } = await service
  .from("programmes")
  .insert({
    name: `Smoke Programme ${stamp}`,
    Daily Challenge_size: 8,
    length_days: 10,
    max_missions: 3,
    status: "published",
  })
  .select("id")
  .single();
check("service key can insert a programme", !progError, progError?.message);

let topicId = null;
let questionId = null;
if (programme) {
  const { data: topic, error: topicError } = await service
    .from("topics")
    .insert({ programme_id: programme.id, name: "Smoke Topic" })
    .select("id")
    .single();
  check("service key can insert a topic", !topicError, topicError?.message);
  topicId = topic?.id ?? null;

  if (topic) {
    const { data: question, error: qError } = await service
      .from("questions")
      .insert({
        programme_id: programme.id,
        topic_id: topic.id,
        stem: "Smoke question?",
        options: ["Right", "Wrong", "Other"],
        correct_index: 0,
        explanation: "Because.",
        difficulty: 1,
        status: "published",
      })
      .select("id")
      .single();
    check("service key can insert a question", !qError, qError?.message);
    questionId = question?.id ?? null;
  }
}

const { data: learner, error: learnerError } = org
  ? await service
      .from("learners")
      .insert({
        org_id: org.id,
        mobile_e164: `+9665${String(stamp).slice(-8)}`,
        full_name: "Smoke Learner",
        status: "active",
      })
      .select("id")
      .single()
  : { data: null, error: { message: "no org" } };
check("service key can insert a learner", !learnerError, learnerError?.message);

// ---- 3. the publishable key must be refused protected rows
const { data: anonQuestions, error: anonQError } = await anon
  .from("questions")
  .select("id");
check(
  "publishable key cannot read questions (AC-12)",
  !anonQError && (anonQuestions?.length ?? 0) === 0,
  anonQError ? anonQError.message : `${anonQuestions?.length ?? 0} rows visible`,
);

const { data: anonLearners } = await anon.from("learners").select("id");
check(
  "publishable key cannot read learner records (3.3.1)",
  (anonLearners?.length ?? 0) === 0,
  `${anonLearners?.length ?? 0} rows visible`,
);

const { data: anonProgrammes } = await anon.from("programmes").select("id");
check(
  "publishable key cannot read programmes (3.3.2)",
  (anonProgrammes?.length ?? 0) === 0,
  `${anonProgrammes?.length ?? 0} rows visible`,
);

// ---- 4. clean up everything created
if (learner) await service.from("learners").delete().eq("id", learner.id);
if (questionId) await service.from("questions").delete().eq("id", questionId);
if (topicId) await service.from("topics").delete().eq("id", topicId);
if (programme) await service.from("programmes").delete().eq("id", programme.id);
if (org) await service.from("organisations").delete().eq("id", org.id);

const { count: remaining } = await service
  .from("organisations")
  .select("id", { count: "exact", head: true })
  .like("name", `Smoke Org ${stamp}%`);
check("cleanup removed the seeded rows", (remaining ?? 0) === 0);

const failed = results.filter((r) => !r.ok);
console.log(
  `\n${results.length - failed.length} of ${results.length} checks passed.`,
);
process.exit(failed.length === 0 ? 0 : 1);