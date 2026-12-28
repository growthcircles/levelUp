/**
 * Schema harness.
 *
 * Runs the real migration files against a real Postgres, compiled to WebAssembly
 * by PGlite. That means the SQL is parsed and executed, not merely read, which
 * is the one thing six rounds of migration files could not claim before.
 *
 * The Supabase pieces that PGlite does not ship are shimmed here, in one place,
 * so the migration files themselves stay exactly what runs in production:
 *
 *   auth.users    Supabase owns this table. We create a minimal version.
 *   auth.uid()    Reads the JWT subject the way Supabase's does.
 *   authenticated A non-superuser role, so row level security actually applies.
 *                 PGlite connects as a superuser, and a superuser bypasses RLS,
 *                 which would make every isolation test pass for the wrong
 *                 reason.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, "..", "..", "..", "supabase", "migrations");

function readMigration(name: string): string {
  return readFileSync(join(MIGRATIONS, name), "utf8");
}

export interface TestDb {
  db: PGlite;
  /** Run as a superuser, bypassing RLS. For setup only. */
  sql: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
  /** Run as the authenticated role, so RLS applies. */
  asUser: <T = Record<string, unknown>>(
    authUid: string | null,
    text: string,
    params?: unknown[],
  ) => Promise<T[]>;
  close: () => Promise<void>;
}

/** Supabase shims. Kept separate so it is obvious what is not production. */
const SHIM = `
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

-- Supabase grants these by default. Without them every policy test would fail
-- with a permission error rather than an isolation result.
grant usage on schema public to authenticated, anon;
grant usage on schema auth to authenticated, anon;
`;

/** Applied after migrations: table privileges, since RLS filters rows not tables. */


export async function createTestDb(): Promise<TestDb> {
  const db = await PGlite.create();

  await db.exec(SHIM);

  // Every migration, in filename order. Listing them by hand meant the tests ran
  // against a schema that stopped at 0003, so anything added later was invisible
  // to them and a migration could break production without a failing test.
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    await db.exec(readMigration(file));
  }

  const sql = async <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]> => {
    const result = await db.query<T>(text, params);
    return result.rows;
  };

  const asUser = async <T = Record<string, unknown>>(
    authUid: string | null,
    text: string,
    params?: unknown[],
  ): Promise<T[]> => {
    // The subject is set as a session setting, then the role is switched, then
    // everything is reset. All three matters: switching role without the
    // setting leaves a previous user's identity in place.
    await db.exec("begin");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [
        authUid ?? "",
      ]);
      await db.exec("set local role authenticated");
      const result = await db.query<T>(text, params);
      await db.exec("commit");
      return result.rows;
    } catch (error) {
      await db.exec("rollback");
      throw error;
    }
  };

  return {
    db,
    sql,
    asUser,
    close: () => db.close(),
  };
}
