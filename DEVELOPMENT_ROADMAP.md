# EnvNook — Development Roadmap

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Current phase | Phase 0 complete, awaiting approval |
| Rule | No phase starts before the previous gate passes |

## 1. Phase map

| Phase | Goal | Gate to pass |
| --- | --- | --- |
| 0 | Research, docs, threat model, free-tier audit | Owner review of all ten docs |
| 1 | App shell, Clerk auth, protected routes, dashboard | Two-user isolation test, build passes |
| 2 | Crypto module, vault setup, recovery key | Threat model sign-off, crypto review |
| 3 | Secrets, versions, reveal, lock | Crypto tests, RLS tests |
| 4 | Device sync, rotation, backup, restore | Restore test on a clean profile |
| 5 | CLI | Token flow review, no plaintext on disk |
| 6 | Teams, B2B | Not planned, design only |

Phase 1 has **no encryption code**. It must not store a real secret.

## 2. Phase 0 — Done in this task

Deliverables:

1. Product requirements, architecture, security design, threat model.
2. Database design with RLS policies and functions (not applied).
3. Free-tier audit with sources and dates.
4. API and CLI documentation (design).
5. Changelog entry.

Checks: documents reviewed by the owner. No code, no migration, no deploy.

Exit criteria:

- [ ] Owner reads `SECURITY.md` section 12 and answers the open decisions.
- [ ] Owner accepts or rejects the Vercel Hobby commercial-use risk.
- [ ] Owner accepts the no-MFA risk on Clerk Hobby.

## 3. Phase 1 — Readiness plan

### 3.1 Prerequisites (owner actions, in this order)

1. Confirm the Supabase project is active and note its region.
2. Confirm the Clerk application exists, and set the allowed origins to
   `http://localhost:5173` and the future Vercel domain.
3. Enable the Clerk Supabase integration at
   <https://dashboard.clerk.com/setup/supabase>. Copy the Clerk domain.
4. In Supabase: Authentication → Sign In / Providers → Add provider → Clerk.
   Paste the Clerk domain. Do not use the old JWT template method.
5. Confirm the session token has `"role": "authenticated"` and an asymmetric
   signing key.
6. Create `.env.local` with the three public values. Do not commit it.

Environment variables (public, safe to ship, still not hard-coded):

```
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

The service role key is not needed in Phase 1 and must not appear in the repo or
in Vercel.

### 3.2 Scaffold

```bash
npm create vite@latest . -- --template react-ts
npm install
npm install @clerk/clerk-react @supabase/supabase-js react-router-dom react-icons zod
npm install -D tailwindcss @tailwindcss/vite
```

Add `tailwindcss()` to the Vite plugins and `@import "tailwindcss";` to
`src/index.css`. No `tailwind.config.js` is needed for v4.

### 3.3 Files to create

```
src/
  main.tsx                     ClerkProvider + router
  app/App.tsx                  route table
  app/providers.tsx            ThemeProvider, SupabaseProvider
  app/ErrorBoundary.tsx
  auth/ProtectedRoute.tsx      redirect signed-out users
  auth/useSupabase.ts          createClient with accessToken callback
  auth/SignInPage.tsx          <SignIn routing="path" path="/sign-in" />
  auth/SignUpPage.tsx
  components/AppShell.tsx      sidebar + header
  components/EmptyState.tsx
  components/LoadingScreen.tsx
  data/supabase.ts             client factory, no global singleton with stale token
  data/types.ts                generated Database types
  features/dashboard/DashboardPage.tsx
  features/dashboard/StatCard.tsx
  features/vaults/VaultListPage.tsx
  features/vaults/VaultCreateDialog.tsx
  features/settings/SettingsPage.tsx
  lib/env.ts                   read and validate VITE_* values
  lib/format.ts
  index.css
