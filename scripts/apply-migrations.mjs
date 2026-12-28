/**
 * Migration runner.
 *
 * Applies the files in supabase/migrations/ in order, recording each one in a
 * `schema_migrations` table so a second run skips what is already applied.
 * Each file runs inside its own transaction, so a half-applied migration cannot
 * exist.
 *
 * Usage:
 *   node scripts/apply-migrations.mjs                 apply anything pending
 *   node scripts/apply-migrations.mjs --check         report state, change nothing
 *   node scripts/apply-migrations.mjs --mark NAME     record a file as applied
 *                                                     without running it
 *
 * Uses the `pg` driver rather than `psql`, so no Postgres client needs to be
 * installed. The connection string is the session pooler string from
 * Project Settings -> Database and lives in .env.local.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";

const APP_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const MIGRATIONS = join(APP_ROOT, "supabase", "migrations");

function loadEnv() {
  const out = {};
  try {
    const raw = readFileSync(join(APP_ROOT, ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (value) out[key] = value;
    }
  } catch {
    // No .env.local: fall through to process.env and fail loudly below.
  }
  return { ...out, ...process.env };
}

function migrationFiles() {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

const TRACKING = `
create table if not exists schema_migrations (
  filename   text primary key,
  applied_at timestamptz not null default now()
);
`;

async function report(client) {
  const tables = await client.query(
    `select tablename from pg_tables where schemaname = 'public' order by tablename`,
  );
  const policies = await client.query(
    `select count(*)::int as n from pg_policies where schemaname = 'public'`,
  );
  const forced = await client.query(
    `select count(*)::int as n from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relforcerowsecurity`,
  );
  const applied = await client.query(
    `select filename from schema_migrations order by filename`,
  );
  console.log(`\nTables   : ${tables.rowCount}`);
  console.log(`Policies : ${policies.rows[0].n}`);
  console.log(`RLS forced on ${forced.rows[0].n} tables`);
  console.log(
    `Recorded : ${applied.rowCount === 0 ? "(none)" : applied.rows.map((r) => r.filename).join(", ")}`,
  );
}

async function main() {
  const env = loadEnv();
  const url = env["DATABASE_URL"];
  const args = process.argv.slice(2);

  if (!url) {
    console.error(
      "DATABASE_URL is not set. Add it to app/.env.local using the session pooler string.",
    );
    process.exit(1);
  }

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
  } catch (error) {
    console.error(`Could not connect: ${error.message}`);
    process.exit(1);
  }

  try {
    await client.query(TRACKING);

    const markIndex = args.indexOf("--mark");
    if (markIndex !== -1) {
      const name = args[markIndex + 1];
      if (!name) {
        console.error("--mark needs a filename");
        process.exit(1);
      }
      await client.query(
        `insert into schema_migrations (filename) values ($1)
         on conflict (filename) do nothing`,
        [name],
      );
      console.log(`Recorded ${name} as applied.`);
      await report(client);
      return;
    }

    const done = new Set(
      (await client.query(`select filename from schema_migrations`)).rows.map(
        (r) => r.filename,
      ),
    );

    if (args.includes("--check")) {
      await report(client);
      console.log(
        `\nPending  : ${migrationFiles().filter((f) => !done.has(f)).join(", ") || "(none)"}`,
      );
      return;
    }

    const pending = migrationFiles().filter((f) => !done.has(f));
    if (pending.length === 0) {
      console.log("Nothing pending. All migrations are recorded as applied.");
      await report(client);
      return;
    }

    for (const file of pending) {
      const sql = readFileSync(join(MIGRATIONS, file), "utf8");
      process.stdout.write(`Applying ${file} ... `);
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query(
          `insert into schema_migrations (filename) values ($1)`,
          [file],
        );
        await client.query("commit");
        process.stdout.write("done\n");
      } catch (error) {
        await client.query("rollback");
        process.stdout.write("failed\n");
        console.error(`\n${file} stopped at: ${error.message}`);
        if (error.where) console.error(`Context: ${error.where}`);
        process.exit(1);
      }
    }

    console.log("\nMigrations applied.");
    await report(client);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});