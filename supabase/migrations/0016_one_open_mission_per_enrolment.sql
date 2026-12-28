-- 0016_one_open_mission_per_enrolment.sql
--
-- One open mission per course, not per learner.
--
-- learner_missions_one_open constrained a learner to a single open mission
-- across every programme they are enrolled on. That was written when a learner
-- had one course. With the course tabs, a learner on four courses could never
-- open a mission in the second course while the first course's mission was open:
-- the insert failed with a duplicate key error and the mission screen 500ed.
--
-- The constraint is now per enrolment, which is one learner on one programme in
-- one cohort. Each course keeps its own single open mission.

drop index if exists learner_missions_one_open;

create unique index learner_missions_one_open
  on learner_missions (enrolment_id)
  where status = 'open';

comment on index learner_missions_one_open is
  'At most one open mission per enrolment, so a learner on several courses can have one open in each.';