-- 0013_ai_course_builder.sql
--
-- Source documents, generation runs, and the items a run produces.
--
-- The shape encodes the one rule that matters: generated content is never a
-- question. It is a proposal in `generation_items`, which a person accepts, edits
-- or rejects. Only acceptance writes a row into `questions`. Nothing generated can
-- reach a learner without that step, and nothing accepted can publish without the
-- existing dual control gate.
--
-- Every item also stores the verbatim quote it was derived from, so a reviewer can
-- check the claim against the source instead of trusting the model.

create type generation_status as enum ('queued', 'running', 'succeeded', 'failed');

create type generation_item_status as enum ('pending', 'accepted', 'rejected');

create table source_documents (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organisations(id) on delete cascade,
  programme_id      uuid references programmes(id) on delete set null,
  filename          text not null,
  mime_type         text not null,
  byte_size         int not null,
  page_count        int,
  char_count        int not null,
  -- The extracted plain text, kept so a review can re-check a quote without
  -- another upload and without the original file.
  text              text not null,
  -- Set when the document was too large or unreadable, so a reviewer knows why a
  -- run used only part of it.
  truncated         boolean not null default false,
  uploaded_by       uuid references admins(id) on delete set null,
  created_at        timestamptz not null default now()
);

create index source_documents_org_idx on source_documents (org_id, created_at desc);

create table generation_jobs (
  id                  uuid primary key default gen_random_uuid(),
  source_document_id  uuid not null references source_documents(id) on delete cascade,
  programme_id        uuid not null references programmes(id) on delete cascade,
  org_id              uuid not null references organisations(id) on delete cascade,
  status              generation_status not null default 'queued',
  model               text not null,
  -- How many topics and questions the run was asked for, so a result can be judged
  -- against the request.
  requested_topics    int not null,
  requested_per_topic int not null,
  prompt_tokens       int not null default 0,
  output_tokens       int not null default 0,
  error               text,
  created_by          uuid references admins(id) on delete set null,
  created_at          timestamptz not null default now(),
  finished_at         timestamptz
);

create index generation_jobs_org_idx on generation_jobs (org_id, created_at desc);

create table generation_items (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references generation_jobs(id) on delete cascade,
  question_type question_type not null,
  topic_title   text not null,
  stem          text not null,
  body          jsonb not null,
  answer        jsonb not null,
  explanation   text not null,
  teachback     text,
  difficulty    int not null check (difficulty between 1 and 3),
  -- Where the item came from: { quote, page, topicTitle }.
  citation      jsonb not null,
  -- The linter's verdict at generation time, so a reviewer sees the same warnings
  -- the publish gate will.
  lint          jsonb,
  status        generation_item_status not null default 'pending',
  -- Set when a reviewer accepts, so the item and the question are linked.
  question_id   uuid references questions(id) on delete set null,
  reviewed_by   uuid references admins(id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  constraint generation_items_citation_is_object check (jsonb_typeof(citation) = 'object')
);

create index generation_items_job_idx on generation_items (job_id, status);

comment on table generation_items is
  'Proposed content from a document. Not a question until a person accepts it.';
comment on column generation_items.citation is
  'The verbatim source quote and page the item was derived from, for review and anti hallucination checks.';

-- The same document should not be suggested twice into one programme.
create unique index source_documents_programme_file_idx
  on source_documents (programme_id, filename, char_count)
  where programme_id is not null;