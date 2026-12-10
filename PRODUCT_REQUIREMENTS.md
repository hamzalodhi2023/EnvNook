# EnvNook — Product Requirements

| Item | Value |
| --- | --- |
| Document status | Draft for review |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Phase | Phase 0 (research and design). No code yet. |
| Owner | Project owner |

## 1. Problem

Developers keep secrets in `.env` files. These files leak. They get committed by
mistake, copied into chat, and stored in shared drives. Teams also have no clear
record of who changed which secret, and no safe way to share values between
machines.

EnvNook stores environment variables as ciphertext. The server never gets the
keys. A user can read a value only on a device that has unlocked the vault.

## 2. Goals

1. Store environment variables with client-side encryption.
2. Give each user a private space. No user can read another user's data.
3. Keep a version history of every secret, also encrypted.
4. Let a user recover access with a recovery key if the passphrase is lost.
5. Sync ciphertext between devices.
6. Stay at $0 per month for the project owner and for early users.
7. Leave a clean path to teams (B2B) later, without a rewrite.

## 3. Non-goals (Phase 1)

- No team or organisation features. The data model allows them later.
- No server-side decryption. There is no "admin can read secrets" feature.
- No secret injection into CI/CD pipelines.
- No secret scanning of repositories.
- No paid plans, billing, or usage metering.
- No mobile apps.
- No migration of existing `.env` files at scale. One vault import comes later.

## 4. Users

| User | Need | Pain today |
| --- | --- | --- |
| Solo developer | Keep API keys in one place, on many devices | `.env` files on each machine drift |
| Freelancer | Separate secrets per client project | Shared spreadsheets and chat messages |
| Small team (later) | Shared vault with roles | No audit trail, no safe handover |

Phase 1 serves the solo developer only.

## 5. User stories (Phase 1)

- As a new user, I sign up with Clerk and reach a dashboard.
- As a user, I create a vault passphrase. EnvNook shows me a recovery key once.
- As a user, I create a vault and add a secret. I see only a masked value.
- As a user, I reveal a secret after I unlock the vault.
- As a user, I edit a secret and see the old version in history.
- As a user, I lock the vault and the plaintext is removed from the page.
- As a user, I sign in on a second device, enter my passphrase, and see the
  same secrets.
- As a user, I restore access with my recovery key when I forget the passphrase.
- As a user, I sign out and my browser holds no key material.

## 6. Functional requirements

### 6.1 Authentication

- FR-A1: Sign-up and sign-in use Clerk. No custom password storage.
- FR-A2: All app routes except the landing page and Clerk routes are protected.
- FR-A3: A signed-out user who opens a protected route goes to sign-in.
- FR-A4: The app shows the signed-in user's name or email in the header.

### 6.2 Vault and key setup

- FR-K1: A first-time user sets a vault passphrase of at least 12 characters.
- FR-K2: The app shows a recovery key one time, with a copy and download action.
- FR-K3: The app asks the user to confirm the recovery key before setup ends.
- FR-K4: The passphrase never leaves the browser and is never logged.
- FR-K5: The wrapped vault key is stored on the server. The vault key itself is
  stored only in browser memory.

### 6.3 Secrets

- FR-S1: A user can create, read, update and delete (soft delete) a secret.
- FR-S2: Each secret has a name, an environment (`development`, `staging`,
  `production`), and a value.
- FR-S3: Values are masked by default. Reveal needs an unlocked vault.
- FR-S4: Copy to clipboard clears after 30 seconds.
- FR-S5: Every change creates a new encrypted version. Old versions are read-only.
- FR-S6: The UI shows a version list with date, author and an optional note.
- FR-S7: A secret name is unique per vault and environment.

### 6.4 Vault state

- FR-V1: The vault auto-locks after 15 minutes with no activity.
- FR-V2: Lock clears the vault key and all plaintext from memory and the DOM.
- FR-V3: A page reload requires the passphrase again.

### 6.5 Dashboard

- FR-D1: The dashboard shows real data only. No placeholder or sample secrets.
- FR-D2: Empty states explain the next action.
- FR-D3: The dashboard shows vault count, secret count and last update time.
- FR-D4: Errors are shown as plain text near the action that failed.

### 6.6 Recovery and rotation

- FR-R1: A recovery key alone can unlock the vault key on a new device.
- FR-R2: A passphrase change re-wraps the vault key. It does not re-encrypt data.
- FR-R3: The user can generate a new recovery key. The old key stops working.
- FR-R4: A user who loses both the passphrase and the recovery key loses access.
  The UI must say this before setup ends.

## 7. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Security | AES-256-GCM for all secret values. No custom crypto code. |
| Security | Every table has row level security (RLS) enabled and forced. |
| Security | No secret or key in logs, URLs, analytics or error reports. |
| Privacy | The server stores ciphertext and metadata only. |
| Performance | Dashboard first paint under 2 s on a warm CDN cache. |
| Performance | Unlock under 3 s on a mid-range laptop. |
| Accessibility | Keyboard reachable controls, labels on all inputs, 4.5:1 contrast. |
| Browser support | Last two versions of Chrome, Firefox, Safari and Edge. |
| Cost | $0 per month at current limits, with no card on file. |
| Portability | Export of ciphertext plus wrapped keys at any time. |

## 8. Constraints

- Free tiers only: Supabase Free, Clerk Hobby, Vercel Hobby, GitHub Free.
- Supabase Free pauses a project after 7 days of low activity.
- Supabase Free has no automatic backups.
- Clerk Hobby has no multi-factor authentication and a fixed 7-day session.
- Vercel Hobby is for non-commercial use only.
- No paid dependency, no paid API, no paid font or icon set.

## 9. Success criteria for Phase 1

1. A new user signs up and lands on a protected dashboard.
2. Two users cannot see each other's rows, proven by tests with two tokens.
3. A secret is stored as ciphertext, checked by reading the raw column.
4. A reload locks the vault. Unlock needs the passphrase.
5. The build passes. The app runs on `localhost`.
6. No paid service is enabled and no card is added.

## 10. Open product questions

- Should secret names be encrypted too? This affects search and sorting.
- Is a separate vault passphrase acceptable, or will users expect one login?
- Do we support CSV import of `.env` files in Phase 1? Default: no.
- Which environments are fixed values, or can the user define them?

These are listed again in `SECURITY.md` section 12 and must be closed before
Phase 2.
