-- 0030_scenarios.sql
--
-- LevelUp bonus scenarios: twice a week, one scenario card per enrolled course.
-- A first-try correct answer earns a small points bonus through the ledger.
--
-- scenario_attempts keeps one row per learner, course, week and slot. The
-- unique constraint is what makes a second tap (or a retried request) return
-- the first result instead of recording a second answer or a second award.
-- Learner data is written through the server (service role), which bypasses
-- RLS; the table has RLS enabled and forced, matching 0002 and 0022.

alter type ledger_source add value if not exists 'scenario';

create table scenario_attempts (
  id             uuid primary key default gen_random_uuid(),
  learner_id     uuid not null references learners(id) on delete cascade,
  programme_id   uuid not null references programmes(id) on delete cascade,
  scenario_key   text not null,
  week_start     date not null,
  slot           smallint not null check (slot in (0, 1)),
  choice_index   int not null,
  correct        boolean not null,
  points_awarded int not null default 0,
  attempted_at   timestamptz not null default now(),
  constraint scenario_attempts_one_per_slot
    unique (learner_id, programme_id, week_start, slot)
);

create index scenario_attempts_learner_idx
  on scenario_attempts (learner_id, attempted_at desc);
create index scenario_attempts_programme_idx
  on scenario_attempts (programme_id);

alter table scenario_attempts enable row level security;
alter table scenario_attempts force row level security;
