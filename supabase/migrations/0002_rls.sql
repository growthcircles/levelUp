-- LevelUp Phase 1 row level security
-- Implements 03-design-document.md v1.13 section 3.3 plus 8.3.
--
-- Identity decision (see 05-tech-stack.md): Supabase Auth is authoritative for
-- credentials. learners.id and admins.id are auth.users.id. The password_hash
-- columns in 0001 are retained but unused, pending a cleanup migration.
--
-- Reading rules are deliberately restrictive. Question rows, including
-- correct_index, are never readable by a learner through RLS: burst serving
-- goes through the server, which never sends the answer. That satisfies AC-12
-- without relying on column grants.

begin;

-- ---------------------------------------------------------------- helper fns
create schema if not exists app;

-- Resolve the signed-in auth user to our domain ids. Every foreign key points at
-- learners.id or admins.id, so a policy must never compare them to auth.uid()
-- directly.
create or replace function app.current_learner_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.id from learners l where l.auth_user_id = auth.uid();
$$;

create or replace function app.current_admin_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.id from admins a where a.auth_user_id = auth.uid();
$$;


create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from admins a
    where a.auth_user_id = auth.uid() and a.status = 'active'
  );
$$;

create or replace function app.admin_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.role::text from admins a
  where a.auth_user_id = auth.uid() and a.status = 'active';
$$;

create or replace function app.is_super_admin()
returns boolean
language sql
stable
as $$ select app.admin_role() = 'super_admin'; $$;

create or replace function app.is_reviewer()
returns boolean
language sql
stable
as $$ select app.admin_role() in ('reviewer', 'super_admin'); $$;

create or replace function app.author_has_org(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from author_org_grants g
    where g.author_id = app.current_admin_id() and g.org_id = target
  );
$$;

create or replace function app.learner_org()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select l.org_id from learners l where l.auth_user_id = auth.uid();
$$;

create or replace function app.is_learner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from learners l where l.auth_user_id = auth.uid());
$$;

-- Can the current admin see this organisation's data at all?
create or replace function app.can_see_org(target uuid)
returns boolean
language sql
stable
as $$
  select app.is_super_admin()
      or app.is_reviewer()
      or app.author_has_org(target);
$$;


-- ------------------------------------------------------- enable RLS on all
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- --------------------------------------------------------------- reference
-- Badges are a fixed catalogue. Readable by any signed in user, writable by
-- nobody except the migration itself.
create policy badges_read on badges
  for select to authenticated using (true);

-- Content tables: admins only, and never learners. A learner's path to a
-- question is always through the server.
create policy programmes_admin_read on programmes
  for select to authenticated
  using (
    app.is_super_admin()
    or (visibility = 'shared' and app.admin_role() = 'author')
    or (visibility = 'private' and app.author_has_org(owner_org_id))
  );

-- A `for all` policy applies to SELECT too, which would have made every private
-- programme readable by every author. Writes are stated per command instead, so
-- reads are governed by programmes_admin_read alone (3.3.3).
create policy programmes_admin_insert on programmes
  for insert to authenticated
  with check (app.is_super_admin() or app.admin_role() = 'author');

create policy programmes_admin_update on programmes
  for update to authenticated
  using (
    app.is_super_admin()
    or (
      app.admin_role() = 'author'
      and (visibility = 'shared' or app.author_has_org(owner_org_id))
    )
  )
  with check (
    app.is_super_admin()
    or (
      app.admin_role() = 'author'
      and (visibility = 'shared' or app.author_has_org(owner_org_id))
    )
  );

create policy programmes_admin_delete on programmes
  for delete to authenticated
  using (app.is_super_admin());

create policy topics_admin on topics
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy teaching_cards_admin on teaching_cards
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy questions_admin on questions
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy missions_admin on missions
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy programme_reviews_admin on programme_reviews
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

-- ------------------------------------------------------------------ learner
create policy learners_self_read on learners
  for select to authenticated using (auth_user_id = auth.uid());

create policy learners_self_update on learners
  for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- 3.3.4: an author may read aggregate reporting for granted organisations,
-- never an individual learner record. So this is super admin only.
create policy learners_admin on learners
  for all to authenticated
  using (app.is_super_admin())
  with check (app.is_super_admin());

create policy learner_locations_self on learner_locations
  for select to authenticated using (learner_id = app.current_learner_id());

