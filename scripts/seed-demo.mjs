/**
 * Seed a demo dataset so the app can be walked in a browser.
 *
 * Creates one admin, one organisation, one programme with topics, questions and
 * missions, one cohort, and two learners with working credentials.
 *
 * This is DEVELOPMENT data. It is not a claim flow, and the admin MFA value is a
 * placeholder that must be replaced by a real enrolment before production.
 *
 * Usage: node scripts/seed-demo.mjs
 * Prints the sign-in details at the end.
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

/** Create or reuse an auth user by email. */
async function ensureUser(email, password) {
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (!error && data.user) return data.user.id;

  // Already exists: find the id via the admin list endpoint.
  const { data: list, error: listError } = await service.auth.admin.listUsers();
  if (listError) fail("listUsers", listError);
  const found = list.users.find((u) => u.email === email);
  if (found) return found.id;
  fail("createUser", error);
}

const questionBankPath = join(APP_ROOT, "scripts", "shelf-space-questions.json");
const questionBank = JSON.parse(readFileSync(questionBankPath, "utf8"));

function questionToRow(q, isAssessment = false) {
  const row = {
    stem: q.prompt,
    explanation: q.feedbackIncorrect ?? q.feedbackCorrect ?? "Answer as shown in the subtopic lesson.",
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
    case "tap_fill_blank": {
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
    }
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

async function insertQuestion(q, programmeId, topicId, subtopicId, sortOrder, isAssessment = false) {
  const { data: question, error } = await service
    .from("questions")
    .insert({ ...questionToRow(q, isAssessment), sort_order: sortOrder, programme_id: programmeId, topic_id: topicId, subtopic_id: subtopicId })
    .select("id")
    .single();
  if (error) fail("insert question", error);
  return question;
}

const ADMIN_EMAIL = "owner@gameplan.test";
const ADMIN_PASSWORD = "levelup-admin-2026";
const LEARNER_PASSWORD = "levelup123";

console.log("Seeding demo data ...\n");

// ---------------------------------------------------------------- admin
const adminAuthId = await ensureUser(ADMIN_EMAIL, ADMIN_PASSWORD);
console.log(`admin auth user: ${adminAuthId}`);

const { data: existingAdmin } = await service
  .from("admins")
  .select("id")
  .eq("email", ADMIN_EMAIL)
  .maybeSingle();

let adminId = existingAdmin?.id;
if (!adminId) {
  const { data, error } = await service
    .from("admins")
    .insert({
      auth_user_id: adminAuthId,
      email: ADMIN_EMAIL,
      password_hash: "managed-by-supabase-auth",
      role: "super_admin",
      status: "active",
      // Placeholder. A real deployment must enrol TOTP before the account is
      // usable, because currentAdmin() refuses an admin without it.
      mfa_secret: "dev-placeholder-replace-with-real-mfa",
    })
    .select("id")
    .single();
  if (error) fail("insert admin", error);
  adminId = data.id;
} else {
  await service
    .from("admins")
    .update({ auth_user_id: adminAuthId, status: "active" })
    .eq("id", adminId);
}
console.log(`admin row: ${adminId}`);

// ----------------------------------------------------------- organisation
let { data: org } = await service
  .from("organisations")
  .select("id")
  .eq("name", "Gulf Retail Group")
  .maybeSingle();

if (!org) {
  const { data, error } = await service
    .from("organisations")
    .insert({
      name: "Gulf Retail Group",
      timezone: "Asia/Riyadh",
      week_start: 7,
      default_country: "SA",
      working_days: [7, 1, 2, 3, 4],
      contract_start: "2026-01-01",
      contract_end: "2026-12-31",
    })
    .select("id")
    .single();
  if (error) fail("insert organisation", error);
  org = data;
}
console.log(`organisation: ${org.id}`);

const { data: location, error: locError } = await service
  .from("locations")
  .upsert({ org_id: org.id, name: "Riyadh North" }, { onConflict: "org_id,name" })
  .select("id")
  .single();
if (locError) fail("insert location", locError);

await service
  .from("org_contacts")
  .upsert(
    {
      org_id: org.id,
      name: "Client Contact",
      email: "client@example.test",
      digest_frequency: "every_3_working_days",
    },
    { onConflict: "id" },
  );

await service.from("dpa_records").upsert(
  {
    org_id: org.id,
    signed_on: "2026-01-01",
    reference: "DPA-DEMO-001",
    covers_model_processing: true,
  },
  { onConflict: "id" },
);

// -------------------------------------------------------------- programme
let { data: programme } = await service
  .from("programmes")
  .select("id")
  .eq("name", "Essentials of Merchandising")
  .maybeSingle();

let topicIds = [];
let questionIds = [];

if (!programme) {
  const { data: created, error } = await service
    .from("programmes")
    .insert({
      name: "Essentials of Merchandising",
      description: "Managing Our Products, Managing Our Stocks, Managing Promotions, Managing Relationships.",
      DailyChallenge_size: 8,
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
  if (error) fail("insert programme", error);
  programme = created;

  const topicNames = [
    "Managing Our Products",
    "Managing Our Stocks",
    "Managing Promotions",
    "Managing Relationships",
  ];
  for (const [index, name] of topicNames.entries()) {
    const { data: topic, error: topicError } = await service
      .from("topics")
      .insert({ programme_id: programme.id, name, sort_order: index })
      .select("id")
      .single();
    if (topicError) fail("insert topic", topicError);
    topicIds.push(topic.id);
  }

  // Subtopics under the first lesson ("Managing Our Products").
  // Only "Protecting Our Shelf Space" is fully built; the others are placeholders.
  const subtopicNames = [
    "Protecting Our Shelf Space",
    "Fronting and Facing",
    "Winning Shopper Attention",
    "Keeping Our Shelves Shopper-Ready",
  ];
  const subtopicIds = [];
  for (const [index, name] of subtopicNames.entries()) {
    const { data: subtopic, error: subtopicError } = await service
      .from("subtopics")
      .insert({ topic_id: topicIds[0], name, sort_order: index })
      .select("id")
      .single();
    if (subtopicError) fail("insert subtopic", subtopicError);
    subtopicIds.push(subtopic.id);
  }

  // Baseline (5) and practice (25) questions, attached to the first subtopic.
  let sortOrder = 0;
  for (const q of questionBank.baseline) {
    await insertQuestion(q, programme.id, topicIds[0], subtopicIds[0], sortOrder++, true);
  }
  for (const q of questionBank.practice) {
    await insertQuestion(q, programme.id, topicIds[0], subtopicIds[0], sortOrder++);
  }


  // Activities (TRY and SHOW) for the first subtopic.
  const activities = [
    {
      title: "Check Our Shelf Space",
      instructions:
        "Find our milk or laban in the chiller. Check how much shelf space we should have. Compare this with the space we have now. If we have less space, speak to the floor supervisor and report it. Do not move other brands without permission.",
      kind: "try",
      checklist: null,
      issueOptions: [
        "No difference",
        "Less space than agreed",
        "Could not check the agreed space",
        "Other issue",
      ],
    },
    {
      title: "Show Our Shelf Space",
      instructions:
        "Check our dairy shelf and take one clear photo. Include our products and the neighbouring brands so our shelf space can be seen. Do not photograph people without permission.",
      kind: "show",
      checklist: [
        "I checked our agreed space",
        "I compared it with the actual space",
        "Our products are visible in the photo",
        "I reported any difference, if needed",
      ],
    },
  ];

  for (const [index, activity] of activities.entries()) {
    const { error: aError } = await service.from("activities").insert({
      programme_id: programme.id,
      subtopic_id: subtopicIds[0],
      kind: activity.kind,
      title: activity.title,
      instructions: activity.instructions,
      checklist: activity.checklist,
      issue_options: activity.issueOptions ?? null,
      status: "published",
    });
    if (aError) fail("insert activity", aError);
  }

  // Demo settings row.
  await service.from("demo_settings").upsert({
    id: 1,
    demo_mode: true,
    admin_only_controls_enabled: true,
    content_version: 1,
  });


  await service
    .from("programmes")
    .update({ status: "published", version: 1 })
    .eq("id", programme.id);
}

console.log(`programme: ${programme.id}`);

// ----------------------------------------------------------------- cohort
let { data: cohort } = await service
  .from("cohorts")
  .select("id, window_start, window_end")
  .eq("org_id", org.id)
  .eq("programme_id", programme.id)
  .maybeSingle();

const today = new Date();
// Start the cohort 1 day ago (so today is at least day 2, when missions open)
// and end it 30 days from now to keep it active during the demo
const start = new Date(today.getTime() - 1 * 86_400_000);
const end = new Date(today.getTime() + 30 * 86_400_000);
const iso = (d) => d.toISOString().slice(0, 10);

if (!cohort) {
  const { data, error } = await service
    .from("cohorts")
    .insert({
      org_id: org.id,
      programme_id: programme.id,
      mode: "standalone",
      start_date: iso(start),
      end_date: iso(end),
      window_start: iso(start),
      window_end: iso(end),
      review_sample_rate: 0.25,
      status: "live",
    })
    .select("id, window_start, window_end")
    .single();
  if (error) fail("insert cohort", error);
  cohort = data;
}
console.log(`cohort: ${cohort.id} (window ${cohort.window_start} to ${cohort.window_end})`);

// --------------------------------------------------------------- learners
const learners = [
  { mobile: "+966501234567", name: "Ahmed Al Rashid", display: "Ahmed A." },
  { mobile: "+966501234568", name: "Fatima Khan", display: "Fatima K." },
];

for (const learner of learners) {
  const email = `${learner.mobile.replace(/\D/g, "")}@learners.levelup.invalid`;
  const authId = await ensureUser(email, LEARNER_PASSWORD);

  const { data: existing } = await service
    .from("learners")
    .select("id")
    .eq("mobile_e164", learner.mobile)
    .is("released_at", null)
    .maybeSingle();

  let learnerId = existing?.id;
  if (!learnerId) {
    const { data, error } = await service
      .from("learners")
      .insert({
        org_id: org.id,
        mobile_e164: learner.mobile,
        full_name: learner.name,
        display_name: learner.display,
        status: "active",
        auth_user_id: authId,
        claimed_at: new Date().toISOString(),
        claim_code_used_at: new Date().toISOString(),
        primary_location_id: location.id,
        notify_window: "morning",
      })
      .select("id")
      .single();
    if (error) fail("insert learner", error);
    learnerId = data.id;
  } else {
    await service
      .from("learners")
      .update({ auth_user_id: authId, status: "active" })
      .eq("id", learnerId);
  }

  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("cohort_id", cohort.id)
    .eq("learner_id", learnerId)
    .maybeSingle();

  if (!enrolment) {
    const { error } = await service.from("enrolments").insert({
      cohort_id: cohort.id,
      programme_id: programme.id,
      learner_id: learnerId,
      status: "active",
      calendar_days: [7, 1, 2, 3, 4],
      expected_days: 10,
      location_snapshot: location.id,
    });
    if (error) fail("insert enrolment", error);
  }
  console.log(`learner: ${learner.name} (${learner.mobile}) -> ${learnerId}`);
}

// ------------------------------------------------- B2B Sales (Rewind demo)
// The second built course: "Essentials of B2B Sales", run in REWIND mode
// (cohort mode 'reinforcement'), so the learner is framed as refreshing
// training they have already attended. Same learners are enrolled on it.
const B2B_SALES_COURSE_NAME = "Essentials of B2B Sales";
const b2bSalesQuestionBank = JSON.parse(
  readFileSync(join(APP_ROOT, "scripts", "b2b-sales-questions.json"), "utf8"),
);

let { data: b2bProgramme } = await service
  .from("programmes")
  .select("id")
  .eq("name", B2B_SALES_COURSE_NAME)
  .maybeSingle();

let b2bTopicIds = [];

if (!b2bProgramme) {
  const { data: created, error } = await service
    .from("programmes")
    .insert({
      name: B2B_SALES_COURSE_NAME,
      description: "Find the right customers, understand their needs, present value, and close deals.",
      DailyChallenge_size: 8,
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
  if (error) fail("insert b2b-sales programme", error);
  b2bProgramme = created;

  const b2bTopicNames = [
    "Prospect & Qualify",
    "Discover Needs",
    "Present Solutions",
    "Handle Objections & Close",
  ];
  for (const [index, name] of b2bTopicNames.entries()) {
    const { data: topic, error: topicError } = await service
      .from("topics")
      .insert({ programme_id: b2bProgramme.id, name, sort_order: index })
      .select("id")
      .single();
    if (topicError) fail("insert b2b-sales topic", topicError);
    b2bTopicIds.push(topic.id);
  }

  // Subtopics: one per topic.
  const b2bSubtopicNames = [
    "Ideal Customer Profile & Qualification",      // Prospect & Qualify
    "Effective Discovery Questions",               // Discover Needs
    "Value-Based Presentation",                    // Present Solutions
    "Objections & Closing Techniques",             // Handle Objections & Close
  ];
  const b2bSubtopicIds = [];
  for (const [index, name] of b2bSubtopicNames.entries()) {
    const { data: subtopic, error: subtopicError } = await service
      .from("subtopics")
      .insert({ topic_id: b2bTopicIds[index], name, sort_order: 0 })
      .select("id")
      .single();
    if (subtopicError) fail("insert b2b-sales subtopic", subtopicError);
    b2bSubtopicIds.push(subtopic.id);
  }

  // Distribute baseline (5) and practice (5) questions across all 4 subtopics.
  // Each subtopic gets ~2-3 questions.
  let b2bSortOrder = 0;
  const allQuestions = [
    ...b2bSalesQuestionBank.baseline,
    ...b2bSalesQuestionBank.practice,
  ];
  for (let i = 0; i < allQuestions.length; i++) {
    const subtopicIndex = i % b2bSubtopicIds.length;
    await insertQuestion(
      allQuestions[i],
      b2bProgramme.id,
      b2bTopicIds[subtopicIndex],
      b2bSubtopicIds[subtopicIndex],
      b2bSortOrder++
    );
  }

  // Activities (TRY only) for the first subtopic.
  // Rewind has no SHOW — only TRY practice activities.
  const b2bActivities = [
    {
      title: "Practice Your Discovery",
      instructions:
        "Write 5 discovery questions for your next prospect call. Make them open and specific to their role and industry. Practice asking them with a colleague.",
      kind: "try",
      checklist: null,
    },
  ];

  for (const activity of b2bActivities) {
    const { error: aError } = await service.from("activities").insert({
      programme_id: b2bProgramme.id,
      subtopic_id: b2bSubtopicIds[0],
      kind: activity.kind,
      title: activity.title,
      instructions: activity.instructions,
      checklist: activity.checklist,
      status: "published",
    });
    if (aError) fail("insert b2b-sales activity", aError);
  }

  await service
    .from("programmes")
    .update({ status: "published", version: 1 })
    .eq("id", b2bProgramme.id);
}

console.log(`b2b-sales programme: ${b2bProgramme.id}`);

// Rewind cohort: mode 'reinforcement' is what makes this course Rewind.
let { data: b2bCohort } = await service
  .from("cohorts")
  .select("id, window_start, window_end")
  .eq("org_id", org.id)
  .eq("programme_id", b2bProgramme.id)
  .maybeSingle();

if (!b2bCohort) {
  const { data, error } = await service
    .from("cohorts")
    .insert({
      org_id: org.id,
      programme_id: b2bProgramme.id,
      mode: "reinforcement",
      start_date: iso(start),
      end_date: iso(end),
      window_start: iso(start),
      window_end: iso(end),
      review_sample_rate: 0.25,
      status: "live",
    })
    .select("id, window_start, window_end")
    .single();
  if (error) fail("insert b2b-sales cohort", error);
  b2bCohort = data;
}
console.log(`b2b-sales cohort: ${b2bCohort.id} (rewind / reinforcement)`);

// Enrol the same learners on the rewind course.
for (const learner of learners) {
  const { data: existing } = await service
    .from("learners")
    .select("id")
    .eq("mobile_e164", learner.mobile)
    .is("released_at", null)
    .maybeSingle();
  if (!existing) continue;

  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("cohort_id", b2bCohort.id)
    .eq("learner_id", existing.id)
    .maybeSingle();

  if (!enrolment) {
    const { error } = await service.from("enrolments").insert({
      cohort_id: b2bCohort.id,
      programme_id: b2bProgramme.id,
      learner_id: existing.id,
      status: "active",
      calendar_days: [7, 1, 2, 3, 4],
      expected_days: 10,
      location_snapshot: location.id,
    });
    if (error) fail("insert b2b-sales enrolment", error);
  }
  console.log(`b2b-sales learner: ${learner.name} enrolled`);
}

console.log(`
------------------------------------------------------------------
Sign in at http://localhost:3000

ADMIN
  URL      http://localhost:3000/admin
  email    ${ADMIN_EMAIL}
  password ${ADMIN_PASSWORD}

LEARNER
  URL      http://localhost:3000/login
  mobile   0501234567   (or +966501234567)
  password ${LEARNER_PASSWORD}

Note: the admin uses a placeholder MFA value. Before production, a real
TOTP enrolment is required, because currentAdmin() refuses an admin that
has no MFA secret.
------------------------------------------------------------------
`);