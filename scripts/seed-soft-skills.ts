/**
 * Generate three soft skills courses from source notes.
 *
 * This is a real run of the real pipeline: the notes below are the "document", the
 * model proposes topics and questions, every item is validated and citation checked,
 * and the result is stored the way the product stores it:
 *
 *   - the source document and its text
 *   - one generation job with token counts
 *   - every surviving item in generation_items, pending review
 *   - single choice items also written into questions, because the learner app can
 *     only serve that type today. The other types wait in the review queue.
 *
 * Run with:
 *   node --experimental-strip-types scripts/seed-soft-skills.ts
 */

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

import { buildCourse, type GenerateText } from "../src/lib/ai/course-builder.ts";
import { generateJson, geminiModel, isConfigured } from "../src/lib/ai/gemini.ts";

function loadEnv(): Record<string, string> {
  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  try {
    for (const line of readFileSync(".env.local", "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z_0-9]+)\s*=(.*)$/);
      if (m) env[m[1]!] = m[2]!.trim().replace(/^"|"$/g, "");
    }
  } catch {
    // Env may already be set.
  }
  return env;
}

const env = loadEnv();
for (const [key, value] of Object.entries(env)) {
  if (value !== undefined) process.env[key] = value;
}

const service = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL!,
  env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false } },
);

if (!isConfigured()) {
  console.error("No GOOGLE_API_KEY. Nothing can be generated.");
  process.exit(1);
}

const TYPES = ["single_choice", "fill_blank"] as const;
const QUESTIONS_PER_TOPIC = 3;
const TOPIC_COUNT = 3;

interface CourseSpec {
  name: string;
  description: string;
  learner: { mobile: string; name: string };
  missions: Array<{
    title: string;
    brief: string;
    why: string;
    doneCriteria: string;
  }>;
  notes: string;
}

