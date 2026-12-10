# EnvNook — Architecture

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Status | Design only. Nothing is built. |

## 1. Shape of the system

EnvNook is a browser app with no own backend server. The browser talks to Clerk
for identity and to Supabase for data. All encryption and decryption happens in
the browser.

```
+--------------------- Browser ----------------------+
|  React + TS + Vite                                 |
|  +----------+  +-----------+  +-----------------+   |
|  | Clerk    |  | Crypto    |  | Supabase client |   |
|  | React    |  | module    |  | (anon key + JWT)|   |
|  +----+-----+  +-----+-----+  +--------+--------+   |
+-------|--------------|---------------|------------+
        |              |               |
        v              v               v
   +---------+    (memory only)   +-----------+
   | Clerk   |                    | Supabase  |
   | (auth)  |--- session JWT --->| PostgREST |
   +---------+                    | Postgres  |
                                  | + RLS     |
                                  +-----------+
```

Key point: Supabase checks the Clerk JWT signature with Clerk's public keys
(third-party auth, JWKS). There is no shared JWT secret and no Supabase Auth
user row.

## 2. Technology choices

| Layer | Choice | Reason |
| --- | --- | --- |
| UI | React 19 + TypeScript | Required by project. |
| Build | Vite | Fast dev server, simple static output. |
| Styles | Tailwind CSS v4 | Required by project, no runtime cost. |
| Icons | `react-icons` | MIT, tree-shakeable. |
| Auth | `@clerk/clerk-react` | Required. B2C now, orgs later. |
| Data | `@supabase/supabase-js` | REST and Realtime with RLS. |
| Crypto | Web Crypto API + `hash-wasm` (Argon2id) | Standard primitives only. |
| Validation | `zod` | One schema for forms and API input. |
| Routing | `react-router-dom` | Nested routes and guards. |
| Hosting | Vercel Hobby (static) | Free. Commercial use limit applies. |

No state library in Phase 1. React context plus local state is enough. Add one
only if the vault state becomes hard to follow.

## 3. Module boundaries

```
src/
  app/            route table, providers, error boundary
  auth/           Clerk wrapper, protected route, token getter
  crypto/         the only place that touches key material
    kdf.ts        Argon2id and HKDF helpers
    aead.ts       AES-256-GCM encrypt/decrypt with AAD
    keys.ts       key creation, wrapping, unwrapping, rotation
    encoding.ts   base64url, constant-time compare, zeroing helpers
  data/           Supabase client, typed queries, RLS-safe mutations
  pages/           one file per route
    ProjectsPage, ProjectDetailPage, SecurityPage, CliPage, AccountPage
  data/api.ts      typed Postgres queries used by the pages
  components/     shared UI, no crypto imports
  lib/            formatting, clipboard, timeouts
```

Rule: only `src/crypto/**` imports key material. Components receive plaintext
strings and callbacks. This keeps the audit surface small.

## 4. Data flow

### 4.1 First sign-in

1. Clerk returns a session. The app reads the user id (`sub`).
2. The app queries `profiles` for a key setup record.
3. If none, the app opens the setup screen: passphrase, then recovery key.
4. The browser creates a random vault key (VK, 32 bytes).
5. The browser derives a key encryption key (KEK) from the passphrase with
   Argon2id and a random salt.
6. The browser wraps VK with the KEK (AES-256-GCM) and sends only the wrapped
   VK, the salt and the KDF parameters to Supabase.
7. The browser makes a recovery key, wraps VK a second time with a key derived
   from the recovery key, and sends that wrapped copy too.
8. VK stays in memory until lock or reload.

### 4.2 Read values

1. The dashboard lists project and environment metadata and variable names. It
   never holds a plaintext value.
2. The CLI calls `envnook pull`. The Edge Function verifies the Clerk token and
   returns the wrapped vault key, the wrapped environment key and ciphertext.
3. The CLI unwraps the vault key with the passphrase, then the environment key,
   then decrypts each value. Plaintext stays in the CLI process.
4. AAD binds ciphertext to `user_id`, `environment_id`, the variable name and
   the value version. A row moved to another account fails to decrypt.

