# EnvNook — Database Design

| Item | Value |
| --- | --- |
| Version | 0.2.0 |
| Date | 2026-12-10 |
| Status | Migrations written. Applied by hand in the Supabase SQL Editor. |

This document describes the schema that exists in `supabase/migrations`. An
older draft described `workspaces`, `vaults` and `secrets`; that model was not
built. The tables below are the real ones.

Database: Supabase Cloud, PostgreSQL 15+. Schema: `public`.

## 1. Identity

Identity comes from Clerk. There is no Supabase Auth user row and no foreign key
to `auth.users`.

- A user id is the Clerk `sub`, stored as `text`, for example `user_2abc...`.
- `public.current_user_id()` returns `nullif(auth.jwt() ->> 'sub', '')`.
  `auth.uid()` is not used: it casts `sub` to `uuid` and fails for Clerk ids.
- `public.bootstrap_profile(text)` creates the caller's `profiles` row from the
  JWT id. The browser calls it once after sign-in.
- A `before insert` trigger, `ensure_profile_row()`, also creates the row when an
  owned row arrives without one. This closes the race between the first page
  load and the bootstrap call.

## 2. Tables

### 2.1 `profiles`

One row per user. Public KDF inputs and wrapped keys. No secret material.

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | `text` pk | Clerk `sub`, starts `user_` or `org_` |
| `display_name`, `email` | `text` | copied from Clerk for display |
| `kdf_salt` | `text` | base64, random per user, 16–128 chars |
| `kdf_params` | `jsonb` | `{alg,m,t,p,v}`, under 1 KB |
| `wrapped_vault_key`, `wrap_iv` | `text` | vault key wrapped with the passphrase KEK |
| `recovery_wrapped_vault_key`, `recovery_iv`, `recovery_salt` | `text` | second wrap, all three or none |
| `enc_version` | `smallint` | crypto version |
| `created_at`, `updated_at` | `timestamptz` | `updated_at` set by trigger |

### 2.2 `projects`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` pk | |
| `user_id` | `text` | FK → `profiles.user_id`, `on delete cascade` |
| `org_id` | `text` | reserved for teams; unused, no table yet |
| `name` | `text` | 1–80 chars, unique per owner when live |
| `description` | `text` | up to 300 chars |
| `deleted_at` | `timestamptz` | soft delete |

Unique `(user_id, lower(name))` where `deleted_at is null`.
Unique `(id, user_id)` — the target of the ownership key below.

### 2.3 `environments`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` pk | |
| `project_id` | `uuid` | FK → `projects.id` |
| `user_id` | `text` | FK → `profiles.user_id` |
| `name` | `text` | 1–60 chars, unique per project when live |
| `kind` | `text` | `development`, `staging`, `production`, `custom` |
| `wrapped_dek`, `dek_iv` | `text` | per-environment data key, wrapped by the vault key |
| `key_version` | `integer` | default 1 |
| `deleted_at` | `timestamptz` | soft delete |

Unique `(project_id, lower(name))` where live. Unique `(id, user_id)`.
Foreign key `(project_id, user_id) → projects(id, user_id)`: the environment
owner must be the project owner.

`wrapped_dek` is null until the first `envnook push`. A dashboard-created
environment has no values until then.

### 2.4 `encrypted_variables`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` pk | |
| `environment_id` | `uuid` | FK → `environments.id` |
| `user_id` | `text` | FK → `profiles.user_id` |
| `variable_name` | `text` | stored in clear, `^[A-Za-z_][A-Za-z0-9_]*$` |
| `ciphertext`, `iv` | `text` | AES-256-GCM, 12-byte IV, base64 |
| `alg`, `enc_version`, `value_version` | | algorithm and key version |

Unique `(environment_id, variable_name)`. Foreign key
`(environment_id, user_id) → environments(id, user_id)`.

`variable_name` is the one plaintext field next to the ciphertext. The value is
never stored in clear.

### 2.5 `environment_versions`