const COURSES: CourseSpec[] = [
  {
    name: "Emotional Intelligence at Work",
    description:
      "Three everyday skills: noticing your own state, reading other people, and staying steady under pressure.",
    learner: { mobile: "+966501234580", name: "Noura Al Harbi" },
    missions: [
      {
        title: "Name one feeling at work",
        brief:
          "Twice today, pause and name what you are feeling and what caused it.",
        why: "Naming a feeling reduces its hold on your next decision.",
        doneCriteria: "The caption describes both moments and what you noticed.",
      },
      {
        title: "One pause before replying",
        brief:
          "In one difficult conversation, take three seconds before you answer.",
        why: "A short pause turns a reaction into a response.",
        doneCriteria: "The caption describes the conversation and what changed.",
      },
    ],
    notes: `Emotional intelligence is the ability to notice feelings in yourself and in other people, and to use that information to choose what you do next. It is a skill, not a personality trait, so it improves with practice.

Self awareness means noticing your own state before it decides for you. When you feel your shoulders rise, your voice speed up, or your jaw tighten, that is information. Naming the feeling, for example "I am frustrated because the delivery was late", reduces its grip and gives you a choice about what happens next. People who can name what they feel are less likely to snap at a colleague and more likely to ask for what they need.

Self regulation means managing your response rather than suppressing the feeling. Suppressing it usually makes it leak out later in a worse place. Three useful steps are: notice the feeling, take one slow breath, then choose one small action. A short pause of three seconds before replying is often enough to turn a reaction into a response. It also helps to know your own triggers, such as being interrupted or being blamed in front of others, so you can prepare for them.

Empathy means trying to understand someone else's state before you judge their behaviour. A useful habit is to ask a question before offering an opinion. "What happened before that?" often reveals a reason you could not see. Empathy does not mean agreeing with everyone. It means you understand the situation well enough to respond sensibly.

Social skills are the practical side: reading the room, choosing timing, and saying difficult things clearly and kindly. Timing matters. A difficult message delivered when someone is tired or in front of others lands badly even when the words are right.`,
  },
  {
    name: "Communication That Lands",
    description:
      "Saying things clearly, checking they were understood, and handling conversations that could go wrong.",
    learner: { mobile: "+966501234581", name: "Yousef Al Qahtani" },
    missions: [
      {
        title: "Close the loop once",
        brief:
          "After one instruction today, ask the person to repeat back what they will do.",
        why: "Repeating back catches misunderstanding while it is still cheap to fix.",
        doneCriteria: "The caption records what was misunderstood or confirmed.",
      },
      {
        title: "Cut one message in half",
        brief: "Take one message you would normally send and make it half as long.",
        why: "Short messages get read and get acted on.",
        doneCriteria: "The caption includes the original and the shorter version.",
      },
    ],
    notes: `Most communication problems at work are not about unwilling people. They are about messages that were never clear in the first place. Three habits prevent most of them.

Be specific. A vague instruction creates work you have to redo. "Tidy the back room" could mean anything. "Move the empty crates to the yard and stack the new delivery on the blue shelf by four" cannot be misunderstood. Specific means who, what, where and when. If you cannot say those four, the instruction is not ready to send.

Close the loop. Sending a message is not the same as being understood. A simple habit is to ask the person to repeat back what they will do. That is not an insult, it is a check. The person repeating back also remembers better. In busy places, most errors come from a message that everyone thought was clear.

Choose the channel. A short update belongs in a message. Anything with strong feeling, bad news, or a decision belongs in a conversation, face to face or on a call. Writing a difficult message invites a reply you cannot see the face of, and it leaves a record that outlasts the problem. If you would not say it in the same room, do not send it in writing.

Listen to understand, not to reply. While the other person is talking, most people are preparing their answer. You can hear the difference: understanding shows in the follow up question, and replying shows in the sudden change of subject. One good question is worth more than three good points.

Be clear about the ask. If you need something, say what and by when. A message that ends with "let me know" usually ends in nothing. "Can you send me the delivery sheet by three today?" gives one clear action.`,
  },
  {
    name: "Giving Feedback Well",
    description:
      "Correcting work without damaging the person, and making praise do its job.",
    learner: { mobile: "+966501234582", name: "Lina Al Otaibi" },
    missions: [
      {
        title: "Praise one specific thing",
        brief:
          "Tell one person exactly what they did well and why it mattered.",
        why: "Specific praise tells people what to repeat.",
        doneCriteria: "The caption says who, what, and the effect it had.",
      },
      {
        title: "Correct the work, not the person",
        brief:
          "In one correction today, describe the work and the next step, not the person's character.",
        why: "People can change what they did, not who they are.",
        doneCriteria: "The caption gives the words you used.",
      },
    ],
    notes: `Feedback is information about the gap between what happened and what was needed. It is a tool for changing work, not a judgement of a person. Two things decide whether it helps: timing and wording.

Give it soon and in private. Feedback delivered a week later is history, not coaching. Correction in front of colleagues costs you trust and teaches the others to hide mistakes. If the matter is serious, deal with it immediately and privately.

Describe behaviour, not character. "You are careless" is a label, and labels are argued with. "Three labels were missing prices this morning" is a fact, and facts can be fixed. Say what you saw, what it caused, and what you need instead. This keeps the conversation about the work, which is the only part you can change together.

Ask before you tell. A short question at the start gives the other person room to think: "How do you think this morning went?" They often name the problem themselves, which means they already know and only need help with the fix. Telling someone what they already know is a waste of their patience.

Be clear about the next step. Feedback that ends in a feeling is incomplete. End with one action and a time: "Tomorrow, check every label against the sheet before opening." One action is enough. A list of five changes gets none of them done.

Praise needs detail too. "Good job" is pleasant but useless, because it does not say what to repeat. "You noticed the short date on the dairy case before it hit the shelf, which stopped a complaint" tells the person exactly what to keep doing. Specific praise is also heard as honest, because it shows you were watching.

Take feedback without defending. When someone corrects you, the first useful sentence is a question, not a reason. "What did you see?" keeps the conversation open and usually shortens it.`,
  },
];

