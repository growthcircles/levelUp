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

const { data: programmes } = await svc
  .from("programmes")
  .select("id, name")
  .eq("name", "Essentials of B2B Sales")
  .single();

if (!programmes) {
  console.log("B2B Sales programme not found");
  process.exit(1);
}

const B2B_PROGRAMME_ID = programmes.id;
console.log(`B2B Programme ID: ${B2B_PROGRAMME_ID}`);

const { data: topics } = await svc
  .from("topics")
  .select("id, name, sort_order")
  .eq("programme_id", B2B_PROGRAMME_ID)
  .order("sort_order");

for (const topic of topics ?? []) {
  console.log(`\n=== Topic: ${topic.name} (${topic.id}) ===`);
  
  const { data: subtopics } = await svc
    .from("subtopics")
    .select("id, name")
    .eq("topic_id", topic.id);
  
  for (const st of subtopics ?? []) {
    const { data: qs } = await svc
      .from("questions")
      .select("id, stem, sort_order")
      .eq("subtopic_id", st.id)
      .order("sort_order");
    console.log(`  Subtopic: "${st.name}" (${st.id}) - ${qs?.length ?? 0} questions`);
    for (const q of qs ?? []) {
      console.log(`    [${q.sort_order}] ${q.stem}`);
    }
  }
  
  // Also show total for this topic
  const { count } = await svc
    .from("questions")
    .select("*", { count: "exact", head: true })
    .in("subtopic_id", (subtopics ?? []).map(s => s.id));
  console.log(`  Total questions for ${topic.name}: ${count ?? 0}`);
}

const { count: total } = await svc
  .from("questions")
  .select("*", { count: "exact", head: true })
  .eq("programme_id", B2B_PROGRAMME_ID);
console.log(`\n=== TOTAL QUESTIONS IN B2B PROGRAMME: ${total ?? 0} ===`);