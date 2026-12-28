-- 0021_spec_demo_entities.sql
--
-- Adds the tables needed by the "Essentials of Merchandising" demo spec:
-- activities (TRY / SHOW definitions), quiz rounds with answer attempts,
-- TRY submissions, SHOW submissions, pre/post assessment attempts,
-- demo settings and video completions.
--
-- Conventions follow the existing schema: snake_case columns, uuid primary
-- keys, timestamptz, and foreign keys to learners(id), topics(id) and
-- questions(id). Learner data is written through the server (service role),
-- which bypasses RLS; the tables have RLS enabled with no learner policy,
-- matching the "no learner policy on learner data" decision in 0002.

-- ------------------------------------------------------------------- enums
create type quiz_round_status as enum ('pending', 'in_progress', 'completed');
create type try_completion_status as enum ('completed', 'tried_need_help', 'unable');
create type show_submission_status as enum ('submitted', 'rejected');
create type assessment_phase as enum ('pre', 'post');

-- ---------------------------------------------------------------- activities
-- TRY and SHOW definitions for the demo (spec sections 5 and 6).
create table activities (
  id          uuid primary key default gen_random_uuid(),
  programme_id uuid not null references programmes(id) on delete cascade,
  kind        text not null check (kind in ('try', 'show')),
  title       text not null,
  instructions text not null,
  checklist   jsonb,
  status      content_status not null default 'draft'
);

-- ----------------------------------------------------------------- quiz_rounds
-- One row per learner per topic per round. question_ids holds the chosen
-- question ids (8 for round 1, 8 for round 2: 6 fresh + 2 repeats).
create table quiz_rounds (
  id              uuid primary key default gen_random_uuid(),
  learner_id      uuid not null references learners(id) on delete cascade,
  topic_id        uuid not null references topics(id) on delete cascade,
  round_index     int not null check (round_index in (1, 2)),
  question_ids    uuid[] not null,
  status          quiz_round_status not null default 'pending',
  selection_seed  int,
  started_at      timestamptz not null default now(),
  completed_at    timestamptz,
  constraint quiz_rounds_unique
    unique (learner_id, topic_id, round_index)
);

-- --------------------------------------------------------------- answer_attempts
-- One row per answered question in a quiz round.
create table answer_attempts (
  id          uuid primary key default gen_random_uuid(),
  round_id    uuid not null references quiz_rounds(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  response    jsonb not null default '[]',
  is_correct  boolean not null,
  confidence  confidence_level not null,
  submitted_at timestamptz not null default now(),
  constraint answer_attempts_unique
    unique (round_id, question_id)
);

-- --------------------------------------------------------------- try_submissions
-- Spec section 5: TRY "Check Our Shelf Space".
create table try_submissions (
  id                uuid primary key default gen_random_uuid(),
  learner_id        uuid not null references learners(id) on delete cascade,
  activity_id       uuid not null references activities(id) on delete cascade,
  completion_status try_completion_status not null,
  issue_type        text,
  note              text,
  submitted_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- show_submissions
-- Spec section 6: SHOW "Show Our Shelf Space".
create table show_submissions (
  id              uuid primary key default gen_random_uuid(),
  learner_id      uuid not null references learners(id) on delete cascade,
  activity_id     uuid not null references activities(id) on delete cascade,
  photo_object_key text,
  checklist       jsonb not null default '[]',
  note            text,
  status          show_submission_status not null default 'submitted',
  submitted_at    timestamptz not null default now()
);

-- ------------------------------------------------------- assessment_attempts
-- Spec section 7: pre and post assessments, each five of the baseline
-- questions. score is the number of correct answers out of 5.
create table assessment_attempts (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  phase        assessment_phase not null,
  question_ids uuid[] not null,
  answers      jsonb not null default '[]',
  confidence   jsonb not null default '[]',
  score        int not null,
  completed_at timestamptz
);

-- --------------------------------------------------------------- demo_settings
-- Single row: demoMode, adminOnlyControlsEnabled, contentVersion.
create table demo_settings (
  id                          int primary key default 1,
  demo_mode                   boolean not null default false,
  admin_only_controls_enabled boolean not null default false,
  content_version              int not null default 1
);

-- ------------------------------------------------------------- video_completions
-- Spec section 3: video completion events for the subtopic WATCH video.
create table video_completions (
  id             uuid primary key default gen_random_uuid(),
  learner_id     uuid not null references learners(id) on delete cascade,
  topic_id       uuid references topics(id) on delete set null,
  video_asset_id text not null,
  completed_at   timestamptz not null default now()
);

-- ------------------------------------------------------------------ indexes
create index activities_programme_idx on activities (programme_id);
create index quiz_rounds_learner_idx on quiz_rounds (learner_id);
create index quiz_rounds_topic_idx on quiz_rounds (topic_id);
create index answer_attempts_round_idx on answer_attempts (round_id);
create index answer_attempts_question_idx on answer_attempts (question_id);
create index try_submissions_learner_idx on try_submissions (learner_id);
create index try_submissions_activity_idx on try_submissions (activity_id);
create index show_submissions_learner_idx on show_submissions (learner_id);
create index show_submissions_activity_idx on show_submissions (activity_id);
create index assessment_attempts_learner_idx on assessment_attempts (learner_id);
create index assessment_attempts_phase_idx on assessment_attempts (phase);
create index video_completions_learner_idx on video_completions (learner_id);

-- ----------------------------------------------------------------------- RLS
-- The runner wraps each migration in a transaction, so this file must not
-- contain its own begin/commit. RLS is enabled for the new tables,
-- matching the "no learner policy on learner data" decision in 0002.
-- Learners reach this data through the server (service role), which
-- bypasses RLS.
alter table activities enable row level security;
alter table quiz_rounds enable row level security;
alter table answer_attempts enable row level security;
alter table try_submissions enable row level security;
alter table show_submissions enable row level security;
alter table assessment_attempts enable row level security;
alter table demo_settings enable row level security;
alter table video_completions enable row level security;
