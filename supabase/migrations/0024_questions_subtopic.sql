-- 0024_questions_subtopic.sql
--
-- Questions can belong to a subtopic (the spec's practice bank belongs to
-- "Protecting Our Shelf Space"). The legacy topic_id stays.

alter table questions add column if not exists subtopic_id uuid references subtopics(id) on delete set null;

create index if not exists questions_subtopic_idx on questions (subtopic_id);
