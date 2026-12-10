# EnvNook — Security Design

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Date | 2026-12-10 |
| Status | Design for review. Not implemented. |

This document defines the security design. `THREAT_MODEL.md` lists what can go
wrong. Read both before any encryption code is written.

## 1. Security principles

1. The server is not trusted with plaintext or keys.
2. Use only standard, reviewed cryptographic primitives. Write no cipher.
3. Deny by default. RLS on every table, policies per operation.
4. Keep the key surface small: one crypto module, no imports elsewhere.
5. Never log, analyse or report a secret, a passphrase or a key.
6. A user must be able to destroy access on purpose. Recovery is explicit.

## 2. Cryptography

### 2.1 Primitives

| Purpose | Primitive | Source |
| --- | --- | --- |
| Confidentiality and integrity | AES-256-GCM | Web Crypto `subtle` |
| Passphrase to key | Argon2id, 64 MiB, t=3, p=1, 32-byte output | `hash-wasm` (WASM) |
| Recovery key to key | HKDF-SHA-256 | Web Crypto `subtle` |
| Random values | `crypto.getRandomValues` | Web Crypto |
| Constant-time compare | byte compare with no early exit | own helper, no crypto |
| Blind index (if names are encrypted) | HMAC-SHA-256 | Web Crypto `subtle` |

Rules:

- GCM IV is 96 random bits per encryption. Never reuse an IV with a key. Never
  use a counter that can repeat after a restore.
- Every ciphertext stores its `alg` and `iv`. Algorithm changes need a new
  `enc_version`, not a silent swap.
- Never use ECB, CBC without a MAC, or a static IV.
- Do not derive a key from a password with SHA-256 alone.

Argon2id parameters follow OWASP guidance (minimum 19 MiB, t=2, p=1). We choose
64 MiB, t=3, p=1 for a stronger margin, and store the parameters with the salt so
they can be raised later. Parameters must be benchmarked on a low-end phone
before release. Target: 300 ms to 1 s.

If `hash-wasm` fails to load (WASM blocked), the app must refuse to unlock and
explain why. A silent fallback to PBKDF2 with different parameters would create
a different key and break decryption.

### 2.2 Key hierarchy

```
passphrase ──Argon2id(salt, params)──> KEK_p ──wrap──┐
                                                     ├──> VK (32 random bytes)
recovery key ──HKDF(salt, "envnook:recovery:v1")──> KEK_r ──wrap──┘
                                                          |
                                            wrap per secret (or per vault)
                                                          v
                                                    DK (per secret)
                                                          |
                                          AES-256-GCM per version
                                                          v
                                                   ciphertext
```

- **VK (vault key)**: random 256-bit key. Created once per user vault. Never
  leaves the device unwrapped.
- **KEK_p**: derived from the passphrase and a 32-byte random salt.
- **KEK_r**: derived from the recovery key and its own salt with HKDF, because
  the recovery key already has 256 bits of entropy. HKDF is correct here;
  Argon2id is for low-entropy inputs.
- **DK (data key)**: random 256-bit key per secret. Wrapped by VK. This lets us
  rotate VK by re-wrapping a few hundred small keys, not all ciphertext.

All wrapped keys use AES-256-GCM with a fresh IV and AAD
`envnook:wrap:v1:<user_id>:<purpose>`.

### 2.3 AAD binding

Every secret version is encrypted with AAD:

```
envnook:secret:v1|<user_id>|<secret_id>|<version_number>|<environment>
```

This stops a malicious server from moving a ciphertext to another row, user or
version, or from replaying an old version as the current one.

### 2.4 Key material handling

- Import keys as non-extractable `CryptoKey` objects where the API allows it.
- Zero byte arrays after use. JavaScript cannot promise this, so keep the
  lifetime short instead.
- Keep VK in a module-level variable, not React state, so it does not appear in
  devtools component trees.
- Lock on: 15 min idle, tab hidden for 30 min, sign-out, route to settings,
  and `visibilitychange` after the timeout.
- No key in a URL, a title, a log, a cookie, `localStorage` or `sessionStorage`.

## 3. Key derivation and unlock

Unlock steps:

1. Fetch `kdf_salt`, `kdf_params` and the wrapped VK for this user.
2. Derive KEK_p with Argon2id.
3. Decrypt the wrapped VK with the AAD above. A tag failure means a wrong
   passphrase or tampering. Show one generic error.
4. Add a local delay: after 5 failures, 30 s; after 10, 5 min. This is UI-level
   only and does not replace server rate limits.
5. Do not send the passphrase, the KEK or a hash of either to the server. No
   "passphrase check" endpoint.

The server rate limit on `profiles` reads is the only online control. Offline
guessing is limited by Argon2id cost. This is why the passphrase needs at least
12 characters and a strength hint, not a composition rule.

## 4. Recovery key

- 32 random bytes, shown as Crockford base32 in 8 groups, plus a 2-byte checksum.
- Shown once. Not stored in plaintext anywhere. Only its wrapped copy of VK is
  stored.
- The user must retype or confirm it before setup ends.
- A new recovery key invalidates the old one. Both wraps can exist briefly during
  rotation, then the old row is deleted.