const generate: GenerateText = async (prompt, schema) => {
  // The free tier allows a small number of requests a minute, so pace them.
  await new Promise((resolve) => setTimeout(resolve, Number(process.env.SEED_DELAY_MS ?? "4500")));
  const outcome = await generateJson<unknown>({ prompt, schema });
  if (!outcome.ok) return { ok: false, reason: outcome.reason };
  return {
    ok: true,
    data: outcome.result.data,
    promptTokens: outcome.result.promptTokens,
    outputTokens: outcome.result.outputTokens,
  };
};

/** Org and admin that own the content. */
async function findOrg(): Promise<{ orgId: string; adminId: string | null }> {
  const { data: admin } = await service
    .from("admins")
    .select("id, org_id")
    .limit(1)
    .maybeSingle();
  if (admin?.org_id) return { orgId: admin.org_id as string, adminId: admin.id as string };
  const { data: org } = await service.from("organisations").select("id").limit(1).maybeSingle();
  if (!org) throw new Error("No organisation found. Run the demo seed first.");
  return { orgId: org.id as string, adminId: null };
}

/**
 * Ensure the auth user exists and return its id, which the learner row links to.
 * The session resolver matches learners.auth_user_id to the authenticated user, so
 * a learner without this link can never be recognised past sign in.
 */
async function ensureAuthUser(email: string): Promise<string> {
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: "shelf-check-2026",
    email_confirm: true,
  });
  if (!error && data.user) return data.user.id;

  const { data: list } = await service.auth.admin.listUsers();
  const found = list?.users.find((u) => u.email === email);
  if (found) return found.id;

  throw new Error(`Could not create ${email}: ${error?.message ?? "unknown"}`);
}

function syntheticEmail(mobile: string): string {
  return `${mobile.replace(/[^0-9]/g, "")}@learners.levelup.test`;
}

