# EnvNook — Threat Model

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Method | Asset list, trust boundaries, STRIDE, risk register |
| Status | Draft for review. Phase 2 is blocked until this is signed off. |

## 1. Scope

In scope: browser app, Supabase database and RLS, Clerk authentication, static
hosting, user devices, and the planned CLI.

Out of scope for this version: Supabase platform compromise, Clerk platform
compromise, and the security of the user's operating system.

## 2. Assets

| Asset | Sensitivity | Where it lives |
| --- | --- | --- |
| Secret plaintext (API keys, tokens) | Critical | Browser memory, clipboard, user's `.env` |
| Vault key (VK) | Critical | Browser memory, wrapped in database |
| Vault passphrase | Critical | User's memory, browser input |
| Recovery key | Critical | User's offline copy |
| Per-secret data keys (DK) | High | Wrapped in database |
| Ciphertext | Medium | Supabase Postgres |
| Secret names, environments | Medium | Supabase, some in ciphertext |
| User identity (email, Clerk id) | Medium | Clerk, `profiles` |
| Audit trail | Low | Supabase |
| Clerk session token | High | Browser cookie, request headers |

## 3. Actors

| Actor | Capability |
| --- | --- |
| Anonymous internet user | Can reach the static site and public API endpoints |
| Signed-in user A | Full access to own vault, valid JWT |
| Malicious signed-in user B | Valid JWT, tries to read A's rows |
| Compromised browser extension | Reads DOM, storage and keystrokes of the page |
| Database reader (leaked dump, insider) | Reads all ciphertext and metadata, no keys |
| Network attacker | Can read or change traffic without TLS |
| Supply chain attacker | Malicious npm package or CDN script |
| Lost or stolen device | Full local access until remote revocation |

## 4. Trust boundaries

```
[User device] --TLS--> [Vercel CDN]        (static files, no data)
[User device] --TLS--> [Clerk]             (identity, session cookie)
[User device] --TLS--> [Supabase PostgREST]---> [Postgres + RLS]
                                                   |
                                            [backups / exports]
```

Boundary notes:

1. Plaintext crosses no boundary. It must exist only inside the first box.
2. Supabase is inside the "untrusted for confidentiality" zone. It enforces
   access control, but it can read everything it stores.
3. Clerk is trusted for identity only. It never sees a vault key.
4. TLS is required in both directions. Hosting and database providers enforce it.

## 5. STRIDE analysis

### 5.1 Spoofing

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| Stolen Clerk session cookie | Full account access, but no vault plaintext without the passphrase | Clerk session controls, 7-day fixed lifetime, HTTPS, `HttpOnly` cookies | Medium: no MFA on Clerk Hobby |
| Forged JWT | Read and write as another user | Supabase checks RS256 signature against Clerk JWKS, `kid` required | Low |
| Fake login page (phishing) | Passphrase and session theft | Custom domain, clear origin, educate users; passphrase never sent | Medium, user-dependent |
| Replay of an old session token | Temporary access until expiry | Short-lived tokens, Clerk refresh, server-side session revoke | Low |

### 5.2 Tampering

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| User B edits A's rows via API | Data corruption | RLS `USING` and `WITH CHECK` on every write | Low |
| Server swaps ciphertext between rows | Wrong or corrupted value | AAD binds user, secret, version, environment | Low |
| Server rolls back to an old version | User reads a stale secret | AAD has version number but not a global counter. Optional signed manifest later | Medium, accepted |
| Malicious npm package | Theft of key material | Lockfile, `npm audit`, few dependencies, review crypto imports | Medium |
| Modified static bundle on the CDN | Key theft at unlock | CSP, no third-party scripts, Vercel account security (2FA) | Medium, platform trust |
| Malicious Postgres function | Bypass of RLS | No `security definer` without a user check; function review | Low |

### 5.3 Repudiation

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| User denies changing a secret | No proof | `create_secret` records `auth.jwt()->>'sub'` and a timestamp | Medium: client timestamps not trusted, use `now()` |
| Server operator denies access to data | No proof | Out of scope for Phase 1 | Accepted |

### 5.4 Information disclosure

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| Database dump leak | All ciphertext exposed | Client-side encryption; keys never stored | Low for values, medium for metadata |
| Plaintext in logs or error reports | Direct leak | No logging of values, no third-party error service, CSP | Low |
| Plaintext left in DOM after reveal | Shoulder surfing, extension read | Hide by default, clear on lock, no autofill | Medium |
| Clipboard left with a secret | Other apps read it | 30 s clear | Medium |
| Secret in URL, referrer or history | Leak to third parties | Never put values in the URL; `no-referrer` | Low |
| Browser extension reads page | Full plaintext while unlocked | Cannot be fixed in the app. Warn users; Phase 4 device trust does not help | High, accepted |
| Metadata reveals project structure | Business intelligence leak | Encrypt names (open decision), avoid counts in UI titles | Medium |
| Offline guessing of a weak passphrase | Vault key recovered | Argon2id 64 MiB, 12+ chars, strength hint, local backoff | Medium |
| Token or key in a screenshot or screen share | Leak | Masked by default | Accepted |