### 4.3 Write values

1. The CLI takes values from the local `.env` file and encrypts each one with a
   fresh 96-bit IV.
2. It posts ciphertext only to `cli-api`, which calls
   `save_environment_snapshot(...)`.
3. That function replaces the variable set and inserts a new
   `environment_versions` row in one transaction, so the two cannot diverge.

## 5. State model (client)

| State | Lives in | Cleared on |
| --- | --- | --- |
| Clerk session | Clerk SDK (cookie) | Sign-out, 7-day expiry |
| Vault key (CryptoKey) | memory, non-extractable where possible | lock, reload, 15 min idle |
| Secret plaintext | component state | hide, unmount, lock |
| Clipboard | OS clipboard | 30 s timer |
| Selected vault | URL and context | navigation |

Never write the vault key or a passphrase to `localStorage`, `sessionStorage`,
IndexedDB or a cookie. That is a hard rule.

## 6. Backend shape

There is no custom API server in Phase 1. The "API" is PostgREST with RLS plus a
small set of Postgres functions:

- `bootstrap_profile(display_name)` — creates the caller's profile row once.
- `save_environment_snapshot(...)` — service role only; writes the wrapped key,
  the variable set and a new version in one transaction. Called by `cli-api`.
- `ensure_profile_row()` — trigger that creates the owner profile before a
  project, environment, variable or version row is written.
- `write_audit_log()` — trigger that appends to `audit_logs`.

All functions are `security definer` with `set search_path = ''`, and each one
checks `auth.jwt() ->> 'sub'`.

## 7. Deployment

- Build output is static. Vercel serves it from the CDN.
- One rewrite sends unknown paths to `index.html` for client routing.
- Environment variables in Vercel: only `VITE_CLERK_PUBLISHABLE_KEY` and
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. All are public by design.
- The Supabase service role key is never used in the frontend and never stored in
  the repo. Phase 1 needs no service role at all.

## 8. Phases

| Phase | Content | Gate |
| --- | --- | --- |
| 0 | Docs, threat model, free-tier audit (this one) | Owner review |
| 1 | Auth, protected routes, dashboard shell, empty states | Two-user isolation test |
| 2 | Crypto module, vault setup, recovery key | Threat model sign-off |
| 3 | Secrets CRUD, versions, lock and reveal | Crypto review |
| 4 | Device sync, rotation, backup and restore | Recovery test |
| 5 | CLI | Token flow review |
| 6 | Teams (B2B) | Not planned |

Phase 2 must not start before the threat model and key-management design are
reviewed. Phase 1 contains no encryption code.

## 9. Failure modes

| Failure | Effect | Handling |
| --- | --- | --- |
| Supabase project paused | All data calls fail | Show a clear banner, not a blank page |
| Clerk token expired | 401 from PostgREST | Refresh token once, then sign-out |
| Wrong passphrase | Unwrap fails | Show an error, allow retry, rate limit locally |
| Corrupt ciphertext | GCM tag mismatch | Mark the version unreadable, keep the row |
| Lost wrapped key row | User cannot unlock | Recovery key path, then support can do nothing |

## 10. Implemented data paths

The zero-server shape changed in one place after the CLI was built.

| Client | Path | Access control |
| --- | --- | --- |
| Browser | Clerk session token to PostgREST | RLS on every table |
| CLI | Clerk OAuth token to `cli-api` Edge Function | Token check, then explicit `user_id` filter with the service role |

Each user has a wrapped vault key in `profiles`. Environments hold a wrapped
per-environment key. Both are ciphertext to the server.

The CLI cannot use PostgREST directly. Supabase third-party auth expects Clerk
session tokens with `role: authenticated`, which a CLI cannot obtain, and a custom
JWT minter was rejected as unnecessary. The Edge Function verifies the Clerk
token itself, so no token is minted anywhere.

## 11. What this architecture avoids

- No shared secret between Clerk and Supabase.
- No plaintext secret in any request body.
- No server-side decrypt endpoint to attack.
- No `security definer` function without a search path and a user check.
- No service role key in the browser.
