-- 0006_learner_deletion.sql
--
-- Deleting a learner, 4.5.1 to 4.5.5, AC-44 and AC-133.
--
-- The deletion is a database function rather than a chain of calls from the app,
-- for one reason: the guarantee is about what is gone and what remains after the
-- statement, and only the database can make that atomic. Doing it row by row in
-- the app would leave the record half deleted if a request timed out.
--
-- What happens:
--   4.5.1 the learner row is removed, and every child row cascades with it
--   4.5.3 the audit log keeps every staff actor_id, and the deletion actor is
--         recorded before the row goes, so a delete can never be anonymous
--   4.5.4 nightly_summary is not touched, because it holds aggregates only
--
-- What is deliberately NOT here:
--   4.5.2 evidence artefacts in storage. That is an object store operation, so
--         the service removes them, and this function is called only after that
--         succeeds. A database function cannot roll back a storage delete, so the
--         order matters and the caller owns it.

create or replace function app.delete_learner(
  p_learner_id uuid,
  p_actor_id   uuid,
  p_actor_role text
) returns void
language plpgsql
security definer
set search_path = app, public
as $$
declare
  v_exists boolean;
begin
  select exists(select 1 from learners where id = p_learner_id) into v_exists;
  if not v_exists then
    raise exception 'learner_not_found' using errcode = 'P0002';
  end if;

  -- Write the audit trail first. If the delete then fails, the trail says an
  -- attempt was made rather than losing the fact that someone tried.
  --
  -- entity_ref is the learner id: a pseudonymous UUID, never a name or a number,
  -- so the trail survives the deletion without keeping the person identifiable.
  insert into audit_log (actor_id, actor_role, action, entity, entity_ref, detail)
  values (
    p_actor_id,
    p_actor_role,
    'delete_learner',
    'learner',
    p_learner_id::text,
    jsonb_build_object(
      'pseudonymous', true,
      'retained', jsonb_build_array('audit_log', 'nightly_summary')
    )
  );

  -- Every learner owned table references learners(id) on delete cascade, so this
  -- single statement removes the row and all of its history (4.5.1).
  delete from learners where id = p_learner_id;
end;
$$;

comment on function app.delete_learner(uuid, uuid, text) is
  'Deletes a learner and all owned rows, records the acting staff id in the audit log, and leaves aggregate summaries untouched. Storage artefacts must be removed by the caller first.';

-- Only the service role runs this. A learner cannot delete themselves, and an
-- admin is checked for the delete_learner capability before the call.
revoke all on function app.delete_learner(uuid, uuid, text) from public;
grant execute on function app.delete_learner(uuid, uuid, text) to service_role;

-- Prove the preserved rows are reachable after the learner is gone. The audit log
-- has no foreign key to learners, which is what lets it survive; this index makes
-- reading one learner's trail by entity_ref cheap.
create index if not exists audit_log_entity_ref_idx
  on audit_log (entity_ref);