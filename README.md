# EnvNook

Encrypted environment variables, shared between your dashboard and your terminal.

EnvNook keeps project secrets as ciphertext. Values are encrypted on your machine
with AES-256-GCM. Supabase stores ciphertext and metadata. Your passphrase and
vault key never leave the device.

## Status

This build is the authentication and synchronization foundation.

| Area | Status |
| --- | --- |
| Clerk sign-up, sign-in, sign-out, protected routes | Implemented |
| Dashboard: projects, environments, account, security, CLI guide | Implemented |
| Database schema and RLS migrations | Written, not applied to any database |
| Vault setup (passphrase, recovery key, wrapped vault key) | Implemented |
| CLI login (Clerk OAuth, PKCE, loopback callback) | Implemented |
| CLI init, projects, environments, status, diff | Implemented |
| CLI push and pull with local encryption | Implemented |
| CLI backup (ciphertext export) | Implemented |
| CLI restore | Not available (reports clearly) |
| Value reveal or editing in the browser | Not implemented (planned) |
| Rotation, device management, teams | Not implemented (planned) |

Testing is described at the end of this file. Nothing here has been run against
a live Supabase project or a live Clerk application yet, because no keys were
present in this environment.

## Stack

React 19 + TypeScript + Vite, Tailwind CSS v4, React Icons, Clerk, Supabase
PostgreSQL with row level security, Supabase Edge Functions, Node.js CLI.

## Local setup

```bash
npm install
cp .env.example .env.local   # then fill in the public values
npm run dev                  # http://127.0.0.1:5173
```

Required public environment variables:

| Name | Where to find it |
| --- | --- |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk dashboard → API keys |
| `VITE_SUPABASE_URL` | Supabase → Project settings → API |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project settings → API |

Never put `CLERK_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in this app. The
service role key is used only inside the `cli-api` Edge Function secrets.

## Connect Clerk to Supabase

1. In Clerk, open the Supabase integration page and activate it. Copy the Clerk
   domain.
2. In Supabase, go to Authentication → Sign In / Providers → Add provider →
   Clerk. Paste the domain.
3. Confirm session tokens include `"role": "authenticated"` and are signed with
   an asymmetric key.

Supabase verifies the Clerk JWT with Clerk's public keys. There is no shared
secret and no Supabase Auth user row. See `docs/SUPABASE_SETUP.md`.

## Database

Migrations live in `supabase/migrations`. They are not applied anywhere yet.

```bash
supabase start
supabase db reset          # local only
supabase migration list
```

Read `docs/SUPABASE_SETUP.md` before you apply anything to a remote project.

## CLI

```bash
npm run build:cli
npm link -w envnook-cli
envnook login
envnook init
envnook pull
envnook push
```

The CLI is a public OAuth client. `envnook login` opens the browser, completes
Clerk's authorization code flow with PKCE, and stores the token set in the OS
keychain, or in a `0600` file if no keychain is available. Tokens are never
printed and never passed as command line arguments.

Set these public values once:

```bash
export ENVNOOK_CLERK_ISSUER=https://your-instance.clerk.accounts.dev
export ENVNOOK_CLERK_OAUTH_CLIENT_ID=your_oauth_client_id
export ENVNOOK_API_URL=https://<ref>.supabase.co/functions/v1/cli-api
```

Create the OAuth application in Clerk: Dashboard → OAuth applications → Create,
redirect URI `http://127.0.0.1/callback`, public client, require PKCE, scopes
`openid profile email offline_access`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on 127.0.0.1 |
| `npm run build` | Build the CLI, typecheck, build the web app |
| `npm run typecheck` | TypeScript for both packages |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests |
| `npm run build:cli` | Bundle the CLI with esbuild |

## Security notes

- AES-256-GCM through Web Crypto. Argon2id through `hash-wasm`. No custom crypto.
- Every ciphertext is bound to its owner, row and version with AAD, so a moved
  row fails to decrypt.
- RLS compares a `text` owner column to `auth.jwt()->>'sub'`. `auth.uid()` is not
  used, because Clerk ids are not UUIDs.
- The CLI calls a Supabase Edge Function. The function verifies the Clerk OAuth
  token against Clerk's JWKS, then uses the service role with an explicit
  `user_id` filter. The service role key is never in the browser or the CLI.
- The CLI asks for the vault passphrase on each push and pull. It stores no key.

Read `SECURITY.md` and `THREAT_MODEL.md` for the full design.

## Testing

```bash
npm test
```

Unit tests cover AES-256-GCM round trips, AAD and version-tampering rejection,
Argon2id vault wrapping, recovery keys, env file parsing, local config safety,
credential file permissions, and the CLI's unauthenticated guard.

`supabase/tests/rls_test.sql` holds RLS checks. It needs a local database and has
not been run yet.

## Documentation

`PRODUCT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `SECURITY.md`, `THREAT_MODEL.md`,
`DATABASE_DESIGN.md`, `FREE_TIER_AUDIT.md`, `DEVELOPMENT_ROADMAP.md`,
`API_DOCUMENTATION.md`, `CLI_DOCUMENTATION.md`, `CHANGELOG.md`,
`docs/SUPABASE_SETUP.md`.
