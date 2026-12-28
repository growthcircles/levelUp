-- 0022_force_rls_on_spec_tables.sql
--
-- 0002 enables and forces row level security on every table that existed
-- at the time. This migration forces RLS on the tables created by
-- 0021_spec_demo_entities.sql so they follow the same convention.

alter table activities force row level security;
alter table quiz_rounds force row level security;
alter table answer_attempts force row level security;
alter table try_submissions force row level security;
alter table show_submissions force row level security;
alter table assessment_attempts force row level security;
alter table demo_settings force row level security;
alter table video_completions force row level security;
