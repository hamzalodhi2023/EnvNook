-- EnvNook integrity migration.
--
-- Run after 20261210000100_initial_schema.sql and
-- 20261210000200_rls_and_functions.sql.
--
-- Adds what the first schema missed:
--   * a profile row for every owner, created before the owned row is written
--   * foreign keys from every user_id column to profiles
--   * composite ownership keys, so an environment or variable can never point
--     at a row owned by another account
--   * length and size checks, so no column can hold a very large blob
--   * a partial index for active devices
--
-- Safe on an empty project. On a project that already holds rows, the
-- foreign keys stop the migration if an owner row is missing, which is the
-- intended result. No data is deleted.

begin;

-- ------------------------------------------------- profile for every owner --

-- Runs before an owned row is written. The id always comes from the row, and
-- row level security already forces that id to be the caller's id.
create or replace function public.ensure_profile_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is null or new.user_id = '' then
    raise exception 'user_id is required' using errcode = '23502';
  end if;

  insert into public.profiles (user_id)
  values (new.user_id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.ensure_profile_row() from public, anon;
grant execute on function public.ensure_profile_row() to authenticated, service_role;

-- Backfill first, so the foreign keys below can be added on a project that
-- already has rows.
insert into public.profiles (user_id)
select user_id from public.projects
union
select user_id from public.environments
union
select user_id from public.encrypted_variables
union
select user_id from public.environment_versions
union
select user_id from public.devices
union
select user_id from public.backups
union
select user_id from public.audit_logs
on conflict (user_id) do nothing;

drop trigger if exists projects_owner_profile on public.projects;
create trigger projects_owner_profile
  before insert on public.projects
  for each row execute function public.ensure_profile_row();

drop trigger if exists environments_owner_profile on public.environments;
create trigger environments_owner_profile
  before insert on public.environments
  for each row execute function public.ensure_profile_row();

drop trigger if exists encrypted_variables_owner_profile on public.encrypted_variables;
create trigger encrypted_variables_owner_profile
  before insert on public.encrypted_variables
  for each row execute function public.ensure_profile_row();

drop trigger if exists environment_versions_owner_profile on public.environment_versions;
create trigger environment_versions_owner_profile
  before insert on public.environment_versions
  for each row execute function public.ensure_profile_row();

drop trigger if exists devices_owner_profile on public.devices;
create trigger devices_owner_profile
  before insert on public.devices
  for each row execute function public.ensure_profile_row();

drop trigger if exists backups_owner_profile on public.backups;
create trigger backups_owner_profile
  before insert on public.backups
  for each row execute function public.ensure_profile_row();

-- ------------------------------------------------------- ownership keys ----

alter table public.projects
  add constraint projects_id_user_unique unique (id, user_id);

alter table public.environments
  add constraint environments_id_user_unique unique (id, user_id);

-- ---------------------------------------------------------- foreign keys ---

alter table public.projects
  add constraint projects_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

alter table public.environments
  add constraint environments_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

-- The owner of the environment must be the owner of the project.
alter table public.environments
  add constraint environments_project_owner_fk
  foreign key (project_id, user_id) references public.projects(id, user_id)
  on delete cascade;

alter table public.encrypted_variables
  add constraint encrypted_variables_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

-- The owner of the variable must be the owner of the environment.
alter table public.encrypted_variables
  add constraint encrypted_variables_environment_owner_fk
  foreign key (environment_id, user_id) references public.environments(id, user_id)
  on delete cascade;

alter table public.environment_versions
  add constraint environment_versions_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

alter table public.environment_versions
  add constraint environment_versions_environment_owner_fk
  foreign key (environment_id, user_id) references public.environments(id, user_id)
  on delete cascade;

alter table public.devices
  add constraint devices_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

alter table public.backups
  add constraint backups_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

alter table public.audit_logs
  add constraint audit_logs_user_fk
  foreign key (user_id) references public.profiles(user_id) on delete cascade;

-- ------------------------------------------------------- value checks ------

alter table public.profiles
  add constraint profiles_kdf_salt_len
    check (kdf_salt is null or char_length(kdf_salt) between 16 and 128),
  add constraint profiles_kdf_params_size
    check (kdf_params is null or pg_column_size(kdf_params) < 1024),
  add constraint profiles_wrapped_vault_key_len
    check (wrapped_vault_key is null or char_length(wrapped_vault_key) between 16 and 1024),
  add constraint profiles_wrap_iv_len
    check (wrap_iv is null or char_length(wrap_iv) between 8 and 64),
  add constraint profiles_recovery_fields_pair
    check (
      (recovery_wrapped_vault_key is null and recovery_iv is null and recovery_salt is null)
      or (recovery_wrapped_vault_key is not null and recovery_iv is not null and recovery_salt is not null)
    ),
  add constraint profiles_recovery_key_len
    check (recovery_wrapped_vault_key is null or char_length(recovery_wrapped_vault_key) between 16 and 1024),
  add constraint profiles_recovery_iv_len
    check (recovery_iv is null or char_length(recovery_iv) between 8 and 64),
  add constraint profiles_recovery_salt_len
    check (recovery_salt is null or char_length(recovery_salt) between 16 and 128);

alter table public.environments
  add constraint environments_wrapped_dek_len
    check (wrapped_dek is null or char_length(wrapped_dek) between 16 and 1024),
  add constraint environments_dek_iv_len
    check (dek_iv is null or char_length(dek_iv) between 8 and 64);

alter table public.encrypted_variables
  add constraint encrypted_variables_ciphertext_len
    check (char_length(ciphertext) between 1 and 32768),
  add constraint encrypted_variables_iv_len
    check (char_length(iv) between 8 and 64);

alter table public.environment_versions
  add constraint environment_versions_ciphertext_len
    check (char_length(ciphertext) between 1 and 2000000),
  add constraint environment_versions_iv_len
    check (char_length(iv) between 8 and 64),
  add constraint environment_versions_note_len
    check (note is null or char_length(note) <= 500);

alter table public.devices
  add constraint devices_label_len
    check (char_length(label) between 1 and 80);

alter table public.backups
  add constraint backups_label_len
    check (char_length(label) between 1 and 80),
  add constraint backups_ciphertext_len
    check (char_length(ciphertext) between 1 and 2000000),
  add constraint backups_iv_len
    check (char_length(iv) between 8 and 64);

-- ------------------------------------------------------------ indexes ------

create index if not exists devices_active_idx
  on public.devices (user_id)
  where revoked_at is null;

commit;
