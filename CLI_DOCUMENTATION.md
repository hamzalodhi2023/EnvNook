# EnvNook — CLI Documentation

| Item | Value |
| --- | --- |
| Version | 0.1.0 (design) |
| Date | 2026-12-10 |
| Status | Planned for Phase 5. Not implemented. |
| Package | `@envnook/cli` |
| Runtime | Node.js 20 or newer, TypeScript |

## 1. Purpose

The CLI reads and writes vaults from a terminal. It is for developers who run
local services and do not want to copy values by hand. It uses the same
encryption design as the browser: the server stores ciphertext only.

## 2. Design rules

1. No plaintext secret in argv, shell history, logs or crash output.
2. The vault key stays in process memory and is cleared on exit.
3. A token is stored in the OS keychain where possible. Elsewhere, a `0600` file.
4. Every command that writes asks once, then acts. No silent overwrite.
5. Exit code 0 means success. Non-zero means failure, with a message on stderr.
6. Machine-readable output with `--json`. Human output by default.

## 3. Install and run

```bash
npm install -g @envnook/cli
envnook --version
envnook --help
```

No postinstall script. No native module. No telemetry. All code is MIT.

## 4. First run

```bash
envnook login
```

Flow:

1. The CLI prints a code and opens the browser to
   `https://app.envnook.dev/cli/authorize?code=XXXX-XXXX`.
2. The user signs in with Clerk and approves the device.
3. The CLI polls the approval endpoint with backoff for up to 5 minutes.
4. On approval, the CLI stores a token and a device label.
5. The CLI asks for the vault passphrase and unwraps the vault key.

The token is a short-lived Clerk token plus a refresh value. Store both in the
keychain under service `envnook`, account `default`. If no keychain is available,
warn and use `~/.config/envnook/credentials.json` with mode `0600`.

## 5. Commands

### 5.1 `envnook login`

Options: `--no-browser` (print the URL only), `--device-name <name>`.

### 5.2 `envnook logout`

Removes the local token. Does not revoke the server session unless `--revoke` is
given.

### 5.3 `envnook init`

Creates `.envnook` in the current directory.

```json
{
  "version": 1,
  "vaultId": "uuid",
  "environment": "development",
  "mapping": {
    "DATABASE_URL": "database-url",
    "STRIPE_SECRET_KEY": "stripe-secret"
  }
}
```

`mapping` links an environment variable name to a secret. This file holds no
values and is safe to commit.

### 5.4 `envnook pull`

```bash
envnook pull                    # write .env.local
envnook pull --out .env         # explicit target
envnook pull --print            # stdout only, for piping
```

Rules:

- Refuses to overwrite a file that is not listed in `.gitignore`, unless
  `--force`.
- Writes with mode `0600`.
- Prints a warning if the target is tracked by git.
- `--print` writes values to stdout. The CLI warns that they may enter scrollback
  or CI logs.

### 5.5 `envnook push`

```bash
envnook push --from .env.local
```

Reads key=value pairs, encrypts each value, and creates or updates the matching
secret. `--dry-run` lists what would change, with names only. Never sends a
plaintext value to the server.

### 5.6 `envnook list`

Lists secret names and environments. Values stay masked. `--reveal <name>`
prints one value after a confirmation prompt.

### 5.7 `envnook get <name>`

Prints one value to stdout. Intended for scripts:

```bash
export DB_URL="$(envnook get DATABASE_URL)"
```

Warns when stdout is a TTY and the value is about to be printed to a terminal.

### 5.8 `envnook run -- <command>`

```bash
envnook run -- npm run dev
```

Decrypts the mapped values, injects them into the child process environment, runs
the command, then clears the values from memory. Does not write a file. The child
process inherits the values, which is unavoidable and is stated in `--help`.

### 5.9 `envnook diff`

Compares a local `.env` file with the vault. Shows which keys are added, changed
or removed. Shows no values unless `--values` is given.

### 5.10 `envnook versions <name>`

Lists version numbers, dates and authors. `--show <n>` decrypts one old version.

### 5.11 `envnook rotate`

```bash
envnook rotate --passphrase          # change passphrase, re-wrap vault key
envnook rotate --recovery            # new recovery key
envnook rotate --vault-key           # new vault key, re-wrap data keys
```

`--vault-key` prints a progress line per batch and can resume after a stop. It
asks for confirmation because a failure mid-way leaves the vault unusable until
the run finishes.

### 5.12 `envnook backup`

```bash
envnook backup --out ./envnook-backup.json
```

Exports ciphertext plus wrapped keys. The file is encrypted but still sensitive
metadata. The CLI prints: "This backup is useless without your passphrase or
recovery key."

### 5.13 `envnook restore <file>`

Restores into an empty account. Refuses to merge into an account that already has
vaults, unless `--force`. Verifies the AAD of every row before it writes anything.

### 5.14 `envnook devices`

Lists devices and last seen time. `--revoke <id>` revokes one (Phase 4).

## 6. Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | General error |
| 2 | Bad usage or missing argument |
| 3 | Not authenticated, or token expired |
| 4 | Vault locked, or wrong passphrase |
| 5 | Network or server error |
| 6 | Permission denied (RLS or 403) |
| 7 | Conflict, for example a name already exists |
| 8 | Local file problem, for example not ignored by git |

## 7. Configuration

| Path | Content |
| --- | --- |
| `./.envnook` | Vault id, environment, name mapping. Safe to commit. |
| `~/.config/envnook/config.json` | Server URL, default vault, output style |
| `~/.config/envnook/credentials.json` | Fallback token store, mode `0600` |
| OS keychain | Primary token store |

Precedence: flags, then environment variables, then project file, then user
config.

Environment variables for automation:

| Name | Purpose |
| --- | --- |
| `ENVNOOK_TOKEN` | Non-interactive token. CI only. |
| `ENVNOOK_VAULT_ID` | Default vault |
| `ENVNOOK_ENVIRONMENT` | Default environment |
| `ENVNOOK_NO_KEYCHAIN` | Force the file store |

`ENVNOOK_TOKEN` and the vault passphrase must come from a CI secret store, never
from a file in the repository.

## 8. Security notes

1. The CLI never sends a passphrase or a plaintext value to any server.
2. The passphrase prompt disables echo and does not read from argv.
3. Crash output never includes a value. Error objects carry field names only.
4. `pull` and `run` warn when the target could be committed or logged.
5. The token is scoped to one user. There is no shared team token in Phase 1.
6. `--insecure-storage` is not offered. If the keychain is missing, the CLI
   explains the `0600` fallback and asks once.
7. `envnook` refuses to run as root with a warning, because the keychain may be
   unavailable and files may be world readable.

## 9. What is not planned

- A shell plugin that exports values into every shell session.
- Storing values in the shell history.
- Writing secrets into `docker-compose.yml`.
- A GUI. The browser app is the GUI.
- Auto-upload of `.env` files without a mapping review.

## 10. Test plan (Phase 5)

| Test | Pass condition |
| --- | --- |
| Login with browser | Token stored, no output leak |
| Pull into an ignored file | File mode `0600`, values correct |
| Pull into a tracked file | Refused without `--force` |
| Push with a changed value | New version in the database |
| Run a child process | Env present in child, absent after exit |
| Ctrl+C during rotate | Rerun resumes and completes |
| Restore into a non-empty account | Refused |
| Network loss | Exit code 5, no partial file |
