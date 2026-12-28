-- LevelUp Phase 1 grants
--
-- The tables in 0001 are created by the `postgres` role over a direct
-- connection, which does not automatically grant anything to the roles Supabase
-- uses for API requests. Without this file the service key gets
-- "permission denied for table ..." on every query.
--
-- The three Supabase roles:
--   anon           unauthenticated requests, carrying the publishable key
--   authenticated  signed-in requests, carrying a session
--   service_role   the secret key. Bypasses row level security.
--
-- Row level security decides WHICH ROWS each role sees. These grants decide
-- whether the role may touch the table at all. Both layers are needed (3.3.7).

begin;

-- Schemas must be reachable before any object in them can be used.
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema app to authenticated, service_role;

-- anon may issue the queries, and row level security returns no rows because
-- every policy in 0002 is scoped `to authenticated`. Granting SELECT rather than
-- nothing keeps the failures honest: a learner-facing screen gets an empty
-- result, not a permission error that reads like an outage.
grant select on all tables in schema public to anon;
grant execute on all functions in schema app to anon;

-- authenticated is filtered by the policies in 0002.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema app to authenticated;

-- service_role is the server key. It bypasses RLS, which is why the server can
-- read question rows that learners must never see (AC-12).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema app to service_role;

-- Future tables inherit the same grants, so a later migration cannot silently
-- lock the service key out.
alter default privileges in schema public
  grant select on tables to anon;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;

commit;