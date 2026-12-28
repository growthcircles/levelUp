/**
 * Try the connection with the password percent-encoded, without changing
 * .env.local. Reports the outcome by error code, never by echoing the secret.
 *
 * Usage: node scripts/test-connection.mjs
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const envPath = join(APP_ROOT, ".env.local");

const raw = readFileSync(envPath, "utf8");
let url = null;
for (const line of raw.split(/\r?\n/)) {
  if (line.startsWith("DATABASE_URL=")) {
    url = line.slice("DATABASE_URL=".length).trim();
  }
}
if (!url) {
  console.log("DATABASE_URL is empty");
  process.exit(0);
}

const rest = url.split("://")[1];
const lastAt = rest.lastIndexOf("@");
const userinfo = rest.slice(0, lastAt);
const host = rest.slice(lastAt + 1);
const user = userinfo.slice(0, userinfo.indexOf(":"));
const password = userinfo.slice(userinfo.indexOf(":") + 1);

const encoded = encodeURIComponent(password);
const repaired = `postgresql://${user}:${encoded}@${host}`;

console.log(`host                    : ${host.replace(/:[^:@]*$/, ":<port>/db")}`);
console.log(`user                    : ${user}`);
console.log(`password needs encoding : ${encoded !== password}`);
console.log(`password has brackets   : ${/[[\]]/.test(password)}`);

const client = new pg.Client({
  connectionString: repaired,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 15000,
});

try {
  await client.connect();
  const r = await client.query(
    "select current_database() as db, current_user as usr, version() as v",
  );
  console.log(`\nCONNECTED as ${r.rows[0].usr} to ${r.rows[0].db}`);
  console.log(`server: ${String(r.rows[0].v).split(",")[0]}`);
  await client.end();
  console.log("\nRESULT: credentials work. Migrations can be applied.");
} catch (error) {
  console.log(`\nRESULT: failed with code ${error.code ?? "(none)"}`);
  console.log(`message: ${String(error.message).slice(0, 200)}`);
  const meaning = {
    "28P01": "wrong password for that user",
    "28000": "authentication rejected, usually the password",
    ENOTFOUND: "host does not exist, wrong project reference",
    ETIMEDOUT: "network or wrong host, possibly the pooler prefix",
    ECONNREFUSED: "port closed, wrong port or wrong pooler type",
    EAI_AGAIN: "DNS lookup failed, no network or wrong host",
  };
  console.log(`likely cause: ${meaning[error.code] ?? "unclassified"}`);
}