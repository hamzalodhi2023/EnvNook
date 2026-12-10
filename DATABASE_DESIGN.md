# EnvNook — Database Design

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Status | Design only. No migration has been run. |

## 1. Overview

Database: Supabase PostgreSQL 15+. Schema: `public`.

Identity comes from Clerk. There is no Supabase Auth user table in use, and no
foreign key to `auth.users`. User ids are Clerk ids and are stored as `text`,
for example `user_2abcDEF...`.

The database stores ciphertext, wrapped keys and metadata. It never stores a
passphrase, a vault key in the clear, or a plaintext secret value.

## 2. Entity relationship

```
profiles (1) ──< workspace_members >── (1) workspaces
                                            │
                                            ├──< vaults ──< vault_keys (per user)
                                            │       │
                                            │       └──< secrets ──< secret_versions
                                            │
                                            └──< audit_events

devices (per user, no workspace)
```

## 3. Conventions

- Primary keys: `uuid` with `gen_random_uuid()` (pgcrypto is enabled by default).
- `user_id`: `text`, the Clerk `sub`.
- All tables have `created_at timestamptz not null default now()`.
- Mutable tables have `updated_at` updated by one trigger function.
- Soft delete: `deleted_at timestamptz`. No hard delete from the client.
- `bytea` for keys and salts. Base64 text for ciphertext, so JSON clients stay
  simple and the payload is easy to inspect in tests.
- Every table in `public` gets `enable` and `force row level security`.

## 4. Tables

### 4.1 profiles

One row per user. Holds the public KDF inputs. No secret material.

```sql
create table public.profiles (
  user_id        text primary key,
  display_name   text,
  kdf_salt       bytea not null,
  kdf_params     jsonb not null,          -- {alg, m, t, p, v}
  enc_version    smallint not null default 1,
  recovery_enabled boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint profiles_salt_len check (octet_length(kdf_salt) = 32),
  constraint profiles_user_fmt check (user_id like 'user\_%' or user_id like 'org\_%')
);
```

`kdf_salt` is public. It must still be random per user.

### 4.2 workspaces

A personal workspace now, an organisation workspace later. The shape is ready
for B2B from the first migration, so no secret rows need to move.

```sql
create table public.workspaces (
  id            uuid primary key default gen_random_uuid(),
  type          text not null check (type in ('personal','org')),
  name          text not null,
  clerk_org_id  text unique,              -- null for personal
  owner_id      text not null,            -- Clerk user id
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
```

### 4.3 workspace_members

```sql
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      text not null,
  role         text not null default 'owner'
               check (role in ('owner','admin','member')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
```

Phase 1 has one row per user: their personal workspace, role `owner`. The
`org_id` path uses `clerk_org_id` and the same membership table.

### 4.4 vaults

```sql
create table public.vaults (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  created_by    text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (workspace_id, name)
);
```

### 4.5 vault_keys

Each user has their own wrap of the vault key. This is what makes sharing and
device sync possible without a server key.

```sql
create table public.vault_keys (
  id             uuid primary key default gen_random_uuid(),
  vault_id       uuid not null references public.vaults(id) on delete cascade,
  user_id        text not null,
  wrap_method    text not null check (wrap_method in ('passphrase','recovery')),
  wrapped_key    text not null,           -- base64 AES-256-GCM ciphertext
  iv             text not null,           -- base64, 12 bytes
  kdf_salt       bytea,                   -- null for recovery wraps
  kdf_params     jsonb,
  enc_version    smallint not null default 1,
  created_at     timestamptz not null default now(),
  rotated_at     timestamptz,
  unique (vault_id, user_id, wrap_method)
);
```

`unique` keeps exactly one active wrap per method. A rotation replaces the row in
one transaction, so a crash cannot leave two live passphrase wraps.

### 4.6 secrets

Metadata plus a pointer to the current version. The value is not here.

