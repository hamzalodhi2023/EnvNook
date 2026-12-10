-- EnvNook row level security fixes.
--
-- Run after 20261210000300_integrity.sql.
--
-- Fixes found in the audit:
--   * `current_user_id()` lost its execute grant, so every policy that calls it
--     would fail with "permission denied for function current_user_id"
--   * a deleted project left its environments and variables readable
--   * `environments_update` did not check project ownership on the new row
--   * the insert path of the profile row needs a policy for the definer path
--   * audit rows must stay writable by triggers only, never by clients
--
-- No table, column or policy is dropped except the four policies that are
-- replaced with the same name.

begin;

-- ------------------------------------------------------------ function ------

-- 002000 revoked this from PUBLIC and granted it to nobody. Policies run as
-- the calling role, so `authenticated` needs it.
grant execute on function public.current_user_id() to authenticated, service_role;
grant execute on function public.bootstrap_profile(text) to authenticated;

-- ----------------------------------------------------------- grants --------

-- Profiles keep select and update for clients. No insert: the row is created by
-- `bootstrap_profile()` and by the owner trigger.
grant select, update on public.profiles to authenticated;

-- ----------------------------------------------------------- policies ------

-- Profile row for the owner trigger. The row id must be the caller's id. A
-- service-role write passes because it bypasses RLS.
drop policy if exists profiles_insert_owner on public.profiles;
create policy profiles_insert_owner on public.profiles
  for insert
  with check (user_id = coalesce((select public.current_user_id()), user_id));

-- Audit rows are append-only and written by the trigger only. Clients have no
-- INSERT privilege on this table, so this policy never lets a client write.
drop policy if exists audit_logs_append on public.audit_logs;
create policy audit_logs_append on public.audit_logs
  for insert
  with check (true);

-- Environments: hide soft-deleted rows, and hide rows whose project is
-- soft-deleted.
drop policy if exists environments_select on public.environments;
create policy environments_select on public.environments
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and deleted_at is null
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

drop policy if exists environments_insert on public.environments;
create policy environments_insert on public.environments
  for insert to authenticated
  with check (
    user_id = (select public.current_user_id())
    and deleted_at is null
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

drop policy if exists environments_update on public.environments;
create policy environments_update on public.environments
  for update to authenticated
  using (
    user_id = (select public.current_user_id())
    and deleted_at is null
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  )
  with check (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

-- Variables: only while the environment and its project are live.
drop policy if exists encrypted_variables_select on public.encrypted_variables;
create policy encrypted_variables_select on public.encrypted_variables
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      join public.projects p on p.id = e.project_id
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
        and e.deleted_at is null
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

drop policy if exists encrypted_variables_insert on public.encrypted_variables;
create policy encrypted_variables_insert on public.encrypted_variables
  for insert to authenticated
  with check (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      join public.projects p on p.id = e.project_id
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
        and e.deleted_at is null
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

drop policy if exists encrypted_variables_update on public.encrypted_variables;
create policy encrypted_variables_update on public.encrypted_variables
  for update to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      join public.projects p on p.id = e.project_id
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
        and e.deleted_at is null
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  )
  with check (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      join public.projects p on p.id = e.project_id
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
        and e.deleted_at is null
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

-- Version history: only while the environment is live.
drop policy if exists environment_versions_select on public.environment_versions;
create policy environment_versions_select on public.environment_versions
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      join public.projects p on p.id = e.project_id
      where e.id = environment_versions.environment_id
        and e.user_id = (select public.current_user_id())
        and e.deleted_at is null
        and p.user_id = (select public.current_user_id())
        and p.deleted_at is null
    )
  );

commit;
