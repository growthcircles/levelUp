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

const B2B_PROGRAMME_ID = "2ce717cd-8cd4-4803-8075-905cc5b614f8";

// Delete in correct order (children first)
await svc.from("questions").delete().eq("programme_id", B2B_PROGRAMME_ID);
await svc.from("activities").delete().eq("programme_id", B2B_PROGRAMME_ID);
await svc.from("subtopics").delete().in("topic_id", (await svc.from("topics").select("id").eq("programme_id", B2B_PROGRAMME_ID)).data?.map(t => t.id) ?? []);
await svc.from("topics").delete().eq("programme_id", B2B_PROGRAMME_ID);
await svc.from("cohorts").delete().eq("programme_id", B2B_PROGRAMME_ID);
await svc.from("enrolments").delete().eq("programme_id", B2B_PROGRAMME_ID);
await svc.from("programmes").delete().eq("id", B2B_PROGRAMME_ID);

console.log("B2B Sales programme and all related data deleted.");