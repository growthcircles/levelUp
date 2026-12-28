-- 0010_mission_cycles.sql
--
-- Let a mission run more than once.
--
-- Missions were planned once each: learner_missions held a unique
-- (enrolment_id, mission_id), so a mission could never be opened a second time and
-- a learner whose plan ran out was left with "no mission open" until the next
-- scheduled day.
--
-- A demo, and a long programme, both want a mission available whenever the learner
-- looks. So each row carries a cycle number, and uniqueness is per cycle rather
-- than for ever. Mission one may be run again as cycle 2 once cycle 1 is closed.
--
-- Submissions carry the same cycle, so a second run is judged on its own evidence
-- rather than being blocked as an "already submitted" duplicate of the first.

alter table learner_missions
  add column if not exists cycle int not null default 1;

-- Replace the for-ever uniqueness with per-cycle uniqueness. Guarded so this is
-- safe to run against a database where the constraint is already gone.
alter table learner_missions
  drop constraint if exists learner_missions_enrolment_id_mission_id_key;

create unique index if not exists learner_missions_cycle_unique
  on learner_missions (enrolment_id, mission_id, cycle);

alter table mission_submissions
  add column if not exists mission_cycle int not null default 1;

create index if not exists mission_submissions_cycle_idx
  on mission_submissions (learner_id, mission_id, mission_cycle);

comment on column learner_missions.cycle is
  'How many times this mission has been opened for this enrolment. Uniqueness is per cycle.';
comment on column mission_submissions.mission_cycle is
  'The learner_missions cycle this evidence belongs to, so a re-run is judged on its own evidence.';