-- 0004_email_identity.sql
--
-- Email as a second way in.
--
-- The learner model assumed a mobile number only, because frontline staff often
-- have no work email. That was right for the frontline persona and wrong as a
-- general rule: office based staff expect to sign in with an email address and
-- to reset their own password.
--
-- So email is added as an alternative identity, never a replacement. A learner
-- may have a mobile, an email, or both. Requiring email would break the
-- frontline case, which is the reason a rule forbidding it would be just as
-- wrong.
--
-- The Supabase auth user keeps a single identity. For a mobile learner that is
-- the synthetic address on learners.levelup.invalid. For an email learner it is
-- their real address.

alter table learners
  add column if not exists email text,
  add column if not exists email_verified_at timestamptz;

-- Addresses are compared case-insensitively. A citext extension would do this
-- more cleanly but needs a superuser on a hosted project, so a functional index
-- does the same job with no extension.
create unique index if not exists learners_email_live_unique
  on learners (lower(email))
  where released_at is null and email is not null;

-- At least one identity must exist. A record with neither cannot sign in, so it
-- is a data error rather than a state worth allowing.
alter table learners
  drop constraint if exists learners_has_identity;

alter table learners
  add constraint learners_has_identity
  check (mobile_e164 is not null or email is not null);

-- Password reset tokens.
--
-- A single use token, hashed at rest, with a short life. The plain token only
-- ever exists in the email we send and in the URL the learner clicks.
create table if not exists password_resets (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references learners(id) on delete cascade,
  token_hash   text not null,
  expires_at   timestamptz not null,
  used_at      timestamptz,
  requested_ip text,
  created_at   timestamptz not null default now()
);

create index if not exists password_resets_learner_idx
  on password_resets (learner_id);

create index if not exists password_resets_expiry_idx
  on password_resets (expires_at);

-- RLS off for this table: only the service role touches it, from server routes.
alter table password_resets enable row level security;

comment on table password_resets is
  'Single use password reset tokens. Read and written only by the service role.';