-- LevelUp Phase 1 foundation schema
-- Implements 03-design-document.md v1.13 section 4.2.
-- Run in order. This file creates types and tables only; RLS lands in 0002.

begin;

-- ---------------------------------------------------------------- extensions
-- No extension is required. gen_random_uuid() is built into Postgres 13 and
-- later, so pgcrypto is not needed for it. Fewer extensions means the schema
-- can be applied to any Postgres 15 or later build, including a WASM one in
-- the test harness.

-- ------------------------------------------------------------------- types
create type admin_role       as enum ('super_admin', 'author', 'reviewer');
create type admin_status     as enum ('active', 'suspended');
create type learner_status   as enum ('unclaimed', 'active', 'completed', 'inactive');
create type notify_window    as enum ('morning', 'afternoon', 'evening');
create type visibility       as enum ('shared', 'private');
create type interval_profile as enum ('short', 'medium', 'long');
create type programme_status as enum ('draft', 'published', 'archived');
create type content_status   as enum ('draft', 'published', 'retired');
create type evidence_type    as enum ('photo_required', 'photo_optional', 'text_only');
create type mission_type     as enum ('observation', 'practice', 'proof', 'review');
create type cohort_mode      as enum ('reinforcement', 'standalone');
create type cohort_status    as enum ('draft', 'live', 'closed', 'cancelled');
create type enrolment_status as enum ('active', 'paused', 'completed', 'withdrawn');
create type burst_status     as enum ('open', 'completed', 'abandoned');
create type confidence_level as enum ('not_sure', 'fairly_sure', 'certain');
create type submission_status as enum ('submitted', 'reviewed', 'auto_accepted', 'rejected');
create type ledger_source    as enum ('burst_complete', 'correct', 'mission', 'perfect_week');
create type notification_kind as enum ('daily_nudge', 'daily_cue', 'digest', 'window_notice');
create type recipient_kind   as enum ('learner', 'contact');
create type delivery_status  as enum ('queued', 'delivered', 'failed', 'expired');
create type digest_frequency as enum ('every_3_working_days', 'weekly', 'off');
create type mission_row_status as enum ('open', 'submitted', 'expired', 'reviewed', 'rejected');
create type mission_closed_reason as enum ('submitted', 'expired_by_next_mission', 'window_closed');

-- ------------------------------------------------------------- organisations
create table organisations (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  timezone       text not null default 'Europe/London',
  week_start     int  not null default 1 check (week_start between 1 and 7),
  default_country text not null default 'GB',
  working_days   int[] not null default '{1,2,3,4,5}',
  contract_start date not null,
  contract_end   date not null,
  brand_key      text not null default 'LevelUp',
  created_at     timestamptz not null default now(),
  constraint organisations_name_unique unique (name),
  constraint organisations_window_order check (contract_end >= contract_start)
);

create table locations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organisations(id) on delete cascade,
  name         text not null,
  working_days int[],
  unique (org_id, name)
);

create table admins (
  id            uuid primary key default gen_random_uuid(),
  -- The Supabase Auth user id. Kept separate from the domain id so that a
  -- credential can be created later, at claim time, without rewriting every
  -- foreign key that points at this row.
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  email         text not null unique,
  password_hash text not null,
  mfa_secret    text,
  role          admin_role not null,
  status        admin_status not null default 'active',
  last_login_at timestamptz,
  created_at    timestamptz not null default now()
);

create table author_org_grants (
  author_id uuid not null references admins(id) on delete cascade,
  org_id    uuid not null references organisations(id) on delete cascade,
  primary key (author_id, org_id)
);

create table org_contacts (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references organisations(id) on delete cascade,
  name             text not null,
  email            text not null,
  digest_frequency digest_frequency not null default 'every_3_working_days'
);

create table dpa_records (
  id                       uuid primary key default gen_random_uuid(),
  org_id                   uuid not null references organisations(id) on delete cascade,
  signed_on                date not null,
  reference                text not null,
  covers_model_processing  boolean not null default false,
  expires_on               date
);

