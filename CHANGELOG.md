# Changelog

All notable changes to EnvNook are listed here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Nothing yet.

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
