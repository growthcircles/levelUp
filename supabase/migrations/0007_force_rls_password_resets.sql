-- 0007_force_rls_password_resets.sql
--
-- The password_resets table was created in 0004 with RLS enabled but not forced.
-- Every table in this schema follows the same rule: enabled and forced, so even a
-- table owner cannot bypass its policies by accident. The schema test caught the
-- omission, which is what that test is for.
--
-- Only the service role touches this table, from server routes, and the service
-- role bypasses RLS by role rather than by policy. Forcing it therefore costs
-- nothing and keeps the invariant honest.

alter table password_resets force row level security;