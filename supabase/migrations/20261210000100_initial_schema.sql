-- EnvNook initial schema.
-- Identity comes from Clerk. User ids are Clerk `sub` values (text), not UUIDs.
-- No plaintext secret value is stored in any column.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers --

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles --

create table public.profiles (
  user_id                     text primary key,
  display_name                text,
  email                       text,
  kdf_salt                    text,
  kdf_params                  jsonb,
  wrapped_vault_key           text,
  wrap_iv                     text,
  recovery_wrapped_vault_key  text,
  recovery_iv                 text,
  recovery_salt               text,
  enc_version                 smallint not null default 1,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  constraint profiles_user_id_format check (user_id like 'user\_%' or user_id like 'org\_%')
);

comment on column public.profiles.wrapped_vault_key is
  'Vault key wrapped with a passphrase-derived KEK. Server cannot unwrap it.';
comment on column public.profiles.kdf_salt is
  'Public Argon2id salt. Random per user. Not a secret.';

-- ---------------------------------------------------------------- projects --

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  org_id      text,
  name        text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint projects_name_len check (char_length(name) between 1 and 80),
  constraint projects_description_len check (description is null or char_length(description) <= 300)
);

create unique index projects_owner_name_idx
  on public.projects (user_id, lower(name))
  where deleted_at is null;

create index projects_owner_idx
  on public.projects (user_id, created_at desc)
  where deleted_at is null;

-- ------------------------------------------------------------ environments --

create table public.environments (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  user_id     text not null,
  name        text not null,
  kind        text not null default 'development'
              check (kind in ('development', 'staging', 'production', 'custom')),
  wrapped_dek text,
  dek_iv      text,
  key_version integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint environments_name_len check (char_length(name) between 1 and 60),
  constraint environments_dek_pair check (
    (wrapped_dek is null and dek_iv is null)
    or (wrapped_dek is not null and dek_iv is not null)
  )
);

create unique index environments_project_name_idx
  on public.environments (project_id, lower(name))
  where deleted_at is null;

create index environments_owner_idx
  on public.environments (user_id, project_id);

-- --------------------------------------------------- encrypted_variables ----

create table public.encrypted_variables (
  id              uuid primary key default gen_random_uuid(),
  environment_id  uuid not null references public.environments(id) on delete cascade,
  user_id         text not null,
  variable_name   text not null,
  ciphertext      text not null,
  iv              text not null,
  alg             text not null default 'AES-256-GCM',
  enc_version     smallint not null default 1,
  value_version   integer not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint encrypted_variables_name check (variable_name ~ '^[A-Za-z_][A-Za-z0-9_]*$')
);

create unique index encrypted_variables_env_name_idx
  on public.encrypted_variables (environment_id, variable_name);

create index encrypted_variables_owner_idx
  on public.encrypted_variables (user_id, environment_id);

-- ------------------------------------------------------ environment_versions -

create table public.environment_versions (
  id              uuid primary key default gen_random_uuid(),
  environment_id  uuid not null references public.environments(id) on delete cascade,
  user_id         text not null,
  version         integer not null,
  ciphertext      text not null,
  iv              text not null,
  alg             text not null default 'AES-256-GCM',
  enc_version     smallint not null default 1,
  key_version     integer not null default 1,
  variable_count  integer not null default 0,
  note            text,
  created_by      text not null,
  created_at      timestamptz not null default now(),
  constraint environment_versions_unique unique (environment_id, version),
  constraint environment_versions_positive check (version > 0)
);

create index environment_versions_env_idx
  on public.environment_versions (environment_id, version desc);

-- ------------------------------------------------------------- devices -----

create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  label        text not null,
  platform     text,
  last_seen_at timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);

create index devices_owner_idx on public.devices (user_id, created_at desc);

-- ------------------------------------------------------------- backups -----

create table public.backups (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null,
  label      text not null,
  ciphertext text not null,
  iv         text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

create index backups_owner_idx on public.backups (user_id, created_at desc);

-- ---------------------------------------------------------- audit_logs -----

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  user_id     text not null,
  action      text not null,
  target_type text,
  target_id   text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  constraint audit_metadata_small check (pg_column_size(metadata) < 2048)
);

create index audit_logs_owner_idx on public.audit_logs (user_id, created_at desc);

-- ------------------------------------------------------------- triggers ----

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
create trigger environments_updated_at before update on public.environments
  for each row execute function public.set_updated_at();
create trigger encrypted_variables_updated_at before update on public.encrypted_variables
  for each row execute function public.set_updated_at();

commit;
