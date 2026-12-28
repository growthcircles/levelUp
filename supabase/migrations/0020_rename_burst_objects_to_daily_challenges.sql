-- 0020_rename_burst_objects_to_daily_challenges.sql
--
-- The application code, the tests and the later migration files all speak of the
-- "Daily Challenge" domain: table `DailyChallenges`, item table
-- `DailyChallenge_items`, foreign key `DailyChallenge_id`, and the programme
-- column `DailyChallenge_size`. The live database, however, still carries the
-- original "burst" era names (`bursts`, `burst_items`, `burst_id`, `burst_size`).
--
-- An earlier rename touched the code and the migration files but never the
-- database, so the app could not read the daily challenge tables at all
-- (PostgREST reported `column programmes.DailyChallenge_size does not exist`,
-- which surfaced to the learner as "No live enrolment").
--
-- This migration brings the database in line with the names the code uses, and
-- adds the two things the daily challenge write path needs: a structured
-- `response` column on attempts, and the ledger source value the app records.

-- ----------------------------------------------------------------- tables
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'bursts'
  ) then
    alter table bursts rename to "DailyChallenges";
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'burst_items'
  ) then
    alter table burst_items rename to "DailyChallenge_items";
  end if;
end $$;

-- ---------------------------------------------------------------- columns
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='DailyChallenge_items' and column_name='burst_id'
  ) then
    alter table "DailyChallenge_items" rename column burst_id to "DailyChallenge_id";
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='attempts' and column_name='burst_id'
  ) then
    alter table attempts rename column burst_id to "DailyChallenge_id";
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='reflections' and column_name='burst_id'
  ) then
    alter table reflections rename column burst_id to "DailyChallenge_id";
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='programmes' and column_name='burst_size'
  ) then
    alter table programmes rename column burst_size to "DailyChallenge_size";
  end if;
end $$;

-- ---------------------------------------------------------------- attempts
-- The app writes a type specific answer as JSON (`{index}` / `{correctIndices}` ...)
-- rather than the legacy single choice index, so the structured column must exist
-- and the legacy column must be allowed to stay empty.
alter table attempts add column if not exists response jsonb;
alter table attempts alter column answered_index drop not null;

-- ------------------------------------------------------------------ ledger
-- The completion route records a DailyChallenge completion under this source type.
alter type ledger_source add value if not exists 'DailyChallenge_complete';
