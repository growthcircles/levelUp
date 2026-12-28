-- 0015_questions_legacy_columns_nullable.sql
--
-- Let a question exist without the single choice columns.
--
-- 0011 added body and answer but left options and correct_index NOT NULL, because
-- every existing row had them. A multi select or fill the blank question has no
-- correct_index and no options, so it could not be stored at all.
--
-- The read path still prefers the legacy pair for single choice, which is why they
-- are kept. They are simply no longer mandatory.

alter table questions
  alter column options drop not null,
  alter column correct_index drop not null;

-- A single choice question still needs both, so the requirement moves to a
-- conditional one rather than disappearing.
alter table questions
  drop constraint if exists questions_single_choice_has_legacy_columns;

alter table questions
  add constraint questions_single_choice_has_legacy_columns
  check (
    question_type <> 'single_choice'
    or (options is not null and correct_index is not null)
  );

comment on column questions.options is
  'Legacy single choice options. Required only when question_type is single_choice.';