/**
 * Change a demo learner's password so it is easier to remember.
 *
 * Usage: node scripts/change-password.mjs [mobile] [newPassword]
 * Defaults: +966501234567 / levelup123
 */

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

const mobile = process.argv[2] ?? "+966501234567";
const newPassword = process.argv[3] ?? "levelup123";

// Find the auth user that matches this mobile number.
const { data: listed, error: listError } = await service.auth.admin.listUsers({
  page: 1,
  perPage: 200,
});
if (listError) {
  console.error("Could not list users:", listError.message);
  process.exit(1);
}

// Mobiles are stored as synthetic auth emails: <digits>@learners.levelup.invalid
const digits = mobile.replace(/\D/g, "");
const targetEmail = `${digits}@learners.levelup.invalid`;

const user = listed.users.find((u) => u.email === targetEmail);

if (!user) {
  console.error(`No auth user found for ${targetEmail}. Known emails:`);
  for (const u of listed.users) console.error(` - ${u.email ?? u.phone ?? u.id}`);
  process.exit(1);
}

const { error } = await service.auth.admin.updateUserById(user.id, {
  password: newPassword,
});

if (error) {
  console.error("Failed to update password:", error.message);
  process.exit(1);
}

console.log(`Password changed for ${user.phone ?? user.email ?? user.id}.`);
console.log(`New password: ${newPassword}`);