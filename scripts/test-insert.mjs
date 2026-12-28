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

const d = JSON.parse(readFileSync(join(APP_ROOT, "scripts", "b2b-sales-questions.json"), "utf8"));
console.log("Total questions:", d.baseline.length + d.practice.length);
console.log("Baseline:", d.baseline.length);
console.log("Practice:", d.practice.length);

const all = [...d.baseline, ...d.practice];
console.log("Total to insert:", all.length);

const { data: programmes } = await svc
  .from("programmes")
  .select("id")
  .eq("name", "Essentials of B2B Sales")
  .single();

if (!programmes) {
  console.log("No B2B programme found");
  process.exit(1);
}

const B2B_PROGRAMME_ID = programmes.id;
console.log("B2B Programme ID:", B2B_PROGRAMME_ID);

const { data: topics } = await svc
  .from("topics")
  .select("id, name")
  .eq("programme_id", B2B_PROGRAMME_ID)
  .order("sort_order");

const { data: subtopics } = await svc
  .from("subtopics")
  .select("id, name, topic_id")
  .in("topic_id", topics.map(t => t.id));

console.log("Topics:", topics.map(t => t.name).join(", "));
console.log("Subtopics:", subtopics.map(s => s.name).join(", "));

let sortOrder = 0;
for (let i = 0; i < all.length; i++) {
  const q = all[i];
  const subtopicIndex = i % 4;
  const topicId = topics[subtopicIndex].id;
  const subtopicId = subtopics.find(s => s.topic_id === topicId).id;
  
  const row = {
    stem: q.prompt,
    explanation: q.feedbackIncorrect ?? q.feedbackCorrect ?? "Answer as shown in the subtopic lesson.",
    difficulty: q.difficulty,
    teach_first: false,
    status: "published",
    sort_order: sortOrder++,
    programme_id: B2B_PROGRAMME_ID,
    topic_id: topicId,
    subtopic_id: subtopicId,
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
    case "reorder":
      row.question_type = "ordering";
      row.options = null;
      row.correct_index = null;
      row.body = { items: q.tiles };
      row.answer = { order: q.correct };
      break;
  }
  
  const { data: question, error } = await svc
    .from("questions")
    .insert(row)
    .select("id")
    .single();
  
  if (error) {
    console.error("Error inserting", q.id, ":", error.message);
  } else {
    console.log("Inserted:", q.id, "-> topic:", topics[subtopicIndex].name);
  }
}

console.log("Done");