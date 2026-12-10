# EnvNook — API Documentation

| Item | Value |
| --- | --- |
| Version | 0.1.0 (design) |
| Date | 2026-12-10 |
| Status | Planned interface. Not implemented. |
| Base URL | `https://<project-ref>.supabase.co/rest/v1` |

## 1. Overview

EnvNook has no custom API server. The client uses Supabase PostgREST directly,
with Clerk session tokens. Access control lives in Postgres row level security
(RLS). The CLI is the second client and uses the same endpoints.

Design rules:

1. The API never receives a passphrase, a vault key or a plaintext secret.
2. All secret payloads are ciphertext plus an IV and an algorithm version.
3. Only the `anon` API key and a user token are used. No service role key.
4. Errors do not reveal whether another user's row exists.

## 2. Authentication

Every request needs two headers:

```
apikey: <supabase anon key>
Authorization: Bearer <clerk session token>
```

The token is an asymmetric JWT signed by Clerk. Supabase verifies it with
Clerk's JWKS. Required claims:

| Claim | Meaning |
| --- | --- |
| `sub` | Clerk user id, `user_...` |
| `role` | Must be `authenticated` |
| `exp`, `iat` | Standard lifetime |
| `org_id`, `org_role` | Present when an organisation is active (future B2B) |

The Postgres role becomes `authenticated`. A missing or invalid token falls back
to `anon`, which has no grants, so every request returns `401` or an empty set.

Client token refresh:

```ts
const { getToken } = useAuth();
const supabase = createClient(url, anonKey, {
  global: { fetch },
  accessToken: async () => (await getToken()) ?? null,
});
```

If the token expires mid-session, the supabase-js `accessToken` callback is
called again for the next request. Do not cache a token in a module variable.

## 3. Response format

PostgREST returns JSON arrays, or a single object when `Accept:
application/vnd.pgrst.object+json` is used. The client keeps arrays and reads
`data[0]` to avoid an error on empty results.

Write requests return `201` with `Prefer: return=representation`, or `204` with
no body if `return=minimal`.

## 4. Endpoints

### 4.1 Profiles

`GET /profiles?user_id=eq.{clerk_user_id}&select=kdf_salt,kdf_params,enc_version,recovery_enabled`

Public KDF inputs for the current user. RLS limits this to the caller's row.

`PATCH /profiles?user_id=eq.{clerk_user_id}`

Body:

```json
{
  "kdf_salt": "\\x001122...",
  "kdf_params": { "alg": "argon2id", "m": 65536, "t": 3, "p": 1, "v": 1 },
  "recovery_enabled": true,
  "enc_version": 1
}
```

Used once at key setup. `user_id` cannot be changed to another user; `WITH CHECK`
rejects it.

### 4.2 Bootstrap

`POST /rpc/bootstrap_account`

No body. Creates the personal workspace and owner membership if missing. Returns
the workspace UUID. Idempotent.

```json
"3f1c1a9e-5b0e-4b7a-9a0e-2f6a1c9d4e21"
```

Call once after sign-in, before the first vault query. A second call returns the
same id.

### 4.3 Workspaces and membership

`GET /workspaces?select=id,type,name,created_at&order=created_at.asc`

Returns workspaces the caller belongs to. RLS filters by membership, not by an
`owner_id` check in the client.

`GET /workspace_members?select=workspace_id,user_id,role`

Used for a member list later. Phase 1 returns one row per workspace.

### 4.4 Vaults

`GET /vaults?select=id,workspace_id,name,created_at,updated_at&deleted_at=is.null&order=created_at.desc`

`POST /vaults`

```json
{ "workspace_id": "uuid", "name": "Acme API", "created_by": "user_..." }
```

`created_by` must equal the caller's `sub`. `name` is 1 to 80 characters.

`PATCH /vaults?id=eq.{vault_id}`

```json
{ "name": "Acme API (old)" }
```

`DELETE /vaults?id=eq.{vault_id}` — not allowed in Phase 1. Soft delete through
`PATCH` with `deleted_at`.

Vault names are plaintext in Phase 1. Secret names may be encrypted (open
decision). Do not assume name search works.

### 4.5 Wrapped vault keys

`GET /vault_keys?vault_id=eq.{vault_id}&select=wrap_method,wrapped_key,iv,kdf_salt,kdf_params,enc_version`

Returns up to two rows: `passphrase` and `recovery`. Each user has their own
wraps. The server cannot tell whether a wrap is valid; only the client can, when
the GCM tag fails.

`POST /vault_keys`

```json
{
  "vault_id": "uuid",
  "user_id": "user_...",
  "wrap_method": "passphrase",
  "wrapped_key": "base64",
  "iv": "base64",
  "kdf_salt": "\\x...",
  "kdf_params": { "alg": "argon2id", "m": 65536, "t": 3, "p": 1, "v": 1 }
}
```

`PATCH /vault_keys?id=eq.{id}` replaces one wrap during rotation. The client sends
a new IV and ciphertext. One row per `(vault_id, user_id, wrap_method)`.

### 4.6 Secrets