### 5.5 Denial of service

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| Supabase Free project paused | App unusable until resumed | Activity monitor, monthly keep-alive, resume guide | High, free-tier limit |
| Egress quota exceeded | API returns 402 | Small payloads, no polling, monitor usage | Medium |
| Attacker spams sign-ups | Clerk MRU limit | Clerk bot protection, no public write endpoints | Low |
| User forgets passphrase and recovery key | Permanent data loss | Recovery key with confirmation step, export | Accepted by design |
| Argon2id on a weak phone | Unlock takes seconds or fails | Benchmark, show progress, no silent fallback | Low |

### 5.6 Elevation of privilege

| Threat | Impact | Mitigation | Residual |
| --- | --- | --- | --- |
| B2B member reads another workspace later | Cross-tenant leak | Design `workspace_id` now, membership check in one helper, test from day one | Low if done now |
| `security definer` function without check | Full table access | Mandatory `search_path` and `sub` check, review checklist | Low |
| Service role key leak | Full database bypass | Not used in Phase 1; server-only if ever needed | Low |
| RLS disabled by a migration | Total exposure | Migration test asserts `relrowsecurity` and `relforcerowsecurity` | Low |

## 6. Risk register

| # | Risk | Likelihood | Impact | Score | Treatment |
| --- | --- | --- | --- | --- | --- |
| R1 | No MFA on Clerk Hobby | Medium | High | High | Accept with warning; revisit before public launch |
| R2 | Vercel Hobby forbids commercial use | High if monetised | High | High | Stay non-commercial or move hosting before launch |
| R3 | Supabase project paused after 7 idle days | High | Medium | High | Weekly activity job, resume runbook |
| R4 | No Supabase backups on Free | Medium | High | High | Self-hosted `db dump`, tested restore |
| R5 | Weak passphrase guessed offline | Medium | High | High | Argon2id, length rule, strength meter, backoff |
| R6 | Malicious dependency steals keys | Low | Critical | High | Few deps, lockfile, audit, review of crypto imports |
| R7 | XSS in the dashboard steals plaintext | Low | Critical | High | No HTML injection, CSP, React escaping |
| R8 | Browser extension reads the vault | Medium | High | High | Accept, warn; cannot be fixed in-app |
| R9 | Lost device with an unlocked vault | Medium | High | High | Idle lock, short unlock window, no key on disk |
| R10 | Recovery key lost with passphrase | Medium | High | High | One-time display, confirmation, export |
| R11 | Metadata leak through names | High | Low | Medium | Encrypt names (open decision) |
| R12 | Clipboard exposure | Medium | Medium | Medium | 30 s clear |
| R13 | Rollback to an old ciphertext | Low | Medium | Medium | Version in AAD; signed manifest later |
| R14 | Supply chain attack on Clerk script | Low | Critical | High | CSP allowlist, pinned version, SRI where possible |

## 7. Assumptions

1. TLS is valid and enforced end to end.
2. Clerk correctly verifies users and signs tokens.
3. Web Crypto and the Argon2id WASM build behave as specified.
4. Users can keep a recovery key safe. If not, data is lost by design.
5. The browser is not fully compromised. If it is, encryption cannot help.
6. The free tier stays available. It can change; see `FREE_TIER_AUDIT.md`.

## 8. Explicit non-goals

- Protection against a compromised endpoint or a keylogger.
- Protection against a malicious browser extension.
- Hiding metadata such as row counts and access times.
- Compliance claims (SOC 2, HIPAA, GDPR certification). The design supports
  data minimisation, but no audit exists.

## 9. Review gates

| Gate | Question | Blocks |
| --- | --- | --- |
| G1 | Is the key hierarchy and KDF approved? | Phase 2 start |
| G2 | Is the AAD and IV scheme approved? | Phase 2 start |
| G3 | Are RLS policies and the two-user test approved? | Phase 3 start |
| G4 | Is the recovery flow approved and tested? | Phase 3 release |
| G5 | Is the backup and restore runbook tested? | Phase 4 |

## 10. Open questions for the reviewer

1. Do we accept single-factor login on Clerk Hobby for the first release?
2. Is a separate vault passphrase approved over a Clerk-derived key?
3. Do we encrypt secret names from day one?
4. Is storing the wrapped vault key on the server approved?
5. Is the "no recovery without the recovery key" policy acceptable?
6. What is the retention policy for deleted vaults and audit events?
