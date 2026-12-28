-- 0023_subtopics.sql
--
-- Adds the subtopic level: each lesson (topic) can have subtopics. Only one
-- subtopic per lesson is fully built in the demo ("Protecting Our Shelf
-- Space" inside "Managing Our Shelves"). Activities (TRY/SHOW) and video
-- completions link to the subtopic.

-- ---------------------------------------------------------------- subtopics
create table subtopics (
  id          uuid primary key default gen_random_uuid(),
  topic_id    uuid not null references topics(id) on delete cascade,
  name        text not null,
  sort_order  int not null default 0,
  content_status content_status not null default 'draft',
  constraint subtopics_topic_sort_unique unique (topic_id, sort_order)
);

create index subtopics_topic_idx on subtopics (topic_id);

-- Activities belong to a subtopic.
alter table activities add column if not exists subtopic_id uuid references subtopics(id) on delete set null;

-- Video completions belong to a subtopic.
alter table video_completions add column if not exists subtopic_id uuid references subtopics(id) on delete set null;

-- ------------------------------------------------------------------- RLS
alter table subtopics force row level security;