async function seedCourse(spec: CourseSpec, orgId: string, adminId: string | null) {
  console.log(`\n=== ${spec.name} ===`);

  // ------------------------------------------------------------ programme
  const { data: existing } = await service
    .from("programmes")
    .select("id")
    .eq("name", spec.name)
    .maybeSingle();

  let programmeId = existing?.id as string | undefined;
  if (!programmeId) {
    const { data, error } = await service
      .from("programmes")
      .insert({
        owner_org_id: orgId,
        name: spec.name,
        description: spec.description,
        daily_challenge_size: 8,
        length_days: 10,
        max_missions: 3,
        interval_profile: "short",
        probe_gap_days: 3,
        status: "draft",
        version: 1,
      })
      .select("id")
      .single();
    if (error) throw new Error(`programme: ${error.message}`);
    programmeId = data.id as string;
  }
  console.log(`  programme ${programmeId}`);

  // ------------------------------------------------------------ generation
  const result = await buildCourse({
    sourceText: spec.notes,
    programmeName: spec.name,
    topicCount: TOPIC_COUNT,
    questionsPerTopic: QUESTIONS_PER_TOPIC,
    // Enough single choice to fill a Daily Challenge of eight, plus a few of the other type.
    countByType: { single_choice: 3, fill_blank: 1 },
    types: [...TYPES],
    generate,
  });

  console.log(
    `  topics ${result.topics.length}, items ${result.items.length}, rejected ${result.rejected.length}`,
  );
  for (const r of result.rejected.slice(0, 4)) {
    console.log(`    rejected: ${r.reason.slice(0, 90)}`);
  }
  if (!result.ok) {
    console.log("  nothing usable, skipping");
    return { programmeId, accepted: 0, pending: 0 };
  }

  // ------------------------------------------------------------ source doc
  const { data: existingDoc } = await service
    .from("source_documents")
    .select("id")
    .eq("programme_id", programmeId)
    .eq("filename", `${spec.name}.txt`)
    .maybeSingle();

  let docId = existingDoc?.id as string | undefined;
  if (!docId) {
    const { data: doc, error: docError } = await service
      .from("source_documents")
      .insert({
        org_id: orgId,
        programme_id: programmeId,
        filename: `${spec.name}.txt`,
        mime_type: "text/plain",
        byte_size: Buffer.byteLength(spec.notes, "utf8"),
        page_count: null,
        char_count: spec.notes.length,
        text: spec.notes,
        uploaded_by: adminId,
      })
      .select("id")
      .single();
    if (docError) throw new Error(`source document: ${docError.message}`);
    docId = doc.id as string;
  }

  // ------------------------------------------------------------------ job
  const { data: job, error: jobError } = await service
    .from("generation_jobs")
    .insert({
      source_document_id: docId,
      programme_id: programmeId,
      org_id: orgId,
      status: "succeeded",
      model: geminiModel(),
      requested_topics: TOPIC_COUNT,
      requested_per_topic: QUESTIONS_PER_TOPIC,
      prompt_tokens: result.promptTokens,
      output_tokens: result.outputTokens,
      created_by: adminId,
      finished_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (jobError) throw new Error(`generation job: ${jobError.message}`);

  // ---------------------------------------------------------------- topics
  const topicIdByTitle = new Map<string, string>();
  let order = 0;
  for (const topic of result.topics) {
    const { data: found } = await service
      .from("topics")
      .select("id")
      .eq("programme_id", programmeId)
      .eq("name", topic.title)
      .maybeSingle();

    if (found?.id) {
      topicIdByTitle.set(topic.title, found.id as string);
      order += 1;
      continue;
    }

    const { data, error } = await service
      .from("topics")
      .insert({ programme_id: programmeId, name: topic.title, sort_order: order })
      .select("id")
      .single();
    if (error) throw new Error(`topic: ${error.message}`);
    topicIdByTitle.set(topic.title, data.id as string);
    order += 1;
  }
  console.log(`  topics stored: ${topicIdByTitle.size}`);

  // ------------------------------------------------------- items into store
  let pending = 0;
  let accepted = 0;

  for (const item of result.items) {
    const topicId = topicIdByTitle.get(item.topicTitle);
    if (!topicId) continue;

    // Re-running the seed must not duplicate questions.
    const { data: already } = await service
      .from("questions")
      .select("id")
      .eq("programme_id", programmeId)
      .eq("stem", item.stem)
      .maybeSingle();
    if (already) continue;

    let questionId: string | null = null;

    // Only single choice is servable by the learner app today, so only that type
    // becomes a live question. The rest wait in the review queue.
    if (item.type === "single_choice") {
      const body = item.body as { options: string[] };
      const answer = item.answer as { correctIndex: number };
      const { data, error } = await service
        .from("questions")
        .insert({
          programme_id: programmeId,
          topic_id: topicId,
          stem: item.stem,
          question_type: "single_choice",
          body,
          answer,
          options: body.options,
          correct_index: answer.correctIndex,
          explanation: item.explanation,
          teachback: item.teachback,
          difficulty: item.difficulty,
          status: "published",
        })
        .select("id")
        .single();
      if (error) throw new Error(`question: ${error.message}`);
      questionId = data.id as string;
      accepted += 1;
    } else {
      pending += 1;
    }

    await service.from("generation_items").insert({
      job_id: job.id,
      question_type: item.type,
      topic_title: item.topicTitle,
      stem: item.stem,
      body: item.body,
      answer: item.answer,
      explanation: item.explanation,
      teachback: item.teachback,
      difficulty: item.difficulty,
      citation: item.citation,
      status: questionId ? "accepted" : "pending",
      question_id: questionId,
      reviewed_at: questionId ? new Date().toISOString() : null,
    });
  }

  // -------------------------------------------------------------- missions
  for (const [i, mission] of spec.missions.entries()) {
    const { data: found } = await service
      .from("missions")
      .select("id")
      .eq("programme_id", programmeId)
      .eq("title", mission.title)
      .maybeSingle();
    if (found) continue;

    const { error } = await service.from("missions").insert({
      programme_id: programmeId,
      topic_id: [...topicIdByTitle.values()][i % topicIdByTitle.size] ?? null,
      title: mission.title,
      brief: mission.brief,
      why: mission.why,
      done_criteria: mission.doneCriteria,
      evidence_type: "text_only",
      caption_min_chars: 20,
      suggested_minutes: 15,
      window_hours: 72,
      mission_type: "practice",
      sort_order: i,
      status: "published",
    });
    if (error) throw new Error(`mission: ${error.message}`);
  }

  await service
    .from("programmes")
    .update({ status: "published", version: 1 })
    .eq("id", programmeId);

  // ------------------------------------------------------- cohort, learner
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const start = new Date(today.getTime() - 2 * 86_400_000);
  const end = new Date(today.getTime() + 30 * 86_400_000);

  let { data: cohort } = await service
    .from("cohorts")
    .select("id")
    .eq("programme_id", programmeId)
    .maybeSingle();

  if (!cohort) {
    const { data, error } = await service
      .from("cohorts")
      .insert({
        org_id: orgId,
        programme_id: programmeId,
        mode: "reinforcement",
        start_date: iso(start),
        end_date: iso(end),
        window_start: iso(start),
        window_end: iso(end),
        review_sample_rate: 0.25,
        status: "live",
      })
      .select("id")
      .single();
    if (error) throw new Error(`cohort: ${error.message}`);
    cohort = data;
  }

  const email = syntheticEmail(spec.learner.mobile);
  const authUserId = await ensureAuthUser(email);

  let { data: learner } = await service
    .from("learners")
    .select("id")
    .eq("mobile_e164", spec.learner.mobile)
    .is("released_at", null)
    .maybeSingle();

  if (!learner) {
    const { data, error } = await service
      .from("learners")
      .insert({
        org_id: orgId,
        mobile_e164: spec.learner.mobile,
        full_name: spec.learner.name,
        email,
        auth_user_id: authUserId,
        status: "active",
        claimed_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) throw new Error(`learner: ${error.message}`);
    learner = data;
  } else {
    // The learner may predate this link (as the first seed did). Without it the
    // session resolver cannot find them, so sign in would never work.
    const { error: linkError } = await service
      .from("learners")
      .update({ auth_user_id: authUserId })
      .eq("id", learner.id);
    if (linkError) throw new Error(`learner link: ${linkError.message}`);
  }

  const { data: enrolment } = await service
    .from("enrolments")
    .select("id")
    .eq("learner_id", learner!.id)
    .eq("cohort_id", cohort!.id)
    .maybeSingle();

  if (!enrolment) {
    const { error } = await service.from("enrolments").insert({
      learner_id: learner!.id,
      cohort_id: cohort!.id,
      programme_id: programmeId,
      status: "active",
    });
    if (error) throw new Error(`enrolment: ${error.message}`);
  }

  console.log(`  learner ${spec.learner.mobile} / shelf-check-2026`);
  return { programmeId, accepted, pending };
}

const { orgId, adminId } = await findOrg();
console.log(`org ${orgId}`);

// Optional filter, so a run can be repeated for one course without paying for the
// others again: --only=Feedback
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? onlyArg.split("=")[1]!.toLowerCase() : null;

const summary: Array<{ name: string; accepted: number; pending: number }> = [];
for (const course of COURSES) {
  if (only && !course.name.toLowerCase().includes(only)) continue;
  const r = await seedCourse(course, orgId, adminId);
  summary.push({ name: course.name, accepted: r.accepted, pending: r.pending });
}

console.log("\n=== summary ===");
for (const row of summary) {
  console.log(`  ${row.name}: ${row.accepted} live questions, ${row.pending} awaiting review`);
}




