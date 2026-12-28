-- Questions need an authoring order, like topics and missions, so the
-- read path can order them deterministically.
alter table questions
  add column if not exists sort_order int not null default 0;