- The recovery key is a full key to the vault. The UI must say so.

Loss of passphrase **and** recovery key means permanent loss. This is a product
decision, not a bug. It must be shown before the first secret is saved.

## 5. Key rotation

| Trigger | Action | Cost |
| --- | --- | --- |
| Passphrase change | Derive new KEK_p, re-wrap VK, replace the wrap row | One small write |
| Recovery key change | New recovery key, new KEK_r, re-wrap VK, delete old wrap | One small write |
| Suspected VK exposure | New VK. Re-wrap every DK. Re-encrypt nothing. | One row per secret |
| Suspected DK exposure | New DK for that secret. Re-encrypt all its versions. | One secret |
| Algorithm or parameter upgrade | New `enc_version`. Re-encrypt affected rows in batches. | Linear |

Rotation runs in the browser, one batch at a time, with a progress indicator. If
it stops, rows keep a `key_version` so a retry can find the rest. Never rotate
without a fresh backup of the ciphertext.

Rotation does not protect data already copied by an attacker. State this in the
UI.

## 6. Encrypted version history

- A version row is append-only. No update or delete policy for `authenticated`.
- The current value is a pointer (`secrets.current_version`), not a duplicate of
  the ciphertext.
- History shows version number, author, time and an optional encrypted note.
- Diff view is out of scope for Phase 1. It would need both plaintexts in memory.
- Hard delete of a vault removes all versions. A "purge history" action is
  out of scope until retention rules are decided.

## 7. Backup and restore

The server has no keys, so a database backup is a ciphertext backup.

1. **Ciphertext export**: JSON with vaults, secrets, versions and wrapped keys.
   Safe to store on disk or in cloud storage, because it is encrypted. It is
   useless without the passphrase or recovery key.
2. **Recovery kit**: a printed or offline copy of the recovery key plus the
   user id. This is the only plaintext secret in the design, and the user owns it.
3. **Restore**: import ciphertext, then unlock with the passphrase or recovery
   key. A restore must pass the same AAD checks, so a partial or edited export
   fails loudly.
4. Supabase Free has no automatic backups. The project must run its own export
   (see `FREE_TIER_AUDIT.md`). Test one restore per phase.

## 8. Device synchronization

Phase 1 to Phase 3: no device keys. A second device unlocks with the passphrase
or the recovery key and reads the same wrapped VK. Ciphertext syncs through
Supabase.

Phase 4 (optional): device key pairs. Each trusted device gets an ECDH P-256 key
pair. VK is wrapped once per device with ECDH + HKDF + AES-GCM. This allows
"approve this device" without typing the passphrase, and allows revoking one
device. Revocation re-wraps VK for the remaining devices and issues a new VK if
the revoked device could have read it.

A `devices` table holds the public key, label and last seen time. It never holds
a private key.

## 9. Supabase row level security

Rules:

1. RLS is enabled **and forced** on every table in `public`.
2. Every policy is per command: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
3. `INSERT` and `UPDATE` always use `WITH CHECK`, not only `USING`.
4. Policies compare a `text` owner column to `(select auth.jwt() ->> 'sub')`.
   Clerk ids are not UUIDs, so `auth.uid()` is never used.
5. Membership checks go through one `stable` helper function to keep plans fast.
6. `anon` gets no table grants. `authenticated` gets only the needed verbs.
7. The service role key is not used in Phase 1. If a future job needs it, it
   runs on a server with its own secret store, never in the browser.
8. `security definer` functions set `search_path = ''` and check the caller.

`FORCE ROW LEVEL SECURITY` applies to the table owner. It does not apply to
`service_role` or `postgres`. This is expected; document it so nobody assumes
otherwise.

## 10. Clerk integration and JWT checks

- Use Clerk as a Supabase third-party auth provider. Supabase reads Clerk's
  JWKS at `<clerk-domain>/.well-known/jwks.json`. No shared secret.
- Clerk must add `"role": "authenticated"` to the session token. The Clerk
  "Connect with Supabase" page does this. If set up by hand, add it under
  Sessions → Customize session token.
- The token must be asymmetric (RS256) and carry `kid`. Symmetric tokens are
  rejected by Supabase.
- The `sub` claim is the Clerk user id, for example `user_2abc...`. Store it as
  `text`.
- The client passes the token per request with the `accessToken` callback in
  `createClient`. Never set a global `Authorization` header once and forget to
  refresh it.
- Check on the client only for user experience. Supabase checks the signature on
  every request. A hidden button is not a security control.

B2B later: Clerk session tokens also carry `org_id`, `org_role` and `org_slug`
when an organisation is active. RLS can then check membership by `org_id`. Phase
1 stores a nullable `org_id` and a workspace membership table, so no migration
of secret rows is needed later.

## 11. Application security

- CSP: `default-src 'self'`; `connect-src` to the Clerk and Supabase origins;
  `script-src 'self'` plus the Clerk script origin; `frame-src` for Clerk;
  `object-src 'none'`; `base-uri 'none'`.
