-- Row level security, identity helpers and atomic environment writes.
-- Clerk tokens are asymmetric JWTs. `sub` is the Clerk user id (text).
-- auth.uid() is NOT used: it casts sub to uuid and fails for `user_...` ids.

begin;

-- ---------------------------------------------------------- identity -------

create or replace function public.current_user_id()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

comment on function public.current_user_id is
  'Clerk user id from the verified JWT sub claim. Null when unauthenticated.';

revoke all on function public.current_user_id() from public, anon;

-- ------------------------------------------------------- profile setup -----

-- Creates the caller's profile row. The user id always comes from the JWT,
-- never from the client.
create or replace function public.bootstrap_profile(p_display_name text default null)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.current_user_id();
  row public.profiles;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.profiles (user_id, display_name)
  values (uid, left(coalesce(p_display_name, ''), 80))
  on conflict (user_id) do nothing;

  select * into row from public.profiles where user_id = uid;
  return row;
end;
$$;

revoke all on function public.bootstrap_profile(text) from public, anon;
grant execute on function public.bootstrap_profile(text) to authenticated;

-- ------------------------------------------------------- RLS enabling -----

alter table public.profiles             enable row level security;
alter table public.projects             enable row level security;
alter table public.environments         enable row level security;
alter table public.encrypted_variables  enable row level security;
alter table public.environment_versions enable row level security;
alter table public.devices              enable row level security;
alter table public.backups              enable row level security;
alter table public.audit_logs           enable row level security;

alter table public.profiles             force row level security;
alter table public.projects             force row level security;
alter table public.environments         force row level security;
alter table public.encrypted_variables  force row level security;
alter table public.environment_versions force row level security;
alter table public.devices              force row level security;
alter table public.backups              force row level security;
alter table public.audit_logs           force row level security;

-- ------------------------------------------------------------- grants -----

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update on public.projects to authenticated;
grant select, insert, update on public.environments to authenticated;
grant select, insert, update on public.encrypted_variables to authenticated;
grant select on public.environment_versions to authenticated;
grant select, insert, update on public.devices to authenticated;
grant select on public.backups to authenticated;
grant select on public.audit_logs to authenticated;

-- ------------------------------------------------------------ policies ----

create policy profiles_select on public.profiles
  for select to authenticated
  using (user_id = (select public.current_user_id()));

create policy profiles_update on public.profiles
  for update to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));

create policy projects_select on public.projects
  for select to authenticated
  using (user_id = (select public.current_user_id()) and deleted_at is null);

create policy projects_insert on public.projects
  for insert to authenticated
  with check (user_id = (select public.current_user_id()));

create policy projects_update on public.projects
  for update to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));

create policy environments_select on public.environments
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
    )
  );

create policy environments_insert on public.environments
  for insert to authenticated
  with check (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
    )
  );

create policy environments_update on public.environments
  for update to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.projects p
      where p.id = environments.project_id
        and p.user_id = (select public.current_user_id())
    )
  )
  with check (user_id = (select public.current_user_id()));

create policy encrypted_variables_select on public.encrypted_variables
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
    )
  );

create policy encrypted_variables_insert on public.encrypted_variables
  for insert to authenticated
  with check (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
    )
  );

create policy encrypted_variables_update on public.encrypted_variables
  for update to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      where e.id = encrypted_variables.environment_id
        and e.user_id = (select public.current_user_id())
    )
  )
  with check (user_id = (select public.current_user_id()));

create policy environment_versions_select on public.environment_versions
  for select to authenticated
  using (
    user_id = (select public.current_user_id())
    and exists (
      select 1 from public.environments e
      where e.id = environment_versions.environment_id
        and e.user_id = (select public.current_user_id())
    )
  );

create policy devices_all on public.devices
  for all to authenticated
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));

create policy backups_select on public.backups
  for select to authenticated
  using (user_id = (select public.current_user_id()));

