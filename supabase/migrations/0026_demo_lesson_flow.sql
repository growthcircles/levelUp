-- 0026_demo_lesson_flow.sql
--
-- Demo-readiness for the Essentials of Merchandising lesson:
--   * assessment questions are flagged so they stay out of the practice pool
--   * correct and incorrect feedback wording is stored separately (the seed
--     previously stored only the incorrect text in `explanation`)
--   * TRY activities carry their own issue options
--   * subtopics get row level security ENABLED (0023 only forced it; force
--     without enable leaves row level security off)

alter table questions add column if not exists is_assessment boolean not null default false;
alter table questions add column if not exists feedback_correct text;
alter table questions add column if not exists feedback_incorrect text;

alter table activities add column if not exists issue_options jsonb;

alter table subtopics enable row level security;