- `Referrer-Policy: no-referrer`. `X-Content-Type-Options: nosniff`.
- No `dangerouslySetInnerHTML` with user data.
- Validate every input with `zod` on the client. The database also has checks.
  Client validation is for messages, not security.
- No third-party analytics in Phase 1. No error reporting service that could
  capture a request body.
- Dependency policy: pin exact versions in `package-lock.json`, run
  `npm audit` before each phase gate, and check licences. No package that needs
  a paid key.
- Clipboard: `navigator.clipboard.writeText`, then clear after 30 s if the value
  is unchanged.
- Do not put a secret in a React key, an `aria-label`, a `title`, or a URL.

## 12. Decisions that are still open

These need written approval before Phase 2 starts.

1. **Separate vault passphrase.** Recommended: yes, with a minimum of 12
   characters and a clear "we cannot reset it" warning. Alternative: derive the
   vault key from the Clerk session, which is simpler but gives the server a path
   to the key and loses cross-device portability.
2. **KDF choice.** Argon2id via `hash-wasm` (stronger, WASM dependency) versus
   PBKDF2-HMAC-SHA256 with 600,000 iterations (native, slower to guess, weaker
   against GPUs). Recommended: Argon2id with benchmarked parameters.
3. **Encrypt secret names.** Names leak project structure. Encrypting them needs
   a blind index for uniqueness and breaks plain sorting. Recommended: encrypt
   names from the first release, accept sorting by `created_at`.
4. **Multi-factor authentication.** Clerk Hobby has no MFA, passkeys or SMS.
   Options: accept a single factor, or pay for Pro ($25/month), which breaks the
   free-only rule. Recommended: accept for Phase 1, document the risk, and
   revisit before real users.
5. **Server-side wrapped VK storage.** Storing the wrapped VK makes multi-device
   and recovery easy, but it gives an attacker with the passphrase and database
   read access everything. Recommended: store it. The alternative, device-local
   only, makes recovery much harder.
6. **Metadata leakage.** The server sees timestamps, counts, environments and
   IP addresses. Decide whether to pad rows or hide counts. Recommended: accept
   for now, write it in the privacy page.
7. **Backup destination.** GitHub private repo, user machine, or Supabase
   Storage. Each has a free-tier and a key-handling tradeoff.
8. **Session length.** Clerk Hobby fixes sessions at 7 days. Confirm this is
   acceptable, or shorten with client-side idle logout.
9. **Audit events.** Decide what to log without recording secret names. An audit
   log is useful for B2B later but leaks activity now.

## 13. CLI authentication (implemented)

The CLI uses Clerk OAuth 2.0 Authorization Code with PKCE and a loopback
callback on a fixed port (`http://127.0.0.1:53682/callback`), the pattern Clerk
documents for CLI clients. The port comes from `ENVNOOK_OAUTH_PORT` when set. The
redirect URI is the same string in the authorization request and the token
exchange. An occupied port is an error; the CLI does not move to a random port.

- The CLI is a public OAuth client. It holds a client id, never a client secret.
- `state` is checked before the code is exchanged. The code expires after about
  10 minutes and is single use.
- The CLI asks for the scopes `openid profile email`. It does not ask for
  `offline_access`, because Clerk can reject that scope for a CLI client.
- A refresh token is optional. When the provider sends one, the CLI refreshes
  the access token in the background. When it sends none, the CLI deletes the
  expired credentials and asks for a new sign-in.
- Tokens are stored in the OS keychain (macOS Keychain, Secret Service). If the
  keychain is unavailable, the CLI writes `~/.config/envnook/credentials.json`
  with mode `0600` and says so.
- Tokens are never printed and never passed as command line arguments.
- `envnook logout` calls Clerk's revocation endpoint, then deletes the local
  token set. It reports when revocation could not be confirmed.
- The vault passphrase is asked for on each push and pull, and is never stored.

### 13.1 Why the CLI calls an Edge Function

Supabase third-party auth verifies Clerk **session** tokens, which include
`role: authenticated`. A CLI cannot hold a browser session, and Clerk OAuth
access tokens do not carry that role claim. The CLI therefore calls
`supabase/functions/cli-api`, which:

1. verifies the OAuth token against Clerk's JWKS (issuer and audience checked),
2. reads the `sub` claim,
3. uses the service role with an explicit `user_id` filter on every query,
4. calls `save_environment_snapshot()` for writes, which re-checks ownership.

Risk: the service role bypasses RLS. The edge function is the only place that
can do this, it never returns another user's rows, and ownership is enforced
twice. This path needs a dedicated test pass against a real project before it is
considered verified.

## 14. Security review checklist

Use this at every phase gate.

- [ ] RLS enabled and forced on all new tables.
- [ ] Policy test with two users for every table.
- [ ] No plaintext or key in `console.*`, network tab or error text.
- [ ] AAD includes user, secret and version.
- [ ] No IV reuse: random IV per encryption, checked in a test.
- [ ] Lock clears key and plaintext.
- [ ] Restore from export tested on a clean browser profile.
- [ ] `npm audit` clean or triaged.
- [ ] CSP headers present in the deployed build.
- [ ] Open decisions in section 12 still listed and current.
- [ ] CLI path tested with a token for user A against user B's environment id.
