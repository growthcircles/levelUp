/**
 * Sync the Essentials of Merchandising demo questions with
 * scripts/shelf-space-questions.json.
 *
 * The current demo database was seeded before migration 0026 (feedback
 * columns, assessment flag) and before the SS-11 key, SS-21 content and
 * reorder shuffle were corrected. Questions are matched by
 * (programme, sort_order) because SS-21 and SS-25 previously shared a stem.
 *
 * Idempotent. Usage: node scripts/sync-demo-questions.mjs
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function loadEnv() {
  const out = {};
  for (const line of readFileSync(join(APP_ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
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
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const bank = JSON.parse(
  readFileSync(join(APP_ROOT, "scripts", "shelf-space-questions.json"), "utf8"),
);

function questionToRow(q, isAssessment) {
  const row = {
    stem: q.prompt,
    explanation: q.feedbackIncorrect ?? q.feedbackCorrect ?? "Answer as shown in the subtopic lesson.",
    feedback_correct: q.feedbackCorrect ?? null,
    feedback_incorrect: q.feedbackIncorrect ?? null,
    is_assessment: isAssessment,
    difficulty: q.difficulty,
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

const { data: programme, error: pError } = await service
  .from("programmes")
  .select("id, name")
  .eq("name", "Essentials of Merchandising")
  .maybeSingle();
if (pError || !programme) {
  console.error("Essentials of Merchandising programme not found", pError?.message ?? "");
  process.exit(1);
}

const rows = [
  ...bank.baseline.map((q, i) => ({ q, sortOrder: i, isAssessment: true })),
  ...bank.practice.map((q, i) => ({
    q,
    sortOrder: bank.baseline.length + i,
    isAssessment: false,
  })),
];

let updated = 0;
for (const { q, sortOrder, isAssessment } of rows) {
  const { data: existing, error: findError } = await service
    .from("questions")
    .select("id")
    .eq("programme_id", programme.id)
    .eq("sort_order", sortOrder)
    .maybeSingle();
  if (findError || !existing) {
    console.error(`No question at sort_order ${sortOrder}`, findError?.message ?? "");
    process.exit(1);
  }
  const { error } = await service
    .from("questions")
    .update(questionToRow(q, isAssessment))
    .eq("id", existing.id);
  if (error) {
    console.error(`update sort_order ${sortOrder} failed: ${error.message}`);
    process.exit(1);
  }
  updated += 1;
}
console.log(`questions updated: ${updated}`);

const issueOptions = [
  "No difference",
  "Less space than agreed",
  "Could not check the agreed space",
  "Other issue",
];
const { error: activityError } = await service
  .from("activities")
  .update({ issue_options: issueOptions })
  .eq("programme_id", programme.id)
  .eq("kind", "try");
if (activityError) {
  console.error(`issue_options update failed: ${activityError.message}`);
  process.exit(1);
}
console.log("TRY issue options set.");
