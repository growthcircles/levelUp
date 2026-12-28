// Reset the three soft skills programmes for a clean re-seed.
//
// The first seeding passes produced duplicate topics and near-duplicate questions,
// because the model worded topic titles slightly differently on each run and the
// seed re-created topics it could not match exactly. This deletes everything the
// three programmes own, in dependency order, so a re-seed starts from zero and
// produces one clean set per course.
//
// Optional filter: --only=Communication resets just that course by name match.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const app = "C:/Vibe Coded Projects/Micro Learning App/LevelUp by Gameplan/app";
const env: Record<string, string> = { ...process.env } as Record<string, string>;
for (const line of readFileSync(`${app}/.env.local`, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_0-9]+)\s*=(.*)$/);
  if (m) env[m[1]!] = m[2]!.trim().replace(/^"|"$/g, "");
}

const pgMod = await import(pathToFileURL(`${app}/node_modules/pg/lib/index.js`).href);
const Client = (pgMod.default ?? pgMod).Client;
const client = new Client({
  connectionString: env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? onlyArg.split("=")[1]!.toLowerCase() : null;

const NAMES = [
  "Emotional Intelligence at Work",
  "Communication That Lands",
  "Giving Feedback Well",
].filter((n) => !only || n.toLowerCase().includes(only));

const { rows }: { rows: Array<{ id: string; name: string }> } = await client.query(
  `select id, name from programmes where name = any($1)`,
  [NAMES],
);
const ids = rows.map((p) => p.id);
for (const p of rows) console.log(`  ${p.name}: ${p.id}`);
if (ids.length === 0) {
  console.log("nothing to reset");
  await client.end();
  process.exit(0);
}

await client.query(`begin`);
try {
  await client.query(
    `delete from attempts where Daily Challenge_id in (
       select b.id from Daily Challenges b
       join enrolments e on e.learner_id = b.learner_id
       where e.programme_id = any($1))`,
    [ids],
  );
  await client.query(
    `delete from Daily Challenges where learner_id in (
       select learner_id from enrolments where programme_id = any($1))`,
    [ids],
  );
  await client.query(`delete from cohorts where programme_id = any($1)`, [ids]);
  await client.query(`delete from source_documents where programme_id = any($1)`, [ids]);
  await client.query(`delete from programmes where id = any($1)`, [ids]);
  await client.query(`commit`);
  console.log("reset complete");
} catch (error) {
  await client.query(`rollback`);
  console.error("reset failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}