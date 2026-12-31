-- 0029_points_ledger_programme.sql
--
-- Per-course leaderboards: attribute every points row to a programme.
--
-- Adds points_ledger.programme_id, backfills what can be derived from the
-- source row (attempt → question → programme, or DailyChallenge → programme)
-- and indexes the weekly per-programme read. New awards stamp the column from
-- the DailyChallenge being completed.

alter table points_ledger
  add column if not exists programme_id uuid references programmes(id) on delete set null;

-- correct / confident_first rows are keyed on the attempt; the attempt points
-- at the question, and the question carries the programme.
update points_ledger pl
set programme_id = q.programme_id
from attempts a
join questions q on q.id = a.question_id
where pl.programme_id is null
  and pl.source_type in ('correct', 'confident_first')
  and pl.source_id = a.id;

-- DailyChallenge completion and streak rows are keyed on the challenge itself.
update points_ledger pl
set programme_id = dc.programme_id
from "DailyChallenges" dc
where pl.programme_id is null
  and pl.source_type in ('DailyChallenge_complete', 'burst_complete', 'streak_day')
  and pl.source_id = dc.id;

create index if not exists points_ledger_programme_week_idx
  on points_ledger (programme_id, awarded_at desc);