create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (user_id = (select public.current_user_id()));

-- ------------------------------------------------------------- audit ------

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.current_user_id();
begin
  if uid is null then
    return coalesce(new, old);
  end if;

  insert into public.audit_logs (user_id, action, target_type, target_id, metadata)
  values (
    uid,
    lower(tg_op),
    tg_table_name,
    coalesce(new.id::text, old.id::text),
    jsonb_build_object('table', tg_table_name)
  );

  return coalesce(new, old);
end;
$$;

revoke all on function public.write_audit_log() from public, anon;

create trigger projects_audit
  after insert or update or delete on public.projects
  for each row execute function public.write_audit_log();

create trigger environments_audit
  after insert or update or delete on public.environments
  for each row execute function public.write_audit_log();

-- ------------------------------------- atomic snapshot write (CLI path) ---
-- Called by the cli-api Edge Function with the service role, after that
-- function verified the Clerk token. Ownership is checked here as well, so a
-- bug in the function cannot write to another user's environment.

create or replace function public.save_environment_snapshot(
  p_user_id text,
  p_environment_id uuid,
  p_dek_wrapped text,
  p_dek_iv text,
  p_ciphertext text,
  p_iv text,
  p_enc_version smallint,
  p_variables jsonb,
  p_note text default null
)
returns table (version integer, variable_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  env public.environments;
  next_version integer;
  var_count integer;
  entry record;
begin
  select * into env
  from public.environments e
  where e.id = p_environment_id
    and e.user_id = p_user_id
    and e.deleted_at is null
  for update;

  if env.id is null then
    raise exception 'environment not found' using errcode = 'P0002';
  end if;

  if p_variables is null or jsonb_typeof(p_variables) <> 'array' then
    raise exception 'variables must be a JSON array' using errcode = '22023';
  end if;

  var_count := jsonb_array_length(p_variables);

  if var_count > 500 then
    raise exception 'too many variables (max 500)' using errcode = '22023';
  end if;

  update public.environments
  set wrapped_dek = coalesce(p_dek_wrapped, wrapped_dek),
      dek_iv      = coalesce(p_dek_iv, dek_iv)
  where id = env.id;

  delete from public.encrypted_variables where environment_id = env.id;

  for entry in
    select * from jsonb_to_recordset(p_variables)
      as x(name text, ciphertext text, iv text, value_version integer, enc_version smallint)
  loop
    if entry.name is null or entry.name !~ '^[A-Za-z_][A-Za-z0-9_]*$' then
      raise exception 'invalid variable name' using errcode = '22023';
    end if;
    if entry.ciphertext is null or entry.iv is null then
      raise exception 'variable is missing ciphertext' using errcode = '22023';
    end if;

    insert into public.encrypted_variables (
      environment_id, user_id, variable_name, ciphertext, iv, enc_version, value_version
    ) values (
      env.id, p_user_id, entry.name, entry.ciphertext, entry.iv,
      coalesce(entry.enc_version, 1), coalesce(entry.value_version, 1)
    );
  end loop;

  select coalesce(max(v.version), 0) + 1 into next_version
  from public.environment_versions v
  where v.environment_id = env.id;

  insert into public.environment_versions (
    environment_id, user_id, version, ciphertext, iv, enc_version, key_version,
    variable_count, note, created_by
  ) values (
    env.id, p_user_id, next_version, p_ciphertext, p_iv,
    coalesce(p_enc_version, 1), env.key_version, var_count,
    left(coalesce(p_note, ''), 200), p_user_id
  );

  return query select next_version, var_count;
end;
$$;

revoke all on function public.save_environment_snapshot(
  text, uuid, text, text, text, text, smallint, jsonb, text
) from public, anon, authenticated;

-- Only the service role may call it. The CLI never has this key.
grant execute on function public.save_environment_snapshot(
  text, uuid, text, text, text, text, smallint, jsonb, text
) to service_role;

commit;
