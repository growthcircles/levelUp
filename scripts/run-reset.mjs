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

async function reset() {
  console.log("Resetting...");
  await svc.from("questions").delete().eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  await svc.from("activities").delete().eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  await svc.from("subtopics").delete().in("topic_id", (await svc.from("topics").select("id").eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101")).data?.map(t => t.id) ?? []);
  await svc.from("topics").delete().eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  await svc.from("cohorts").delete().eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  await svc.from("enrolments").delete().eq("programme_id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  await svc.from("programmes").delete().eq("id", "79663191-4a49-4f0d-b10b-2fd71f02f101");
  console.log("Reset done");
}

await reset();
process.exit(0);