`GET /secrets?select=id,vault_id,environment,name_ciphertext,name_iv,name_blind_index,current_version,updated_at&deleted_at=is.null&order=updated_at.desc&limit=50`

The client decrypts names locally if names are encrypted. Values are not in this
response.

`GET /secrets?id=eq.{secret_id}&select=*,secret_versions(version_number,ciphertext,iv,alg,enc_version,created_at,created_by)`

Expanded read for one secret. Keep `limit` low; deep embeds are expensive on a
500 MB Free database.

`POST /rpc/create_secret`

```json
{
  "p_vault_id": "uuid",
  "p_name_ciphertext": "base64",
  "p_name_iv": "base64",
  "p_name_blind_index": "hex",
  "p_environment": "production",
  "p_ciphertext": "base64",
  "p_iv": "base64",
  "p_enc_version": 1
}
```

Returns the new secret UUID. The function checks workspace membership and writes
the version row in the same transaction.

`POST /rpc/update_secret`

```json
{
  "p_secret_id": "uuid",
  "p_ciphertext": "base64",
  "p_iv": "base64",
  "p_note_ciphertext": null,
  "p_enc_version": 1
}
```

Returns the new version number. Fails with `P0002` if the secret is not visible
to the caller.

`POST /rpc/soft_delete_secret` with `{ "p_secret_id": "uuid" }`. Sets
`deleted_at`. No version rows are removed.

### 4.7 Versions

`GET /secret_versions?secret_id=eq.{secret_id}&select=version_number,ciphertext,iv,alg,enc_version,key_version,created_at,created_by&order=version_number.desc`

Read-only. There is no insert policy for `authenticated`; versions come only from
the functions above. There is no update or delete policy at all.

### 4.8 Devices

`GET /devices?select=id,label,last_seen_at,created_at&revoked_at=is.null`

`POST /devices` with `{ "user_id": "user_...", "label": "MacBook" }`.

`PATCH /devices?id=eq.{id}` to set `revoked_at`.

Phase 1: display only. Phase 4: public key registration.

### 4.9 Audit events

`GET /audit_events?select=action,target_type,target_id,created_at,actor_id&order=created_at.desc&limit=50`

Read-only, members only. Insert happens inside functions. `metadata` must never
contain a value or a secret name.

## 5. Error codes

| HTTP | Postgres / PostgREST | Meaning | Client action |
| --- | --- | --- | --- |
| 400 | `22P02`, `23514` | Bad input, constraint failed | Show field error |
| 401 | `PGRST301` | Missing or bad token | Refresh once, then sign out |
| 403 | `42501` | RLS denied or grant missing | Show "not allowed" |
| 404 | `PGRST116` | No row, or hidden by RLS | Show "not found" |
| 409 | `23505` | Unique violation (vault or secret name) | Show "already exists" |
| 409 | `40001` | Serialisation conflict on version write | Retry once |
| 422 | `P0001` | Function raised a validation error | Show message |
| 500 | `XX000` | Server error | Show generic error, log the request id |
| 402 | — | Project restricted (quota) | Show quota banner |
| 503 | — | Project paused or unavailable | Show pause runbook link |

Never map a 403 or 404 to "this belongs to another user". That leaks existence.

## 6. Pagination, limits, rate limits

- Use `limit` and `offset` with a stable `order`. Default page: 50, max 100.
- Prefer keyset pagination on `(updated_at, id)` for long lists.
- No full-text search in Phase 1. If names are encrypted, there is nothing to
  search on the server.
- Supabase advertises unlimited API requests on Free, but egress is 5 GB per
  month. A request that returns 1 MB costs 1 MB. Keep responses small, do not
  poll, and use `select=` to fetch only needed columns.
- There is no per-key rate limit in this design. The practical limits are the
  free-tier quotas, Argon2id cost on the client, and the database size.
- Realtime is not used in Phase 1. If added, the Free plan allows 200 concurrent
  connections and 2M messages per month.

## 7. Versioning

- The URL has no API version. The schema is versioned by migrations.
- Ciphertext rows carry `enc_version`. A client must reject an `enc_version` it
  does not know rather than guess.
- Breaking response changes require a migration and a changelog entry.
- The CLI must send a client header later, for example `X-EnvNook-Client: cli/0.1.0`,
  so old clients can be detected. Not in Phase 1.

## 8. Security notes for API consumers

1. Never send a plaintext secret value in a request body.
2. Never put a value in a query string. Query strings land in logs and proxies.
3. Do not log full response bodies. A ciphertext is safe; a wrapped key is still
   sensitive to offline analysis.
4. Treat every 401 as a reason to re-check the Clerk session, not to retry in a
   loop.
5. The `anon` key is public. Do not treat it as a secret, and do not remove RLS
   because "the key is public anyway".
6. Do not use `Prefer: resolution=merge-duplicates` on secret tables. It can
   overwrite the version pointer.

## 9. Not in this API

- No decryption endpoint. There cannot be one.
- No user creation endpoint. Clerk owns users.
- No organisation management endpoints in Phase 1.
- No webhooks.
- No file upload for secrets. Values are small text.
