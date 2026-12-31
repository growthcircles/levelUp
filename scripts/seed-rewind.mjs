/**
 * Seed LevelUp Rewind — "Warehouse Safety & PPE" (4-week retention journey).
 *
 * Creates the programme (4 weekly lessons, 4 questions each, a TRY and a SHOW
 * per week), a reinforcement cohort and enrols Ahmed and Fatima. Also retires
 * the legacy "Essentials of B2B Sales" enrolment on the demo instance.
 *
 * Usage: node scripts/seed-rewind.mjs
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

const COURSE_NAME = "Warehouse Safety & PPE";
const OLD_COURSE_NAME = "Essentials of B2B Sales";

const WEEKS = [
  {
    lesson: "PPE in the Warehouse",
    topic: "Wear the Right PPE",
    try: {
      title: "Check Your PPE Before Your Shift",
      instructions:
        "Before you start your next shift, check your hi-vis vest, safety boots and gloves. Make sure they fit well and are in good condition.",
      issueOptions: ["All good — PPE checked", "PPE worn or damaged", "PPE missing", "Other issue"],
    },
    show: {
      title: "Show Your PPE",
      instructions:
        "Take a clear photo of yourself wearing your full PPE at your station: hi-vis vest, safety boots and gloves. Do not photograph people without permission.",
      checklist: [
        "I am wearing my hi-vis vest",
        "I am wearing safety boots",
        "I am wearing the right gloves for the task",
        "I checked my PPE before starting work",
      ],
    },
  },
  {
    lesson: "Spotting Hazards",
    topic: "Spot and Report Hazards",
    try: {
      title: "Find and Report One Hazard",
      instructions:
        "Walk your aisle and look for spills, trip hazards, blocked walkways or damaged racking. Report one hazard to your supervisor.",
      issueOptions: ["No hazards found", "Spill or slip hazard", "Trip hazard", "Blocked walkway", "Damaged racking"],
    },
    show: {
      title: "Show the Hazard",
      instructions:
        "Take a photo of the hazard you found — before and after if it was fixed. Report it to your supervisor.",
      checklist: [
        "I walked my aisle and checked for hazards",
        "I reported the hazard",
        "The hazard is visible in the photo",
        "I fixed the hazard or reported it",
      ],
    },
  },
  {
    lesson: "Equipment & Emergency",
    topic: "Equipment & Emergency Ready",
    try: {
      title: "Find Your Nearest Exit and First-Aid Point",
      instructions:
        "Find your nearest fire exit and assembly point, and the nearest first-aid kit or point. Know the route from your workstation.",
      issueOptions: ["Found both", "Found exit only", "Found first-aid only", "Need help finding them"],
    },
    show: {
      title: "Show Emergency Ready",
      instructions:
        "Take a photo of your nearest fire exit or first-aid point, with a short note on the route from your station.",
      checklist: [
        "I know my nearest fire exit",
        "I know the assembly point",
        "I know where the first-aid point is",
        "I checked the route from my station",
      ],
    },
  },
  {
    lesson: "Safety Habits",
    topic: "Build Safety Habits",
    try: {
      title: "Report One Near-Miss",
      instructions:
        "Think about a near-miss you have seen at work — something that could have caused harm but did not. Report it to your supervisor.",
      issueOptions: ["Reported a near-miss", "No near-miss seen", "Not sure what counts as a near-miss"],
    },
    show: {
      title: "Show Your Safety Habit",
      instructions:
        "Write a short note on the safety habit you will keep up, and take a photo of your safety checklist or work area.",
      checklist: [
        "I reported a near-miss",
        "I know what to check every shift",
        "I know who to tell about a hazard",
        "I will keep these habits every shift",
      ],
    },
  },
];

const questionBank = JSON.parse(
  readFileSync(join(APP_ROOT, "scripts", "rewind-questions.json"), "utf8"),
);

function questionToRow(q) {
  return {
    stem: q.prompt,
    explanation: q.feedbackIncorrect ?? q.feedbackCorrect ?? "Answer as shown in the topic.",
    feedback_correct: q.feedbackCorrect ?? null,
    feedback_incorrect: q.feedbackIncorrect ?? null,
    is_assessment: false,
    difficulty: q.difficulty,
    teach_first: false,
    question_type: "single_choice",
    options: q.options,
    correct_index: q.correct,
    body: { options: q.options },
    answer: { correctIndex: q.correct },
    status: "published",
  };
}

console.log("Seeding LevelUp Rewind — Warehouse Safety & PPE ...\n");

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
      "LevelUp Rewind: a 4-week safety and PPE refresher journey after the warehouse induction — PPE, hazards, emergency readiness and safety habits.",
    DailyChallenge_size: 4,
    length_days: 10,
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

let sortOrder = 0;
let questionIndex = 0;
const topicIds = [];

for (const week of WEEKS) {
  const { data: lesson, error: lError } = await service
    .from("topics")
    .insert({
      programme_id: programme.id,
      name: week.lesson,
      sort_order: topicIds.length,
    })
    .select("id")
    .single();
  if (lError) fail("insert lesson", lError);

  const { data: topic, error: sError } = await service
    .from("subtopics")
    .insert({ topic_id: lesson.id, name: week.topic, sort_order: 0 })
    .select("id")
    .single();
  if (sError) fail("insert subtopic", sError);
  topicIds.push(topic.id);

  // Four questions for this week's topic.
  for (let i = 0; i < 4; i++) {
    const q = questionBank.practice[questionIndex++];
    if (!q) fail("question bank", `missing question ${questionIndex}`);
    const { error: qError } = await service.from("questions").insert({
      ...questionToRow(q),
      sort_order: sortOrder++,
      programme_id: programme.id,
      topic_id: lesson.id,
      subtopic_id: topic.id,
    });
    if (qError) fail("insert question", qError);
  }

  // The week's TRY and SHOW.
  for (const activity of [
    {
      kind: "try",
      title: week.try.title,
      instructions: week.try.instructions,
      checklist: null,
      issueOptions: week.try.issueOptions ?? null,
    },
    {
      kind: "show",
      title: week.show.title,
      instructions: week.show.instructions,
      checklist: week.show.checklist,
      issueOptions: null,
    },
  ]) {
    const { error: aError } = await service.from("activities").insert({
      programme_id: programme.id,
      subtopic_id: topic.id,
      kind: activity.kind,
      title: activity.title,
      instructions: activity.instructions,
      checklist: activity.checklist,
      issue_options: activity.issueOptions,
      status: "published",
    });
    if (aError) fail("insert activity", aError);
  }
}
console.log(
  `lessons: ${WEEKS.length}, questions: ${sortOrder}, activities: ${WEEKS.length * 2}`,
);

await service
  .from("programmes")
  .update({ status: "published", version: 1 })
  .eq("id", programme.id);

// Rewind cohort: mode 'reinforcement' is what makes this course LevelUp Rewind.
const today = new Date();
const end = new Date(today.getTime() + 30 * 86_400_000);
const iso = (d) => d.toISOString().slice(0, 10);

const { data: cohort, error: cError } = await service
  .from("cohorts")
  .insert({
    org_id: org.id,
    programme_id: programme.id,
    mode: "reinforcement",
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
console.log(`cohort: ${cohort.id} (rewind / reinforcement)`);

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
    expected_days: 10,
    location_snapshot: location?.id ?? null,
  });
  if (eError) fail("insert enrolment", eError);
  console.log(`enrolled: ${learner.full_name} (${mobile})`);
}

// Retire the legacy B2B Sales enrolment so the leaderboard dropdown only lists
// the current use-case courses (Forward, Rewind, Sprint).
const { data: oldProgramme } = await service
  .from("programmes")
  .select("id")
  .eq("name", OLD_COURSE_NAME)
  .maybeSingle();
if (oldProgramme) {
  const { error: wError } = await service
    .from("enrolments")
    .update({ status: "withdrawn" })
    .eq("programme_id", oldProgramme.id)
    .in("status", ["active", "paused"]);
  if (wError) fail("retire old enrolment", wError);
  console.log(`retired legacy enrolments on ${OLD_COURSE_NAME}`);
}

console.log(
  "\nRewind course seeded. Reload localhost /home — the LevelUp Rewind tile now opens it.",
);
