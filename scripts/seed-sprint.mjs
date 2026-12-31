/**
 * Seed LevelUp Sprint — "Pharma Sales Launch" (image-only, 1 week).
 *
 * Creates the programme (1 lesson, 4 image topics, 4 questions each plus a
 * 5-question baseline check), a standalone cohort and enrols Ahmed and Fatima.
 * Run after seed-demo.mjs (it uses the same organisation and learners).
 *
 * Usage: node scripts/seed-sprint.mjs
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

function fail(step, error) {
  console.error(`\nFAILED at ${step}: ${error?.message ?? error}`);
  process.exit(1);
}

const COURSE_NAME = "Pharma Sales Launch";
const LESSON_NAME = "Launch Week — Relivon Rapid 650";
const TOPIC_NAMES = [
  "Meet Relivon Rapid 650",
  "Packs & Variants",
  "Displaying & Merchandising",
  "Competitors & Pricing",
];

const questionBank = JSON.parse(
  readFileSync(join(APP_ROOT, "scripts", "sprint-questions.json"), "utf8"),
);

function questionToRow(q, isAssessment = false) {
  const row = {
    stem: q.prompt,
    explanation:
      q.feedbackIncorrect ?? q.feedbackCorrect ?? "Answer as shown in the topic.",
    feedback_correct: q.feedbackCorrect ?? null,
    feedback_incorrect: q.feedbackIncorrect ?? null,
    is_assessment: isAssessment,
    difficulty: q.difficulty,
    teach_first: false,
    status: "published",
  };
  switch (q.type) {
    case "single_selection":
      row.question_type = "single_choice";
      row.options = q.options;
      row.correct_index = q.correct;
      row.body = { options: q.options };
      row.answer = { correctIndex: q.correct };
      break;
    case "multiple_selection":
      row.question_type = "multi_choice";
      row.options = null;
      row.correct_index = null;
      row.body = { options: q.options };
      row.answer = { correctIndices: q.correct };
      break;
    case "tap_fill_blank":
      row.question_type = "fill_blank";
      row.options = null;
      row.correct_index = null;
      row.body = {
        prompt: q.prompt.replace(/____/, "{{1}}"),
        accepted: [[q.correct]],
        choices: q.choices ?? null,
      };
      row.answer = { values: [q.correct] };
      break;
    case "reorder":
      row.question_type = "ordering";
      row.options = null;
      row.correct_index = null;
      row.body = { items: q.tiles };
      row.answer = { order: q.correct };
      break;
  }
  return row;
}

console.log("Seeding LevelUp Sprint — Pharma Sales Launch ...\n");

// Existing demo organisation + location + learners from seed-demo.mjs.
const { data: org } = await service
  .from("organisations")
  .select("id")
  .eq("name", "Gulf Retail Group")
  .maybeSingle();
if (!org) fail("find organisation", "run scripts/seed-demo.mjs first");

const { data: location } = await service
  .from("locations")
  .select("id")
  .eq("org_id", org.id)
  .eq("name", "Riyadh North")
  .maybeSingle();

const { data: existingProgramme } = await service
  .from("programmes")
  .select("id")
  .eq("name", COURSE_NAME)
  .maybeSingle();
if (existingProgramme) {
  console.log(
    `Programme "${COURSE_NAME}" already exists (${existingProgramme.id}) — nothing to do.`,
  );
  process.exit(0);
}

const { data: programme, error: pError } = await service
  .from("programmes")
  .insert({
    name: COURSE_NAME,
    description:
      "LevelUp Sprint: launch-ready on Relivon Rapid 650 — the product, its packs, how to display it and how it wins on price.",
    DailyChallenge_size: 4,
    length_days: 5,
    max_missions: 4,
    interval_profile: "short",
    probe_gap_days: 3,
    visibility: "shared",
    status: "draft",
    owner_org_id: org.id,
  })
  .select("id")
  .single();
if (pError) fail("insert programme", pError);
console.log(`programme: ${programme.id}`);

// One lesson for the week.
const { data: lesson, error: tError } = await service
  .from("topics")
  .insert({ programme_id: programme.id, name: LESSON_NAME, sort_order: 0 })
  .select("id")
  .single();
if (tError) fail("insert lesson", tError);

// Four topic screens (subtopics) under the lesson.
const subtopicIds = [];
for (const [index, name] of TOPIC_NAMES.entries()) {
  const { data: subtopic, error: sError } = await service
    .from("subtopics")
    .insert({ topic_id: lesson.id, name, sort_order: index })
    .select("id")
    .single();
  if (sError) fail("insert subtopic", sError);
  subtopicIds.push(subtopic.id);
}
console.log(`lesson: ${lesson.id}, topics: ${subtopicIds.length}`);

// Practice questions: 16 (4 per topic). The Sprint has no pre/post assessment.
let sortOrder = 0;

const perTopic = 4;
for (let i = 0; i < questionBank.practice.length; i++) {
  const q = questionBank.practice[i];
  const topicIndex = Math.min(subtopicIds.length - 1, Math.floor(i / perTopic));
  const { error } = await service.from("questions").insert({
    ...questionToRow(q),
    sort_order: sortOrder++,
    programme_id: programme.id,
    topic_id: lesson.id,
    subtopic_id: subtopicIds[topicIndex],
  });
  if (error) fail("insert practice question", error);
}
console.log(`questions: ${sortOrder} (${questionBank.practice.length} practice)`);

await service
  .from("programmes")
  .update({ status: "published", version: 1 })
  .eq("id", programme.id);

// One-week cohort (standalone = Forward): starts today, kept open for demos.
const today = new Date();
const end = new Date(today.getTime() + 30 * 86_400_000);
const iso = (d) => d.toISOString().slice(0, 10);

const { data: cohort, error: cError } = await service
  .from("cohorts")
  .insert({
    org_id: org.id,
    programme_id: programme.id,
    mode: "standalone",
    start_date: iso(today),
    end_date: iso(end),
    window_start: iso(today),
    window_end: iso(end),
    review_sample_rate: 0.25,
    status: "live",
  })
  .select("id")
  .single();
if (cError) fail("insert cohort", cError);
console.log(`cohort: ${cohort.id} (${iso(today)} to ${iso(end)})`);

// Enrol the demo learners.
for (const mobile of ["+966501234567", "+966501234568"]) {
  const { data: learner } = await service
    .from("learners")
    .select("id, full_name")
    .eq("mobile_e164", mobile)
    .is("released_at", null)
    .maybeSingle();
  if (!learner) {
    console.log(`learner ${mobile} not found — skipped`);
    continue;
  }
  const { error: eError } = await service.from("enrolments").insert({
    cohort_id: cohort.id,
    programme_id: programme.id,
    learner_id: learner.id,
    status: "active",
    calendar_days: [7, 1, 2, 3, 4],
    expected_days: 5,
    location_snapshot: location?.id ?? null,
  });
  if (eError) fail("insert enrolment", eError);
  console.log(`enrolled: ${learner.full_name} (${mobile})`);
}

console.log(
  "\nSprint course seeded. Reload localhost /home — the LevelUp Sprint tile now opens it.",
);
