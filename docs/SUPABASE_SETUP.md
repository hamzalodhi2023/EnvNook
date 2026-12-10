# Supabase Setup and Migration Runbook (Cloud only)

EnvNook uses **Supabase Cloud**. There is no Docker and no local Supabase in this
workflow. You apply SQL by hand in the Supabase dashboard, so you see every
statement before it runs.

## 0. What you need

- A Supabase Cloud project (empty, or with no EnvNook tables yet).
- Access to Dashboard → **SQL Editor**.
- A Clerk instance with a Supabase integration (see section 4).

Never paste the service role key, the database password or any secret into a
file, a chat or a commit.

## 1. Before you run anything

1. Open Dashboard → **Table editor**. It must show no `profiles`, `projects`,
   `environments`, `encrypted_variables`, `environment_versions`, `devices`,
   `backups` or `audit_logs` table.
2. Open Dashboard → **Database → Backups**. Note the plan. Free plans keep no
   automatic backups.
3. Read each migration file in `supabase/migrations` before you paste it.

## 2. Apply the migrations in order

Run one file at a time, in this exact order:

| Step | File | What it creates |
| --- | --- | --- |
| 1 | `20261210000100_initial_schema.sql` | 8 tables, indexes, `updated_at` triggers |
| 2 | `20261210000200_rls_and_functions.sql` | identity helpers, RLS, grants, audit trigger, atomic write function |
| 3 | `20261210000300_integrity.sql` | owner foreign keys, ownership keys, value checks, device index |
| 4 | `20261210000400_rls_fixes.sql` | function grants, soft-delete isolation, ownership checks |
| 5 | `20261210000500_audit_and_assertions.sql` | CLI audit coverage, schema assertions |

For each file:

1. Open the file in the repository.
2. Copy the whole file.
3. In Dashboard → SQL Editor, click **New query**, paste, and press **Run**.
4. Wait for "Success. No rows returned". A red error message stops the file; fix
   the cause before you continue. Each file runs in its own transaction, so a
   failed file leaves no half state.

Do not run the files as one script, and do not skip a step.

## 3. Verify

### 3.1 Tables

Run this in the SQL Editor:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE'
order by table_name;
```

Expected: `audit_logs`, `backups`, `devices`, `encrypted_variables`,
`environment_versions`, `environments`, `profiles`, `projects`. Eight rows.

### 3.2 RLS

```sql
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced,
       count(p.policyname) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in ('profiles','projects','environments','encrypted_variables',
                    'environment_versions','devices','backups','audit_logs')
group by c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;
```

Expected, for all eight rows: `rls_enabled = true`, `rls_forced = true`,
`policies` at least 1. `projects` has 3, `environments` 3,
`encrypted_variables` 3, `environment_versions` 1, `profiles` 3, `devices` 1,
`backups` 1, `audit_logs` 2.

Migration 5 also runs its own assertion and fails if any of this is wrong.

### 3.3 Foreign keys

```sql
select conname, conrelid::regclass as table_name
from pg_constraint
where contype = 'f' and connamespace = 'public'::regnamespace
order by table_name, conname;
```

Expected: the 10 `*_user_fk` keys, `environments_project_owner_fk`,
`encrypted_variables_environment_owner_fk`,
`environment_versions_environment_owner_fk`, plus
`environments_project_id_fkey`.

### 3.4 Policies must not error for a signed-in user

After the Clerk integration is live, open the app while signed out: you must see
the landing page and no database error. Sign in: the dashboard must load and
`profiles` must gain one row for your Clerk `sub`.

## 4. Connect Clerk to Supabase

1. In Clerk, open the Supabase integration and activate it.
2. In Supabase → Authentication → Sign In / Providers → add **Clerk** with the
   Clerk issuer domain.
3. Confirm the Clerk session token has `"role": "authenticated"` and is signed
   with an asymmetric key. Supabase checks it against Clerk's JWKS.

`auth.jwt() ->> 'sub'` is the only identity the database uses. There is no
`auth.users` row and no shared secret.

## 5. CLI API function (later, not part of the SQL run)

Deploy only when the SQL above is in place and the app works:

```bash
supabase functions deploy cli-api --no-verify-jwt
supabase secrets set \
  ENVNOOK_CLERK_ISSUER=https://your-instance.clerk.accounts.dev \
  ENVNOOK_CLERK_OAUTH_CLIENT_ID=your_oauth_client_id
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform. They
must never appear in the repository or the browser.

## 6. Rules

- Never run `drop schema public cascade` or `truncate` on this project.
- No destructive statement runs without a backup.
- Keep every migration file after it is applied. Never edit an applied file; add
  a new one.
- If a migration fails, read the error, fix it in a new migration, and re-run
  only that file.