create policy learner_locations_admin on learner_locations
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy enrolments_self_read on enrolments
  for select to authenticated using (learner_id = app.current_learner_id());

-- Per-learner rows are super admin only; authors see aggregates instead.
create policy enrolments_admin on enrolments
  for all to authenticated
  using (app.is_super_admin())
  with check (app.is_super_admin());

create policy learner_missions_self on learner_missions
  for select to authenticated using (learner_id = app.current_learner_id());

create policy learner_missions_admin on learner_missions
  for all to authenticated
  using (app.is_super_admin())
  with check (app.is_super_admin());

create policy question_states_self on question_states
  for select to authenticated using (learner_id = app.current_learner_id());

create policy bursts_self on bursts
  for select to authenticated using (learner_id = app.current_learner_id());

create policy burst_items_self on burst_items
  for select to authenticated
  using (exists (
    select 1 from bursts b
    where b.id = burst_items.burst_id and b.learner_id = app.current_learner_id()
  ));

create policy attempts_self on attempts
  for select to authenticated using (learner_id = app.current_learner_id());

create policy mission_submissions_self on mission_submissions
  for select to authenticated using (learner_id = app.current_learner_id());

create policy reflections_self on reflections
  for select to authenticated using (learner_id = app.current_learner_id());

create policy followups_self on followups
  for select to authenticated using (learner_id = app.current_learner_id());

create policy points_ledger_self on points_ledger
  for select to authenticated using (learner_id = app.current_learner_id());

create policy learner_badges_self on learner_badges
  for select to authenticated using (learner_id = app.current_learner_id());

create policy leaderboard_optouts_self on leaderboard_optouts
  for all to authenticated
  using (learner_id = app.current_learner_id()) with check (learner_id = app.current_learner_id());

create policy push_subscriptions_self on push_subscriptions
  for all to authenticated
  using (learner_id = app.current_learner_id()) with check (learner_id = app.current_learner_id());

-- ------------------------------------------------------------- evidence
-- Reviewers see evidence across organisations (3.3.5). Authors never see an
-- individual learner record (3.3.4).
create policy mission_submissions_reviewer on mission_submissions
  for select to authenticated using (app.is_reviewer());

create policy mission_submissions_reviewer_update on mission_submissions
  for update to authenticated
  using (app.is_reviewer()) with check (app.is_reviewer());

create policy coach_threads_reviewer on coach_threads
  for select to authenticated using (app.is_reviewer());

create policy coach_threads_reviewer_update on coach_threads
  for update to authenticated
  using (app.is_reviewer()) with check (app.is_reviewer());

-- ------------------------------------------------------------- reporting
-- Aggregates only. No per-person rows leave the database through this table.
create policy nightly_summary_admin_read on nightly_summary
  for select to authenticated
  using (exists (
    select 1 from cohorts c
    where c.id = nightly_summary.cohort_id and app.can_see_org(c.org_id)
  ));

-- ------------------------------------------------------------ org structure
create policy organisations_admin_read on organisations
  for select to authenticated
  using (app.is_super_admin() or app.author_has_org(id));

create policy organisations_super_write on organisations
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy locations_admin_read on locations
  for select to authenticated
  using (app.is_super_admin() or app.author_has_org(org_id));

create policy locations_super_write on locations
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy cohorts_admin_read on cohorts
  for select to authenticated
  using (app.can_see_org(org_id));

create policy cohorts_super_write on cohorts
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy cohort_locations_admin on cohort_locations
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy topic_boosts_admin on topic_boosts
  for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

create policy org_contacts_super on org_contacts
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy dpa_records_super on dpa_records
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy author_org_grants_super on author_org_grants
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy admins_self_read on admins
  for select to authenticated using (auth_user_id = auth.uid());

create policy admins_super_write on admins
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

-- --------------------------------------------------------- operational logs
create policy streaks_admin_read on streaks
  for select to authenticated
  using (app.is_super_admin());

create policy claim_card_exports_super on claim_card_exports
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy notification_log_super on notification_log
  for all to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

create policy ai_calls_admin_read on ai_calls
  for select to authenticated using (app.is_admin());

-- The audit log is append only and readable by super admins.
create policy audit_log_read on audit_log
  for select to authenticated using (app.is_super_admin());

-- ---------------------------------------------------------------- learner
-- Learners never read question rows, and never read another learner's row.
-- There is intentionally no learner policy on questions, bursts of others,
-- attempts of others, or any content table.

commit;