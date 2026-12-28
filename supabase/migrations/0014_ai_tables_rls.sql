-- 0014_ai_tables_rls.sql
--
-- Access rules for the AI builder tables.
--
-- These hold a client's source document and its extracted text, which is the most
-- sensitive content in the system after learner records. The rules are therefore
-- the strictest we have:
--
--   - row level security is enabled and forced, so the table owner is not exempt
--   - only admins with the authoring capability may read or write
--   - learners have no access at all, not even to a generated item that mentions
--     their programme
--
-- The service role still bypasses RLS, which is how the job runner works. That is
-- the same trust boundary every other admin table already relies on.

alter table source_documents enable row level security;
alter table source_documents force row level security;

alter table generation_jobs enable row level security;
alter table generation_jobs force row level security;

alter table generation_items enable row level security;
alter table generation_items force row level security;

create policy source_documents_admin on source_documents
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy generation_jobs_admin on generation_jobs
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy generation_items_admin on generation_items
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

comment on table source_documents is
  'Uploaded source documents and their extracted text. Admin only, RLS forced.';