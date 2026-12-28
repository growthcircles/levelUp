/** Print the programme -> topic -> subtopic structure from the live database. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const env = {};
for (const line of readFileSync(join(APP_ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const eq = t.indexOf("=");
  if (eq > 0) env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
}

const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: programmes, error } = await service
  .from("programmes")
  .select("id, name, description, status")
  .order("name");
if (error) { console.error(error.message); process.exit(1); }

for (const p of programmes ?? []) {
  console.log(`\nPROGRAMME: ${p.name}  [${p.status ?? "?"}]`);
  const { data: topics } = await service
    .from("topics")
    .select("id, name, sort_order")
    .eq("programme_id", p.id)
    .order("sort_order");
  for (const t of topics ?? []) {
    console.log(`  LESSON/TOPIC ${t.sort_order}: ${t.name}`);
    const { data: subs } = await service
      .from("subtopics")
      .select("id, name, sort_order")
      .eq("topic_id", t.id)
      .order("sort_order");
    for (const s of subs ?? []) {
      const { count } = await service
        .from("questions")
        .select("id", { count: "exact", head: true })
        .eq("subtopic_id", s.id);
      console.log(`     - ${s.name} (${count ?? 0} questions)`);
    }
  }
}