Append-only history. One row per push.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` pk | |
| `environment_id` | `uuid` | FK → `environments.id` |
| `user_id` | `text` | FK → `profiles.user_id` |
| `version` | `integer` | unique per environment, starts at 1 |
| `ciphertext`, `iv` | `text` | the whole environment encrypted at that version |
| `alg`, `enc_version`, `key_version` | | |
| `variable_count` | `integer` | metadata |
| `note` | `text` | up to 500 chars, clear text |
| `created_by` | `text` | Clerk id |

No update or delete policy: rows only grow.

### 2.6 `devices`

Per user, used from Phase 4. `label` 1–80 chars, `revoked_at` marks a dead
device. Index `(user_id) where revoked_at is null`.

### 2.7 `backups`

Per user encrypted archive row. `ciphertext` up to 2 MB. Today the CLI writes a
local encrypted file instead; the table is ready for a server-side backup later.

### 2.8 `audit_logs`

`bigint` identity id. `user_id` FK → `profiles.user_id`. `action` is the trigger
operation (`insert`, `update`, `delete`), `target_type` the table name,
`target_id` the row id, `metadata` under 2 KB. Rows hold no secret value and no
variable name.

Written by `write_audit_log()` for: `projects`, `environments`,
`environment_versions`. The function takes the id from the JWT, and from the row
for service-role writes, so CLI pushes are recorded.

## 3. Row level security

All 8 tables: `enable` and `force row level security`. `anon` has no privileges.
`authenticated` gets only what it needs.

| Table | select | insert | update | delete |
| --- | --- | --- | --- | --- |
| profiles | own | via function / trigger | own | none |
| projects | own, live | own | own | none (soft) |
| environments | own, live, project live | same check | same check | none (soft) |
| encrypted_variables | own, environment live | same check | same check | none (replaced on push) |
| environment_versions | own, environment live | none | none | none |
| devices | own | own | own | own |
| backups | own | none (service role) | none | none |
| audit_logs | own | trigger only | none | none |

Soft delete: `deleted_at` hides a row and its children. A deleted project hides
its environments, variables and versions.

No client can write `environment_versions` or `audit_logs`. The CLI writes
through the `cli-api` Edge Function with the service role.

## 4. Functions

| Function | Caller | Purpose |
| --- | --- | --- |
| `current_user_id()` | policies | JWT `sub` as text |
| `bootstrap_profile(display_name)` | authenticated | create own profile once |
| `ensure_profile_row()` | trigger | create the owner profile before an owned row |
| `set_updated_at()` | trigger | keep `updated_at` fresh |
| `write_audit_log()` | trigger | append an audit row |
| `save_environment_snapshot(...)` | service role only | one transaction: wrapped key, variables, version, count |

The write function checks ownership, caps 500 variables, validates names and
requires ciphertext and IV. It replaces the variable set and adds a new version.

## 5. Indexes

| Index | Purpose |
| --- | --- |
| `projects_owner_name_idx` unique partial | one live project per name |
| `projects_owner_idx` | project list |
| `environments_project_name_idx` unique partial | one live environment per name |
| `environments_owner_idx` | environment list |
| `encrypted_variables_env_name_idx` unique | one row per variable |
| `encrypted_variables_owner_idx` | export by owner |
| `environment_versions_env_idx` | history, newest first |
| `devices_owner_idx`, `devices_active_idx` | device list |
| `backups_owner_idx` | backup list |
| `audit_logs_owner_idx` | activity view |

## 6. Migrations

| Order | File |
| --- | --- |
| 1 | `20261210000100_initial_schema.sql` |
| 2 | `20261210000200_rls_and_functions.sql` |
| 3 | `20261210000300_integrity.sql` |
| 4 | `20261210000400_rls_fixes.sql` |
| 5 | `20261210000500_audit_and_assertions.sql` |

Each file is one transaction. Run them in this order in the Supabase SQL Editor.
See `docs/SUPABASE_SETUP.md` for the exact steps and the checks.

## 7. Known limits

- Variable names and version notes are clear text.
- No key rotation path yet: one vault wrap per user, one `key_version`.
- `org_id` has no organisation table.
- No hard delete and no "delete my account" function.
- `backups` and `devices` are unused by the current app code.
- The RLS test in `supabase/tests/rls_test.sql` is manual and needs a real
  Postgres connection. It has not been run against Supabase Cloud.