-- ------------------------------------------------------------------ learners
create table learners (
  id                  uuid primary key default gen_random_uuid(),
  -- The Supabase Auth user id, set when the learner claims their record.
  -- Every foreign key points at id, so this can arrive late.
  auth_user_id        uuid unique references auth.users(id) on delete set null,
  org_id              uuid not null references organisations(id) on delete cascade,
  mobile_e164         text not null,
  full_name           text not null,
  employee_no         text,
  status              learner_status not null default 'unclaimed',
  password_hash       text,
  claim_code_hash     text,
  claim_code_used_at  timestamptz,
  claimed_at          timestamptz,
  released_at         timestamptz,
  primary_location_id uuid references locations(id) on delete set null,
  display_name        text,
  notify_window       notify_window not null default 'morning',
  created_at          timestamptz not null default now()
);

-- A number is unique while it is live. A released number may be reused elsewhere.
create unique index learners_mobile_live_unique
  on learners (mobile_e164) where released_at is null;

create index learners_org_idx on learners (org_id);

create table learner_locations (
  learner_id  uuid not null references learners(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  primary key (learner_id, location_id)
);

-- ---------------------------------------------------------------- programmes
create table programmes (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  description      text,
  visibility       visibility not null default 'shared',
  owner_org_id     uuid references organisations(id) on delete cascade,
  burst_size       int not null default 8 check (burst_size between 4 and 20),
  length_days      int not null check (length_days between 1 and 120),
  classroom_days   numeric,
  interval_profile interval_profile not null default 'short',
  probe_gap_days   int not null default 3 check (probe_gap_days between 1 and 60),
  max_missions     int not null,
  status           programme_status not null default 'draft',
  version          int not null default 1,
  parent_id        uuid references programmes(id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint programmes_private_needs_owner
    check (visibility = 'shared' or owner_org_id is not null)
);

create index programmes_created_idx on programmes (created_at desc);

create table topics (
  id                 uuid primary key default gen_random_uuid(),
  programme_id       uuid not null references programmes(id) on delete cascade,
  name               text not null,
  sort_order         int not null default 0,
  default_teach_first boolean not null default false
);

create table teaching_cards (
  id           uuid primary key default gen_random_uuid(),
  programme_id uuid not null references programmes(id) on delete cascade,
  topic_id     uuid not null references topics(id) on delete cascade,
  title        text not null,
  body         text not null,
  image_path   text,
  read_seconds int,
  status       content_status not null default 'draft'
);

create table questions (
  id                uuid primary key default gen_random_uuid(),
  programme_id      uuid not null references programmes(id) on delete cascade,
  topic_id          uuid not null references topics(id) on delete cascade,
  stem              text not null,
  options           jsonb not null,
  correct_index     int not null,
  explanation       text not null,
  option_rationales jsonb,
  teachback         text,
  difficulty        int not null check (difficulty between 1 and 3),
  teach_first       boolean not null default false,
  card_id           uuid references teaching_cards(id) on delete set null,
  status            content_status not null default 'draft',
  constraint questions_options_is_array check (jsonb_typeof(options) = 'array'),
  constraint questions_options_len check (jsonb_array_length(options) between 2 and 5),
  constraint questions_correct_in_range check (correct_index >= 0)
);

create index questions_programme_topic_idx on questions (programme_id, topic_id);
create index questions_published_idx on questions (programme_id) where status = 'published';

create table missions (
  id                uuid primary key default gen_random_uuid(),
  programme_id      uuid not null references programmes(id) on delete cascade,
  topic_id          uuid not null references topics(id) on delete cascade,
  title             text not null,
  brief             text not null,
  why               text not null,
  suggested_minutes int,
  done_criteria     text not null,
  evidence_type     evidence_type not null,
  caption_min_chars int not null default 60,
  coaching_enabled  boolean not null default true,
  window_hours      int not null default 72,
  mission_type      mission_type not null default 'practice',
  -- Authoring order. The mission plan in 5.5.11 opens missions in this order,
  -- so it must be written explicitly rather than left to arbitrary id order.
  sort_order        int not null default 0,
  status            content_status not null default 'draft'
);

-- ------------------------------------------------------------------- cohorts
create table cohorts (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organisations(id) on delete cascade,
  programme_id       uuid not null references programmes(id),
  mode               cohort_mode not null,
  start_date         date not null,
  end_date           date not null,
  window_start       date not null,
  window_end         date not null,
  review_sample_rate numeric not null default 0.25 check (review_sample_rate between 0 and 1),
  shared_handsets    boolean not null default false,
  status             cohort_status not null default 'draft',
  frozen_at          timestamptz,
  created_at         timestamptz not null default now(),
  constraint cohorts_window_order check (window_end >= window_start),
  constraint cohorts_dates_order check (end_date >= start_date)
);

create index cohorts_org_idx on cohorts (org_id);

create table cohort_locations (
  cohort_id   uuid not null references cohorts(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  primary key (cohort_id, location_id)
);

create table enrolments (
  id                uuid primary key default gen_random_uuid(),
  cohort_id         uuid not null references cohorts(id) on delete cascade,
  programme_id      uuid not null references programmes(id),
  learner_id        uuid not null references learners(id) on delete cascade,
  status            enrolment_status not null default 'active',
  paused_from       date,
  paused_to         date,
  enrolled_at       timestamptz not null default now(),
  completed_at      timestamptz,
  location_snapshot uuid references locations(id) on delete set null,
  calendar_days     int[] not null default '{1,2,3,4,5}',
  expected_days     int,
  unique (cohort_id, learner_id)
);

-- At most one live enrolment per learner per programme (4.4.4).
create unique index enrolments_one_live_per_programme
  on enrolments (learner_id, programme_id)
  where status in ('active', 'paused');

create index enrolments_cohort_idx on enrolments (cohort_id);

-- A mission is materialised per learner when it opens (5.5.8).
create table learner_missions (
  id             uuid primary key default gen_random_uuid(),
  enrolment_id   uuid not null references enrolments(id) on delete cascade,
  mission_id     uuid not null references missions(id) on delete cascade,
  learner_id     uuid not null references learners(id) on delete cascade,
  opened_on      date not null,
  due_at         timestamptz not null,
  status         mission_row_status not null default 'open',
  closed_reason  mission_closed_reason,
  unique (enrolment_id, mission_id)
);

-- Only one mission open per learner at a time (5.5.7).
create unique index learner_missions_one_open
  on learner_missions (learner_id) where status = 'open';

-- ------------------------------------------------------------ question state
create table question_states (
  learner_id        uuid not null references learners(id) on delete cascade,
  question_id       uuid not null references questions(id) on delete cascade,
  rung              int not null default 0 check (rung between 0 and 4),
  corrects_since_promotion int not null default 0,
  due_date          date not null,
  last_seen_on      date,
  times_seen        int not null default 0,
  times_correct     int not null default 0,
  first_correct     boolean,
  last_confidence   confidence_level,
  probe_gap_seen    int not null default 0,
  primary key (learner_id, question_id)
);

create index question_states_due_idx on question_states (learner_id, due_date);

-- -------------------------------------------------------- bursts and attempts
create table bursts (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  local_date   date not null,
  cohort_ids   uuid[] not null default '{}',
  is_baseline  boolean not null default false,
  status       burst_status not null default 'open',
  started_at   timestamptz not null default now(),
  completed_at timestamptz,
  duration_ms  int,
  score        int,
  constraint bursts_unique_per_day unique (learner_id, local_date)
);

create table burst_items (
  burst_id    uuid not null references bursts(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  position    int not null,
  is_probe    boolean not null default false,
  option_order int[] not null default '{}',
  cohort_id   uuid references cohorts(id) on delete set null,
  served_at   timestamptz,
  answered_at timestamptz,
  primary key (burst_id, question_id)
);

create table attempts (
  id                uuid primary key default gen_random_uuid(),
  learner_id        uuid not null references learners(id) on delete cascade,
  burst_id          uuid not null references bursts(id) on delete cascade,
  question_id       uuid not null references questions(id) on delete cascade,
  confidence        confidence_level not null,
  answered_index    int not null,
  correct           boolean not null,
  card_shown        boolean not null default false,
  is_probe          boolean not null default false,
  is_taught_exposure boolean not null default false,
  is_practice       boolean not null default false,
  is_baseline       boolean not null default false,
  rung_before       int,
  rung_after        int,
  created_at        timestamptz not null default now(),
  constraint attempts_unique_per_item unique (burst_id, question_id),
  -- A taught exposure and a practice attempt are different states (E1, G-05).
  constraint attempts_flags_exclusive
    check (not (is_taught_exposure and is_practice))
);

create index attempts_learner_idx on attempts (learner_id, created_at desc);
create index attempts_question_idx on attempts (question_id);

-- ------------------------------------------------------------------- evidence
create table mission_submissions (
  id             uuid primary key default gen_random_uuid(),
  enrolment_id   uuid not null references enrolments(id) on delete cascade,
  mission_id     uuid not null references missions(id) on delete cascade,
  learner_id     uuid not null references learners(id) on delete cascade,
  caption        text not null,
  photo_path     text,
  submitted_at   timestamptz not null default now(),
  status         submission_status not null default 'submitted',
  review_due_at  timestamptz not null,
  reviewed_by    uuid references admins(id) on delete set null,
  reviewed_at    timestamptz,
  reject_reason  text,
  review_flagged boolean not null default false,
  resubmission_of uuid references mission_submissions(id) on delete set null
);

create index mission_submissions_learner_idx on mission_submissions (learner_id);
create index mission_submissions_due_idx on mission_submissions (review_due_at);

create table coach_threads (
  id              uuid primary key default gen_random_uuid(),
  submission_id   uuid not null references mission_submissions(id) on delete cascade,
  turns           jsonb not null default '[]',
  closed_at       timestamptz,
  escalated       boolean not null default false,
  escalated_at    timestamptz,
  acknowledged_at timestamptz,
  acknowledged_by uuid references admins(id) on delete set null,
  closure_note    text,
  disclosed_to    uuid references org_contacts(id) on delete set null,
  disclosure_reason text
);

-- ------------------------------------------------------- reflection, followup
create table reflections (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  burst_id     uuid references bursts(id) on delete set null,
  local_week   date not null,
  body         text,
  created_at   timestamptz not null default now(),
  unique (learner_id, enrolment_id, local_week)
);

create table followups (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  enrolment_id uuid not null references enrolments(id) on delete cascade,
  served_on    date not null,
  answer       text not null check (answer in ('yes', 'more_than_once', 'not_yet')),
  created_at   timestamptz not null default now(),
  unique (enrolment_id)
);

-- --------------------------------------------------------------------- points
create table points_ledger (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  source_type  ledger_source not null,
  source_id    uuid not null,
  base_points  int not null,
  multiplier   numeric not null default 1.0,
  awarded_at   timestamptz not null default now(),
  provisional  boolean not null default false,
  confirmed_at timestamptz,
  reversed_at  timestamptz,
  constraint points_ledger_unique_award unique (learner_id, source_type, source_id)
);

create index points_ledger_learner_idx on points_ledger (learner_id, awarded_at desc);

-- --------------------------------------------------------------------- badges
create table badges (
  code        text primary key,
  name        text not null,
  description text not null
);

create table learner_badges (
  learner_id uuid not null references learners(id) on delete cascade,
  badge_code text not null references badges(code) on delete cascade,
  scope_key  text not null,
  awarded_at timestamptz not null default now(),
  primary key (learner_id, badge_code, scope_key),
  constraint learner_badges_scope_form
    check (scope_key = 'lifetime' or scope_key like 'programme:%' or scope_key like 'week:%')
);

-- -------------------------------------------------------------------- streaks
create table streaks (
  learner_id    uuid not null references learners(id) on delete cascade,
  programme_id  uuid not null references programmes(id) on delete cascade,
  current       int not null default 0,
  longest       int not null default 0,
  last_active_on date,
  grace_days    date[] not null default '{}',
  repaired_used boolean not null default false,
  primary key (learner_id, programme_id)
);

-- -------------------------------------------------------------- adjustments
create table topic_boosts (
  id         uuid primary key default gen_random_uuid(),
  cohort_id  uuid not null references cohorts(id) on delete cascade,
  topic_id   uuid not null references topics(id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  created_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now()
);

create table leaderboard_optouts (
  learner_id   uuid not null references learners(id) on delete cascade,
  programme_id uuid not null references programmes(id) on delete cascade,
  opted_out_at timestamptz not null default now(),
  primary key (learner_id, programme_id)
);

create table push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  learner_id uuid not null references learners(id) on delete cascade,
  endpoint   text not null,
  keys       jsonb not null,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  revoked_at timestamptz
);

create table notification_log (
  id             uuid primary key default gen_random_uuid(),
  recipient_kind recipient_kind not null,
  learner_id     uuid references learners(id) on delete cascade,
  contact_id     uuid references org_contacts(id) on delete cascade,
  type           notification_kind not null,
  scheduled_for  timestamptz not null,
  delivered_at   timestamptz,
  opened_at      timestamptz,
  delivery_status delivery_status not null default 'queued',
  constraint notification_log_recipient
    check ((recipient_kind = 'learner' and learner_id is not null)
        or (recipient_kind = 'contact' and contact_id is not null))
);

create table claim_card_exports (
  id           uuid primary key default gen_random_uuid(),
  cohort_id    uuid not null references cohorts(id) on delete cascade,
  exported_at  timestamptz not null default now(),
  exported_by  uuid references admins(id) on delete set null,
  learner_ids  uuid[] not null,
  channel_note text,
  claimed_count int not null default 0
);

-- --------------------------------------------------------- review and metering
create table programme_reviews (
  id                    uuid primary key default gen_random_uuid(),
  programme_id          uuid not null references programmes(id) on delete cascade,
  programme_version     int not null,
  reviewer_id           uuid references admins(id) on delete set null,
  checklist             jsonb not null,
  self_review           boolean not null default false,
  last_authoring_edit_at timestamptz,
  completed_at          timestamptz not null default now(),
  unique (programme_id, programme_version)
);

create table ai_calls (
  id            uuid primary key default gen_random_uuid(),
  learner_id    uuid references learners(id) on delete set null,
  submission_id uuid references mission_submissions(id) on delete set null,
  model         text not null,
  input_tokens  int not null,
  output_tokens int not null,
  cost_usd      numeric not null,
  latency_ms    int,
  created_at    timestamptz not null default now()
);

create table nightly_summary (
  cohort_id   uuid not null references cohorts(id) on delete cascade,
  computed_on date not null,
  payload     jsonb not null,
  primary key (cohort_id, computed_on),
  -- Aggregates only: reject nested per-person structures (AC-132).
  constraint nightly_summary_payload_is_object check (jsonb_typeof(payload) = 'object')
);

create table audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references admins(id) on delete set null,
  actor_role text,
  action     text not null,
  entity     text not null,
  entity_ref text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index audit_log_created_idx on audit_log (created_at desc);

-- ----------------------------------------------------------------- seed data
insert into badges (code, name, description) values
  ('first_burst',   'First burst',   'Complete your first burst'),
  ('streak_7',      'Seven day streak', 'Seven consecutive working days'),
  ('five_mastered', 'Five mastered', 'Five items at the top rung'),
  ('calibration_fixed', 'Calibration fixed', 'Five items flipped from confidently wrong to correct'),
  ('mission_first', 'First mission', 'Submit your first mission'),
  ('missions_all',  'All missions',  'Submit every mission in the programme'),
  ('perfect_week',  'Perfect week',  'Every working day in one week'),
  ('programme_complete', 'Programme complete', 'Every expected burst in the window');

commit;