```

No `features/secrets` in Phase 1 except an empty state that says "Vault setup
comes next". Do not render sample values.

### 3.4 Routes

| Path | Access | Content |
| --- | --- | --- |
| `/` | Public | Landing: what EnvNook does, sign-in link |
| `/sign-in/*` | Public | Clerk component |
| `/sign-up/*` | Public | Clerk component |
| `/app` | Protected | Dashboard overview |
| `/app/vaults` | Protected | Vault list, empty state |
| `/app/vaults/:id` | Protected | Placeholder, no secrets yet |
| `/app/settings` | Protected | Account, sign-out, security notice |
| `*` | Public | Not found |

### 3.5 Protected route logic

1. `useAuth()` from Clerk. While `isLoaded` is false, show a full-page loader.
2. If `isSignedIn` is false, `<Navigate to="/sign-in" replace />` and keep the
   intended path in state.
3. If signed in, render `<Outlet />` inside `AppShell`.
4. After sign-in, go back to the saved path, or `/app`.

The guard is for user experience only. Supabase checks the JWT.

### 3.6 Supabase client

- Create the client once per app, with an `accessToken` callback that calls
  `getToken({ template: 'supabase' })` only if a template is required. With the
  native integration, `getToken()` is enough. Verify during setup.
- Do not create a new client per render.
- Do not set a static `Authorization` header with a token captured at login.
- Use the `anon` key only. It is designed to be public; RLS is the control.

### 3.7 Dashboard architecture

```
AppShell
├── Sidebar: Dashboard, Vaults, Settings, user button
├── Header: page title, vault lock state (Phase 3), theme
└── Outlet
    └── DashboardPage
        ├── StatCard: vaults (real count from Supabase)
        ├── StatCard: secrets (0 until Phase 3; label "Secrets")
        ├── StatCard: last updated (real timestamp or "—")
        └── EmptyState: "Create your first vault"
```

Rules:

- Every number comes from a real query. A failure shows an error, not a zero.
- No chart, no fake trend, no invented activity feed.
- "Secrets: 0" is real only after the table is queried. Before that, show a
  loading skeleton.
- Rows are filtered by RLS. Do not filter by user id in the client as a security
  measure. An extra client filter is fine for clarity, not for protection.

### 3.8 Phase 1 data access

Phase 1 needs only:

- `select id, name, created_at from vaults order by created_at desc`
- `select id, type, name from workspaces`
- `rpc('bootstrap_account')` once after first sign-in

No table should be created before the owner approves the migration plan. If the
dashboard needs `vaults` and `workspaces`, apply migrations `0001`–`0006` to a
**local** Supabase instance or a branch database first. Never to production
without approval.

### 3.9 Phase 1 acceptance tests

| # | Test | Pass condition |
| --- | --- | --- |
| 1 | Visit `/app` signed out | Redirect to `/sign-in` |
| 2 | Sign in | Land on `/app` |
| 3 | Reload `/app` | Session persists, no flash of sign-in page |
| 4 | User A reads vaults | Only A's rows |
| 5 | User B reads A's vault by id | Zero rows, no error details |
| 6 | User B inserts a row with A's workspace id | Rejected by RLS |
| 7 | Sign out | Back to `/`, protected route redirects |
| 8 | Build | `npm run build` exits 0 |
| 9 | Types | `npx tsc --noEmit` exits 0 |
| 10 | Empty state | No sample data anywhere in the bundle |

Test 4 to 6 use two real Clerk users in development, or two sessions with the
`anon` key and no token for the negative case.

### 3.10 Phase 1 exit criteria

- [ ] App runs on `127.0.0.1:5173`.
- [ ] Build and typecheck pass.
- [ ] All ten tests above pass and are recorded.
- [ ] No service role key in the repo, env files or bundle.
- [ ] No secret value stored anywhere.
- [ ] Owner reviewed the dashboard in a browser.

## 4. Phase 2 — Crypto and key setup (not started)

Order matters:

1. Crypto module with its own tests. No UI.
2. Test vectors: encrypt, decrypt, wrong AAD, wrong key, IV uniqueness.
3. Unlock screen and key setup, in a local-only mode first.
4. Wrapped key storage after the threat model is signed off.
5. Recovery key generation and confirmation.
6. External review of `src/crypto/**` by a second person or a careful self-review
   against `SECURITY.md` section 2.

Gate: no secret is stored until the AAD and IV rules are reviewed.

## 5. Phase 3 — Secrets

- Create, edit, soft delete.
- Version list, no diff.
- Reveal, copy with 30 s clear.
- Idle lock and manual lock.
- RLS tests for every command.

## 6. Phase 4 — Sync, rotation, backup

- Second device unlock.
- Passphrase change.
- Recovery key rotation.
- Vault key rotation with resume.
- Export and restore.
- Optional device keys.

## 7. Phase 5 — CLI

- `login` with a browser device flow.
- `pull`, `push`, `run`, `diff`, `rotate`, `backup`.
- Token in the OS keychain or a `0600` file.
- Never write plaintext except to an explicit `--out` target.
- See `CLI_DOCUMENTATION.md`.

## 8. Phase 6 — Teams

Not planned. The schema and RLS are ready for `clerk_org_id` and
`workspace_members`. Clerk Hobby allows 100 organisations with 20 members each.
More members needs a paid add-on.

## 9. Definition of done for every phase

1. Types pass, build passes.
2. New RLS has a two-user test.
3. No new paid service.
4. Docs updated, including `CHANGELOG.md`.
5. Threat model reviewed for new attack surface.
6. Owner approves before the next phase starts.

## 10. Estimated effort

| Phase | Size | Note |
| --- | --- | --- |
| 1 | 1–2 days | Scaffold, auth, shell, empty dashboard |
| 2 | 3–5 days | Crypto, tests, setup and recovery UI |
| 3 | 3–5 days | CRUD, versions, lock |
| 4 | 3–4 days | Rotation and restore tests |
| 5 | 3–5 days | CLI and token handling |

These are rough. Security review time is not included.
