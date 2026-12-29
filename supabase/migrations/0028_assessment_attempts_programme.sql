-- 0028_assessment_attempts_programme.sql
--
-- Assessment attempts need to be scoped to a programme so the pre/post summary
-- can read the right course's latest attempts.
alter table assessment_attempts
  add column if not exists programme_id uuid references programmes(id) on delete cascade;

create index if not exists assessment_attempts_programme_idx
  on assessment_attempts (programme_id);
