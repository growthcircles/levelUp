-- 0012_questions_typed_backfill_trigger.sql
--
-- Keep writes that predate the type columns working.
--
-- 0011 made body and answer required, but plenty of code and every test fixture
-- still inserts only `options` and `correct_index`. Rather than rewrite all of it
-- at once, a trigger derives the typed columns from the legacy pair when they are
-- absent. New code sets body and answer directly and the trigger does nothing.
--
-- This is the other half of an expand step: the new shape is authoritative, and
-- the old shape keeps working until the read path is migrated and the legacy
-- columns are dropped.

create or replace function app.questions_fill_typed_columns()
returns trigger
language plpgsql
as $$
begin
  if new.body is null and new.options is not null then
    new.body := jsonb_build_object('options', new.options);
  end if;

  if new.answer is null and new.correct_index is not null then
    new.answer := jsonb_build_object('correctIndex', new.correct_index);
  end if;

  return new;
end;
$$;

drop trigger if exists questions_fill_typed on questions;

create trigger questions_fill_typed
  before insert or update on questions
  for each row
  execute function app.questions_fill_typed_columns();

comment on function app.questions_fill_typed_columns() is
  'Derives body and answer from the legacy options and correct_index when a write does not set them.';