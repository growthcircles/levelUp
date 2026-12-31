/**
 * Seed LevelUp Onboard — "Hospitality Onboarding" (4-week new-joiner journey).
 *
 * Onboarding is a welcome-and-integration journey, not a quiz course: each
 * week has a TRY task, a weekly check-in reflection (stored in `reflections`
 * from the week page / hub) and the final week carries the first-100-days
 * capstone SHOW. There are no quiz questions.
 *
 * Creates the programme (4 weekly lessons, a TRY per week, the capstone at
 * the end of week 4), a standalone (forward) cohort and enrols Ahmed and
 * Fatima.
 *
 * Usage: node scripts/seed-onboard.mjs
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

const COURSE_NAME = "Hospitality Onboarding";

const WEEKS = [
  {
    lesson: "Welcome to the Team",
    topic: "Welcome to the Company",
    try: {
      title: "Tour Your Workplace and Meet Your Buddy",
      instructions:
        "Walk around your workplace — the front desk, dining area, kitchen pass and staff room. Meet your buddy or a teammate and ask where everything is.",
      issueOptions: [
        "Toured everything and met my buddy",
        "Toured, still need to meet my buddy",
        "Need help finding my way",
      ],
    },
  },
  {
    lesson: "Your Role & Your Week",
    topic: "What Success Looks Like",
    try: {
      title: "Check Your Rota and Set Up Your Station",
      instructions:
        "Find your rota for the coming week and note down your shifts. Then set up your station the way your buddy showed you.",
      issueOptions: [
        "Rota checked and station set up",
        "Rota checked, station not set up yet",
        "Not sure where to find my rota",
      ],
    },
  },
  {
    lesson: "The People Around You",
    topic: "Your Stakeholders",
    try: {
      title: "Introduce Yourself to One Colleague in Another Team",
      instructions:
        "Find someone who works in a different team — kitchen, housekeeping, maintenance or reception — and introduce yourself. Ask what their team does for guests.",
      issueOptions: [
        "Met a colleague from another team",
        "Not yet — I will do it this week",
        "Not sure who to approach",
      ],
    },
  },
  {
    lesson: "Your First 100 Days",
    topic: "Your First 100 Days",
    try: {
      title: "Write Your First 100 Days Goal",
      instructions:
        "Think of one thing you want to be great at in your first 100 days — guest service, speed or product knowledge. Write it down and share it with your manager at your next check-in.",
      issueOptions: [
        "Goal written and shared",
        "Goal written, not shared yet",
        "Need help choosing a goal",
      ],
    },
    capstone: {
      title: "Capstone — My First 100 Days Plan",
      instructions:
        "Take a photo of your first 100 days plan — your goal, the steps to get there and who will support you. Bring it to your check-in with your manager.",
      checklist: [
        "I wrote my first 100 days goal",
        "I listed the steps to reach my goal",
        "I know who will support me",
        "I shared my plan with my manager",
      ],
    },
  },
];

console.log("Seeding LevelUp Onboard — Hospitality Onboarding ...\n");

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
      "LevelUp Onboard: a 4-week new-joiner journey — the company and our values, your role and success measures, your stakeholders, and your first 100 days.",
    DailyChallenge_size: 4,
    length_days: 20,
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
}

// The weeks' activities: a TRY per week and the capstone SHOW at week 4.
for (let w = 0; w < WEEKS.length; w += 1) {
  const week = WEEKS[w];
  const activities = [
    {
      kind: "try",
      title: week.try.title,
      instructions: week.try.instructions,
      checklist: null,
      issueOptions: week.try.issueOptions ?? null,
    },
  ];
  if (week.capstone) {
    activities.push({
      kind: "show",
      title: week.capstone.title,
      instructions: week.capstone.instructions,
      checklist: week.capstone.checklist,
      issueOptions: null,
    });
  }
  for (const activity of activities) {
    const { error: aError } = await service.from("activities").insert({
      programme_id: programme.id,
      subtopic_id: topicIds[w],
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
  `lessons: ${WEEKS.length}, activities: ${WEEKS.length + 1} (4 TRY + 1 capstone), quiz questions: none (welcome journey)`,
);

await service
  .from("programmes")
  .update({ status: "published", version: 1 })
  .eq("id", programme.id);

// Onboard cohort: standalone = forward mode (the new-joiner journey from scratch).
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
console.log(`cohort: ${cohort.id} (standalone / forward)`);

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
    expected_days: 20,
    location_snapshot: location?.id ?? null,
  });
  if (eError) fail("insert enrolment", eError);
  console.log(`enrolled: ${learner.full_name} (${mobile})`);
}

console.log(
  "\nOnboard course seeded. Reload localhost /home — the LevelUp Onboard tile now opens it.",
);
