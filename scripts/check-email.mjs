/**
 * Check the email configuration.
 *
 *   node scripts/check-email.mjs            report whether email is configured
 *   node scripts/check-email.mjs you@x.com  send a real test message
 *
 * Validates the two values the reset flow needs, then optionally sends one
 * message so a failure is discovered here rather than by a learner waiting for a
 * link that never arrives.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, "..");

function loadEnv() {
  const path = join(APP, ".env.local");
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_0-9]+)\s*=(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^"|"$/g, "");
  }
  return env;
}

const env = loadEnv();
const key = process.env.RESEND_API_KEY || env.RESEND_API_KEY || "";
const from = process.env.DIGEST_FROM_EMAIL || env.DIGEST_FROM_EMAIL || "";

console.log("Email configuration");
console.log("  RESEND_API_KEY      ", key ? `set (${key.length} chars, starts ${key.slice(0, 3)}…)` : "MISSING");
console.log("  DIGEST_FROM_EMAIL   ", from || "MISSING");

if (!key || !from) {
  console.log("");
  console.log("Email is not configured, so password reset cannot send.");
  console.log("Add both values to .env.local and to Vercel production, then run again.");
  process.exit(1);
}

console.log("");
console.log("Both values present. Checking the key against Resend…");

const domains = await fetch("https://api.resend.com/domains", {
  headers: { Authorization: `Bearer ${key}` },
}).catch((error) => ({ ok: false, statusText: String(error) }));

// A sending-only key cannot list domains. That is not a failure, so warn and
// carry on to the real send test, which is the thing that matters.
let verified = [];
if (domains.ok === false) {
  console.log("  domain list unavailable:", domains.statusText ?? "network error");
  console.log("  (a sending-only key cannot list domains; the send test below still applies)");
} else {
  const body = await domains.json().catch(() => ({}));
  const list = Array.isArray(body?.data) ? body.data : [];
  verified = list.filter((d) => d.status === "verified").map((d) => d.name);

  console.log("  key accepted:", domains.status);
  console.log("  verified domains:", verified.length ? verified.join(", ") : "(none)");

  const fromDomain = from.includes("@") ? from.split("@").pop() : "";
  if (fromDomain && verified.length && !verified.includes(fromDomain)) {
    console.log(`  WARNING: ${fromDomain} is not a verified domain. Resend will reject sends.`);
  }
}

const to = process.argv[2];
if (!to) {
  console.log("");
  console.log("Pass an address to send a real test message: node scripts/check-email.mjs you@example.com");
  process.exit(0);
}

console.log("");
console.log(`Sending a test message to ${to}…`);
const sent = await fetch("https://api.resend.com/emails", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from,
    to,
    subject: "LevelUp email check",
    text: "This is a test from the LevelUp email check script. If you received it, password reset can send.",
  }),
});

const text = await sent.text();
console.log("  status:", sent.status);
if (!sent.ok) {
  console.log("  body:", text.slice(0, 300));
  process.exit(1);
}
console.log("  sent. Check the inbox.");
console.log("  body:", text.slice(0, 200));