```sql
create table public.secrets (
  id                uuid primary key default gen_random_uuid(),
  vault_id          uuid not null references public.vaults(id) on delete cascade,
  workspace_id      uuid not null references public.workspaces(id) on delete cascade,
  name_ciphertext   text not null,
  name_iv           text not null,
  name_blind_index  text,                -- HMAC-SHA-256 hex, null if names are plain
  environment       text not null default 'development'
                    check (environment in ('development','staging','production')),
  current_version   integer not null default 1,
  created_by        text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create unique index secrets_name_unique
  on public.secrets (vault_id, environment, name_blind_index)
  where deleted_at is null and name_blind_index is not null;

create index secrets_vault_idx on public.secrets (workspace_id, vault_id)
  where deleted_at is null;
```

`workspace_id` is duplicated on purpose. It lets RLS filter with one indexed
column and no join on the hot path.

### 4.7 secret_versions

Append-only. Every edit adds a row.

```sql
create table public.secret_versions (
  id             uuid primary key default gen_random_uuid(),
  secret_id      uuid not null references public.secrets(id) on delete cascade,
  version_number integer not null,
  ciphertext     text not null,
  iv             text not null,           -- base64, 12 bytes
  alg            text not null default 'AES-256-GCM',
  enc_version    smallint not null default 1,
  key_version    integer not null default 1,
  note_ciphertext text,
  created_by     text not null,
  created_at     timestamptz not null default now(),
  unique (secret_id, version_number),
  constraint versions_number_pos check (version_number > 0)
);
```

`key_version` records which wrapped per-secret data key encrypted this row. It is
needed to resume a rotation that stopped part way.

### 4.8 devices

Optional until Phase 4. Safe to create in Phase 1.

```sql
create table public.devices (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  label        text not null,
  public_key   text,                      -- ECDH P-256, base64, null in Phase 1
  last_seen_at timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
```

### 4.9 audit_events

No secret values. No secret names in `metadata`.

```sql
create table public.audit_events (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id     text not null,
  action       text not null,
  target_type  text,
  target_id    uuid,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  constraint audit_meta_size check (pg_column_size(metadata) < 2048)
);
```

## 5. Helper functions

`auth.uid()` returns `null` with Clerk tokens because the `sub` claim is not a
UUID. Use one helper and never call `auth.uid()`.

```sql
create or replace function public.current_user_id()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = public.current_user_id()
  );
$$;
```

Mark the membership helper `security definer` so it can read the membership table
without recursive RLS. It takes only a workspace id and always checks the caller.

Revoke execute from `anon` on both functions.

## 6. RLS policies

Pattern for a workspace-scoped table:

```sql
alter table public.secrets enable row level security;
alter table public.secrets force row level security;

create policy secrets_select on public.secrets
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy secrets_insert on public.secrets
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and created_by = public.current_user_id()
  );

create policy secrets_update on public.secrets
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

-- no delete policy: rows are soft deleted by update
```

Per table:

| Table | Select | Insert | Update | Delete |
| --- | --- | --- | --- | --- |
| profiles | own row | own row | own row | none |
| workspaces | member | none (use function) | owner/admin | none |
| workspace_members | member | none (use function) | none | none |
| vaults | member | member | member | none |
| vault_keys | own rows | own rows | own rows | own rows |
| secrets | member | member | member | none |
| secret_versions | member of parent secret | none (use function) | none | none |
| devices | own rows | own rows | own rows | own rows |
| audit_events | member | none (use function) | none | none |

Version rows are created only by `create_secret` / `update_secret`, which check
the workspace. That stops a client from writing a version for a secret it cannot
see.

`vault_keys` needs a subquery check, because the table has no `workspace_id`:

```sql
create policy vault_keys_own on public.vault_keys
  for all to authenticated
  using (
    user_id = public.current_user_id()
    and exists (
      select 1 from public.vaults v
      where v.id = vault_keys.vault_id
        and public.is_workspace_member(v.workspace_id)
    )
  )
  with check (
    user_id = public.current_user_id()
    and exists (
      select 1 from public.vaults v
      where v.id = vault_keys.vault_id
        and public.is_workspace_member(v.workspace_id)
    )
  );
```

## 7. Provisioning without Supabase Auth

There is no `auth.users` row to trigger on, so a client calls one idempotent
function after sign-in:

```sql
create or replace function public.bootstrap_account()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.current_user_id();
  ws  uuid;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select w.id into ws
  from public.workspaces w
  join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = uid and w.type = 'personal'
  limit 1;

  if ws is not null then
    return ws;
  end if;

  insert into public.workspaces (type, name, owner_id)
  values ('personal', 'Personal', uid)
  returning id into ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (ws, uid, 'owner');

  return ws;
end;
$$;
```

Guard against duplicates with a partial unique index on
`(owner_id) where type = 'personal'`, and retry once on a unique violation.

## 8. Atomic secret write

```sql
create or replace function public.create_secret(
  p_vault_id uuid,
  p_name_ciphertext text,
  p_name_iv text,
  p_name_blind_index text,
  p_environment text,
  p_ciphertext text,
  p_iv text,
  p_enc_version smallint default 1
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid text := public.current_user_id();
  ws  uuid;
  sid uuid;
begin
  select v.workspace_id into ws
  from public.vaults v
  where v.id = p_vault_id and v.deleted_at is null;

  if ws is null or not public.is_workspace_member(ws) then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  insert into public.secrets (
    vault_id, workspace_id, name_ciphertext, name_iv,
    name_blind_index, environment, created_by
  ) values (
    p_vault_id, ws, p_name_ciphertext, p_name_iv,
    p_name_blind_index, p_environment, uid
  ) returning id into sid;

  insert into public.secret_versions (
    secret_id, version_number, ciphertext, iv, enc_version, created_by
  ) values (sid, 1, p_ciphertext, p_iv, p_enc_version, uid);

  return sid;
end;
$$;
```

`update_secret` does the same with a `select ... for update` on the secret, then
inserts version `current_version + 1` and updates the pointer. Both statements
are in one transaction.

## 9. Indexes

| Index | Purpose |
| --- | --- |
| `workspace_members (user_id, workspace_id)` | Membership lookup for RLS |
| `workspaces (owner_id) where type='personal'` | One personal workspace |
| `secrets (workspace_id, vault_id) where deleted_at is null` | List |
| `secrets (vault_id, environment, name_blind_index) unique` | No duplicates |
| `secret_versions (secret_id, version_number desc)` | History |
| `vault_keys (vault_id, user_id)` | Unlock |
| `audit_events (workspace_id, created_at desc)` | Activity view |
| `devices (user_id) where revoked_at is null` | Device list |

## 10. Migrations plan (not executed)

Files under `supabase/migrations/`, run in order, never edited after apply:

1. `0001_extensions.sql` — `pgcrypto`, `citext` if needed.
2. `0002_tables.sql` — all tables and constraints.
3. `0003_functions.sql` — helpers, bootstrap, secret write functions.
4. `0004_rls.sql` — enable, force, grants, policies.
5. `0005_indexes.sql` — indexes and the unique partial indexes.
6. `0006_assertions.sql` — a test that every table has RLS enabled and forced.

Rules: no migration in Phase 1. No production run until the owner approves. Use
a branch database or a local Supabase instance for the first apply.

## 11. Capacity estimate

| Row | Approx size | Notes |
| --- | --- | --- |
| profile | 1 KB | One per user |
| workspace + member | 1 KB | Two rows per user |
| secret | 1.5 KB | Names encrypted |
| secret_version | 1–4 KB | With indexes and TOAST overhead |
| audit_event | < 1 KB | Cap at 2 KB by check |

At 2 KB per version, the 500 MB Free database holds about 200,000 versions after
overhead. A solo developer with 100 secrets and 50 edits each is 5,000 versions,
about 10 MB. Growth is fine for a long time.

## 12. Open database questions

1. Encrypt secret names, or store them in clear for search and sorting? The
   schema supports both; the blind index column stays null if names are clear.
2. Is `environment` a fixed list or a table? Fixed for Phase 1.
3. Retention for `audit_events`: 90 days, or keep forever? Row cap on Free is not
   the limit; the 500 MB size is.
4. Should a vault be unique per workspace in Phase 1? Default: yes, one personal
   vault, but the schema allows many.
5. Hard delete policy for "delete my account". Needed before public launch, not
   in Phase 1.
