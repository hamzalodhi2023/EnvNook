# Changelog

All notable changes to EnvNook are listed here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Nothing yet.

## [0.3.2] — 2026-12-10

### Fixed

- Sign-in stayed on the form after a successful login and then showed
  "You're already signed in." with HTTP 400 from Clerk. The pages used the Core 2
  legacy hooks, whose session did not update the Core 3 auth state, so the app
  kept treating the user as signed out.
- Sign-in, sign-up, password reset and the SSO callback now use the Clerk Core 3
  hooks: `signIn.password()`, `signIn.sso()`, `signIn.finalize()`,
  `signUp.password()`, `signUp.verifications.*`, `signUp.finalize()` and
  `HandleSSOCallback`. A completed sign-in always routes to `/app`.

## [0.3.1] — 2026-12-10

### Added

- Database migrations 3–5 for Supabase Cloud: owner foreign keys and composite
  ownership keys, value size checks, a profile row for every owner, the missing
  `current_user_id()` execute grant, soft-delete isolation for environments,
  variables and versions, CLI audit coverage, and schema assertions.
- `docs/SUPABASE_SETUP.md` is now a Supabase Cloud SQL Editor runbook, with no
  Docker step.

### Changed

- Migrations 1 and 2 run in one transaction each.
- `DATABASE_DESIGN.md` and `ARCHITECTURE.md` now describe the real schema
  (`profiles`, `projects`, `environments`, encrypted variables, versions),
  not the earlier workspace/vault draft.

## [0.2.2] — 2026-12-10

### Fixed

- CLI login asked for `offline_access`, and Clerk rejected it with
  `invalid_scope`. The CLI now asks for `openid profile email` only.
- A refresh token is optional. If Clerk sends none, the CLI warns at sign-in and
  asks for a new sign-in when the access token expires. It deletes the dead
  credentials instead of reusing them. A failed refresh clears the session too.

## [0.2.1] — 2026-12-10

### Fixed

- CLI login used a random loopback port, so the `redirect_uri` could not match
  the URI registered in Clerk. The callback now uses the fixed port 53682 on
  `127.0.0.1`, or the port in `ENVNOOK_OAUTH_PORT`. The same
  `http://127.0.0.1:<port>/callback` string goes to the authorization request
  and the token exchange.
- An occupied port now stops login with a clear message. The CLI never switches
  to another port on its own.

## [0.3.0] — 2026-12-10

### Added

- `@clerk/react` 6 (Clerk Core 3) replaces `@clerk/clerk-react` 5. The older
  SDK is rejected by current Clerk instances, so sign-in and sign-up failed
  before this change. Auth pages use the `/legacy` sign-in and sign-up hooks,
  which keep the existing flows working under Core 3.
- Sign-up form includes the `#clerk-captcha` mount point that Core 3 requires.
- Central design tokens in `src/index.css`: canvas, surface, line, ink levels,
  brand, success, warning, danger and focus ring, with separate light and dark
  values.
- Custom EnvNook sign-in, sign-up, email verification, forgot-password and SSO
  callback pages built on the Clerk SDK (`useSignIn`, `useSignUp`,
  `AuthenticateWithRedirectCallback`).
- Custom account page: name, password change, active sessions, sign-out of other
  sessions, connected providers, theme.
- Custom user menu with initials avatar, account links and sign-out.
- `Brand` component shared by the landing page, auth pages, shell and 404.

### Changed

- Replaced Clerk prebuilt UI (`SignIn`, `SignUp`, `UserButton`, `UserProfile`,
  `openUserProfile`) with EnvNook interfaces. Authentication still runs on Clerk.
- Replaced `appearance` style overrides with the project token system.
- Every page and component uses semantic colour classes instead of raw slate,
  indigo, rose, emerald and amber values.
- Disabled buttons now use a legible muted style instead of 50% opacity.
- Errors from a failed network request now show a plain message.
- Project and environment tables get a card layout on small screens.
- Modal closes on Escape, locks page scroll and stacks its actions on mobile.

### Not removed

- Clerk still shows its own screens for social provider consent and password
  reset emails sent by its hosted mailer. See README.

## [0.2.0] — 2026-12-10

### Added

- React + TypeScript + Vite app with Tailwind CSS v4, React Icons and dark/light
  themes.
- Clerk authentication: sign-up, sign-in, sign-out, session handling, protected
  routes, account page, Google and GitHub providers (enable them in the Clerk
  dashboard).
- Dashboard with real data only: project and environment counts, encrypted
  variable count, recent projects, vault status, CLI guide.
- Projects: create, list, rename, soft delete.
- Environments: create, list, rename, soft delete, duplicate (structure only),
  development/staging/production/custom.
- Vault setup: Argon2id key derivation, AES-256-GCM key wrapping, one-time
  recovery key with download, confirmation before setup ends.
- Supabase migrations: profiles, projects, environments, encrypted_variables,
  environment_versions, devices, backups, audit_logs, helper functions, audit
  triggers, RLS policies, and `save_environment_snapshot`.
- `cli-api` Edge Function: verifies Clerk OAuth tokens with Clerk JWKS, scopes
  every query to the verified subject, server-side snapshot writes.
- CLI: `login`, `logout`, `whoami`, `init`, `projects`, `environments`, `pull`,
  `push`, `status`, `diff`, `backup`.
- Tests: 33 unit tests for crypto, env parsing, local config and the auth guard.
- `README.md`, `docs/SUPABASE_SETUP.md`, `.env.example`, `vercel.json`.

### Changed

- Entity names follow the implementation request: projects and environments
  replace the earlier generic workspaces and secrets tables.

### Not included

- CLI `restore` reports that it is not available.
- Browser-side reveal, editing and rotation are not implemented.

### Notes

- No migration was applied to a remote database.
- Nothing was deployed. No Supabase project or Clerk application was contacted.

## [0.1.0] — 2026-12-10

### Added

- `PRODUCT_REQUIREMENTS.md`: users, goals, functional and non-functional
  requirements, success criteria, open product questions.
- `ARCHITECTURE.md`: system shape, module boundaries, data flows, client state,
  backend shape, deployment, failure modes.
- `SECURITY.md`: AES-256-GCM design, Argon2id key derivation, key hierarchy,
  recovery key, rotation, version history, backup, device sync, RLS rules, Clerk
  JWT checks, open decisions and a review checklist.
- `THREAT_MODEL.md`: assets, actors, trust boundaries, STRIDE analysis, 14-item
  risk register, assumptions, review gates.
- `DATABASE_DESIGN.md`: nine tables, helper functions, RLS policies,
  `bootstrap_account`, atomic secret write, indexes, migration plan, capacity
  estimate.
- `FREE_TIER_AUDIT.md`: current Supabase, Clerk, Vercel, GitHub and npm limits,
  pause and overage behaviour, costs, monitoring tasks, upgrade triggers.
- `DEVELOPMENT_ROADMAP.md`: six phases, Phase 1 file and route plan, ten
  acceptance tests, definition of done.
- `API_DOCUMENTATION.md`: PostgREST endpoints, payloads, error codes, pagination,
  security notes.
- `CLI_DOCUMENTATION.md`: commands, config paths, exit codes, security notes,
  test plan.
- `CHANGELOG.md`: this file.

### Notes

- Documentation only. No application code, no dependency install, no migration,
  no deployment, no commit.
- No production database was touched.
- Phase 1 is not started.
