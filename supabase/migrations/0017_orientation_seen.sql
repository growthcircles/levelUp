-- 0017_orientation_seen.sql
--
-- Records that a learner has been through the orientation screen.
--
-- 5.1.4 requires an orientation screen: what this is, one burst a day, how long,
-- and that it is not an exam. 8.9 and the risk table also require the daily
-- commitment to be stated once, in plain words, before the learner starts.
--
-- A null value means "not seen yet", so the first visit shows it and every later
-- visit goes straight to Today. Existing rows start null on purpose: the demo
-- learners should see the orientation once, which is the behaviour a new learner
-- gets.

alter table learners
  add column if not exists orientation_seen_at timestamptz;

comment on column learners.orientation_seen_at is
  'When the learner finished the orientation screen. Null means show it on the next visit.';