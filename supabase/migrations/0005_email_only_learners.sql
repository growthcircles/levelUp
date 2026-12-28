-- 0005_email_only_learners.sql
--
-- Allow a learner with no mobile number.
--
-- 0004 added email and a check that at least one identity exists, but left
-- mobile_e164 NOT NULL, so an email-only record could not actually be stored.
-- The check constraint was therefore unreachable for its main case.
--
-- Relaxing the column is what makes an office worker with an address and no
-- work phone a valid row. The check constraint still stops a record with neither.

alter table learners
  alter column mobile_e164 drop not null;

-- The live-number unique index already covers only rows where the number is
-- present, so several email-only learners can coexist.
comment on column learners.mobile_e164 is
  'Mobile number in E.164. Null for an email-only learner. At least one of mobile_e164 or email must be set.';