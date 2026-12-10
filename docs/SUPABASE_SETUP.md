# Supabase Setup and Migration Runbook

## 1. Local

Install the Supabase CLI and Docker, then:

```bash
supabase start                        # local Postgres, API, Studio
supabase db reset                     # apply every migration to the local db
supabase migration list               # local vs remote history
```

Local URLs and keys are printed by `supabase start`. Do not copy them into a
commit.

## 2. Link a remote project

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase migration list
```

`supabase migration list` shows which migrations exist locally and which are
already applied remotely. Read it before you push anything.

## 3. Apply to a remote development database

Only after the owner approves:

```bash
supabase db push --dry-run           # prints the plan, changes nothing
supabase db push                     # applies pending migrations
supabase migration list              # confirm local and remote match
```

`supabase db push` is additive. It does not reset the database. It can still
change or remove objects if a migration does, so read the SQL first.

## 4. Production rules

- Never run `supabase db reset` against a remote project. It drops data.
- Never run migrations from CI without a review and a backup.
- Take a manual backup first: `supabase db dump --data-only -f backup.sql`.
- Free plans have **no automatic backups**. See `FREE_TIER_AUDIT.md`.
- Apply during a quiet window. Test the app after the migration.
- If a migration fails half way, stop. Do not re-run destructive SQL by hand.

## 5. Deploy the CLI API function

```bash
supabase functions deploy cli-api --no-verify-jwt
supabase secrets set \
  ENVNOOK_CLERK_ISSUER=https://your-instance.clerk.accounts.dev \
  ENVNOOK_CLERK_OAUTH_CLIENT_ID=your_oauth_client_id
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions by the
platform. Do not add them to the repository.

`--no-verify-jwt` is correct here: Supabase would check a Supabase JWT, and the
CLI sends a Clerk OAuth token. The function verifies the Clerk token itself.

## 6. Function secrets checklist

| Secret | Where it lives | Never in |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase function runtime | Browser, CLI, git |
| `ENVNOOK_CLERK_ISSUER` | Function secret (public value) | — |
| `ENVNOOK_CLERK_OAUTH_CLIENT_ID` | Function secret (public value) | — |
| `CLERK_SECRET_KEY` | Not needed by this project | Anywhere |

## 7. Verify after deploy

```bash
curl -s "https://<ref>.supabase.co/functions/v1/cli-api?action=health"
# {"ok":true}

curl -s "https://<ref>.supabase.co/functions/v1/cli-api?action=me"
# {"error":"Your session is not valid. Run: envnook login","code":"unauthenticated"}
```

The second call proves that the function rejects requests without a token.

## 8. RLS checks

`supabase/tests/rls_test.sql` creates a project for a fake user, tries to spoof
the owner, then switches to a second user and anon. Run it only on a local
database:

```bash
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)" -f supabase/tests/rls_test.sql
```

It has not been executed yet in this environment.
