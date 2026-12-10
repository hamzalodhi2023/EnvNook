-- EnvNook audit coverage and schema assertions.
--
-- Run after 20261210000400_rls_fixes.sql.
--
-- The audit trigger in 002000 only knew the JWT path, so every CLI write (the
-- Edge Function uses the service role, which has no `sub`) was skipped. This
-- migration:
--   * teaches `write_audit_log()` to take the owner from the row when there is
--     no JWT, so CLI pushes are recorded
--   * records version writes, which are the real "values changed" event
--   * checks that all 8 tables still have RLS enabled and forced, and at least
--     one policy each
--
-- Audit rows hold no secret value and no variable name.

begin;

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
  uid text;
  target text;
begin
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  -- Browser writes carry the Clerk sub. Service-role writes (the CLI API) do
  -- not, so fall back to the owner stored on the row.
  uid := coalesce(public.current_user_id(), row_data ->> 'user_id');

  if uid is null then
    return coalesce(new, old);
  end if;

  target := coalesce(row_data ->> 'id', row_data ->> 'user_id');

  insert into public.audit_logs (user_id, action, target_type, target_id, metadata)
  values (
    uid,
    lower(tg_op),
    tg_table_name,
    target,
    jsonb_build_object('table', tg_table_name)
  );

  return coalesce(new, old);
end;
$$;

revoke all on function public.write_audit_log() from public, anon;

-- One audit row per saved version. A push deletes and re-inserts variables, so
-- this keeps the log small and readable.
drop trigger if exists environment_versions_audit on public.environment_versions;
create trigger environment_versions_audit
  after insert on public.environment_versions
  for each row execute function public.write_audit_log();

-- --------------------------------------------------------- assertions ------

do $$
declare
  missing_rls text[] := '{}';
  missing_policy text[] := '{}';
  table_name text;
  tables text[] := array[
    'profiles',
    'projects',
    'environments',
    'encrypted_variables',
    'environment_versions',
    'devices',
    'backups',
    'audit_logs'
  ];
begin
  foreach table_name in array tables loop
    if not exists (
      select 1
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = table_name
        and c.relkind = 'r'
        and c.relrowsecurity
        and c.relforcerowsecurity
    ) then
      missing_rls := missing_rls || table_name;
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = table_name
    ) then
      missing_policy := missing_policy || table_name;
    end if;
  end loop;

  if array_length(missing_rls, 1) > 0 then
    raise exception 'RLS is not enabled and forced on: %', array_to_string(missing_rls, ', ');
  end if;

  if array_length(missing_policy, 1) > 0 then
    raise exception 'No policy on: %', array_to_string(missing_policy, ', ');
  end if;

  -- Guard against a plaintext value column being added later.
  if exists (
    select 1
    from information_schema.columns cols
    where cols.table_schema = 'public'
      and cols.table_name = any(tables)
      and cols.column_name in ('value', 'plaintext', 'secret_value', 'password', 'passphrase')
  ) then
    raise exception 'A plaintext secret column exists in public';
  end if;
end;
$$;

commit;
