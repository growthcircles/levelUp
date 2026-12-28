-- 0009_repair_submitted_mission_rows.sql
--
-- Repair mission rows left open after a submission.
--
-- submitMission called markMissionSubmitted with the mission id, but that update
-- matched learner_missions by row id, so it silently changed nothing. Every mission
-- ever submitted therefore stayed 'open'.
--
-- Two consequences, both visible to a learner:
--   1. the home screen kept advertising a mission that was already sent
--   2. the partial unique index allows one open mission per learner, so the next
--      mission could never open
--
-- This corrects the historical rows once. It is written to be idempotent: running
-- it again matches nothing.

update learner_missions lm
set status = 'submitted',
    closed_reason = 'submitted'
where lm.status = 'open'
  and exists (
    select 1
    from mission_submissions ms
    where ms.learner_id = lm.learner_id
      and ms.mission_id = lm.mission_id
      and ms.status in ('submitted', 'reviewed', 'auto_accepted')
  );

-- A reviewed or auto accepted submission means the mission is done, not merely
-- submitted. Bringing those rows to their final state keeps the learner's list
-- honest. The closed reason stays 'submitted', which is the value the enum has
-- for this path; there is no separate 'reviewed' reason.
update learner_missions lm
set status = 'reviewed',
    closed_reason = 'submitted'
where lm.status = 'submitted'
  and exists (
    select 1
    from mission_submissions ms
    where ms.learner_id = lm.learner_id
      and ms.mission_id = lm.mission_id
      and ms.status in ('reviewed', 'auto_accepted')
  );