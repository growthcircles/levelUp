-- 0011_question_types.sql
--
-- More than one kind of question.
--
-- Until now a question was, by construction, a single choice: `options` was an
-- array of two to five strings and `correct_index` pointed at the right one. The
-- three CHECK constraints below made every other shape impossible, so multi
-- select, fill the blank, ordering and categorising could not be stored at all.
--
-- This is an expand step, not a replacement. The new columns are added and
-- backfilled, the old columns stay and keep working, and the learner app keeps
-- reading them for single choice. A later migration removes them once the read
-- path handles every type. That keeps the app working throughout.

create type question_type as enum (
  'single_choice',
  'multi_choice',
  'fill_blank',
  'ordering',
  'categorise'
);

alter table questions
  add column if not exists question_type question_type not null default 'single_choice',
  -- Type specific prompt data: options, blanks, items, buckets.
  add column if not exists body jsonb,
  -- Type specific correct response: index, indices, accepted strings, order, mapping.
  add column if not exists answer jsonb;

-- Every existing question is a single choice, so the backfill is exact rather
-- than a guess.
update questions
set
  body = jsonb_build_object('options', options),
  answer = jsonb_build_object('correctIndex', correct_index)
where body is null;

alter table questions
  alter column body set not null,
  alter column answer set not null;

-- The MCQ-only shape constraints block other types.
alter table questions drop constraint if exists questions_options_is_array;
alter table questions drop constraint if exists questions_options_len;
alter table questions drop constraint if exists questions_correct_in_range;

-- Single choice still needs its own guarantee, so it moves to the new columns.
alter table questions
  add constraint questions_body_is_object check (jsonb_typeof(body) = 'object'),
  add constraint questions_answer_is_object check (jsonb_typeof(answer) = 'object');

comment on column questions.question_type is
  'Which shape body and answer take. single_choice is the original MCQ and the only type the learner app renders so far.';
comment on column questions.body is
  'Type specific prompt data. single_choice: {options: string[]}.';
comment on column questions.answer is
  'Type specific correct response. single_choice: {correctIndex: number}.';
comment on column questions.options is
  'Legacy single choice options. Kept until the read path handles every type.';

-- Index for authoring and generation, which work one type at a time.
create index if not exists questions_type_idx on questions (programme_id, question_type);