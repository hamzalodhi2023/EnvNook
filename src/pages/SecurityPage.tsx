import { useUser } from '@clerk/react';
import { useState } from 'react';
import { FiAlertTriangle, FiCheck, FiCopy, FiDownload, FiKey, FiLock, FiShield } from 'react-icons/fi';
import { useSupabase } from '../auth/SupabaseProvider';
import { getProfile, saveVaultSetup } from '../data/api';
import { useAsync } from '../hooks/useAsync';
import { messageFor } from '../lib/errors';
import { createRecoveryKey, createVaultKey, KDF_PARAMS, toBase64, type WrappedKey } from '../../shared/crypto';
import { Alert, Badge, Button, Card, ErrorState, Field, Input, PageHeader, SectionTitle, Skeleton } from '../components/ui';

interface RecoveryView {
  formatted: string;
  wrapped: WrappedKey;
  salt: string;
}

export function SecurityPage() {
  const supabase = useSupabase();
  const { user } = useUser();
  const userId = user?.id ?? '';
  const state = useAsync(() => getProfile(supabase, userId), [supabase, userId]);
  const vaultReady = Boolean(state.data?.wrapped_vault_key);

  return (
    <div>
      <PageHeader title="Security" description="Your vault key, passphrase and recovery key." />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">Vault</h2>
                <p className="mt-0.5 text-xs text-ink-muted">One vault key protects every environment.</p>
              </div>
              {state.loading ? (
                <Skeleton className="h-5 w-16" />
              ) : vaultReady ? (
                <Badge tone="success">Ready</Badge>
              ) : (
                <Badge tone="warning">Not set up</Badge>
              )}
            </div>

            {state.error ? <ErrorState message={state.error} onRetry={state.reload} /> : null}

            {state.loading ? <Skeleton className="h-20" /> : null}

            {!state.loading && !state.error ? (
              vaultReady ? <VaultStatus /> : <VaultSetupForm userId={userId} onSaved={() => state.reload()} />
            ) : null}
          </Card>

          <Card className="p-5">
            <SectionTitle>What the server sees</SectionTitle>
            <ul className="space-y-2 text-sm text-ink-muted">
              <li className="flex gap-2">
                <FiCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                Ciphertext, initialisation vectors and algorithm versions.
              </li>
              <li className="flex gap-2">
                <FiCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                Project and variable names, timestamps and counts.
              </li>
              <li className="flex gap-2">
                <FiCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                Never your passphrase, vault key or plaintext values.
              </li>
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FiShield className="h-4 w-4 text-ink-faint" />
              <h2 className="text-sm font-semibold text-ink">Account password</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Your account password signs you in. The vault passphrase encrypts your data. They are separate on
              purpose, so a stolen session still cannot read your values.
            </p>
          </Card>

          <Card className="border-warning/30 p-5">
            <div className="flex items-center gap-2">
              <FiAlertTriangle className="h-4 w-4 text-warning" />
              <h2 className="text-sm font-semibold text-ink">If you lose both keys</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              There is no reset. Your data stays encrypted and unreadable. Keep the recovery key offline.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function VaultStatus() {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink-muted">
      <p>
        Your vault key is wrapped with Argon2id and AES-256-GCM. It unlocks with your passphrase or your recovery
        key. The CLI asks for the passphrase each time it needs to encrypt or decrypt.
      </p>
      <Alert tone="neutral">
        Changing the passphrase and rotating the recovery key are not available in this build. They are planned for
        the rotation phase in DEVELOPMENT_ROADMAP.md.
      </Alert>
    </div>
  );
}

function VaultSetupForm({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const supabase = useSupabase();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryView | null>(null);
  const [confirmedSaved, setConfirmedSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const tooShort = passphrase.length > 0 && passphrase.length < 12;
  const mismatch = confirm.length > 0 && passphrase !== confirm;
  const canSubmit = passphrase.length >= 12 && passphrase === confirm && !working;

  const createVault = async () => {
    setWorking(true);
    setError(null);
    try {
      const created = await createVaultKey(passphrase, userId);
      const recoveryKey = await createRecoveryKey(created.vaultKey, userId);

      await saveVaultSetup(supabase, userId, {
        kdf_salt: toBase64(created.passphraseSalt),
        kdf_params: KDF_PARAMS,
        wrapped_vault_key: created.wrapped.ct,
        wrap_iv: created.wrapped.iv,
        recovery_wrapped_vault_key: recoveryKey.wrapped.ct,
        recovery_iv: recoveryKey.wrapped.iv,
        recovery_salt: toBase64(recoveryKey.salt),
        enc_version: 1,
      });

      created.vaultKey.fill(0);
      setPassphrase('');
      setConfirm('');
      setRecovery({
        formatted: recoveryKey.formatted,
        wrapped: recoveryKey.wrapped,
        salt: toBase64(recoveryKey.salt),
      });
      onSaved();
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setWorking(false);
    }
  };

  if (recovery) {
    return (
      <div className="space-y-4">
        <Alert tone="warning">Save this recovery key now. It is shown once and cannot be recovered later.</Alert>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink">Recovery key</p>
          <div className="rounded-lg border border-line bg-surface-muted p-3 font-mono text-sm leading-relaxed break-all text-ink">
            {recovery.formatted}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(recovery.formatted);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? <FiCheck className="h-4 w-4" /> : <FiCopy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <a
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(
                `EnvNook recovery key\nUser: ${userId}\n\n${recovery.formatted}\n\nKeep this offline. Anyone with this key can read your vault.\n`,
              )}`}
              download="envnook-recovery-key.txt"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-ink hover:bg-surface-muted"
            >
              <FiDownload className="h-4 w-4" /> Download
            </a>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={confirmedSaved}
            onChange={(event) => setConfirmedSaved(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-line-strong accent-brand"
          />
          I stored the recovery key somewhere safe and offline.
        </label>

        <Button
          disabled={!confirmedSaved}
          onClick={() => {
            setRecovery(null);
            setConfirmedSaved(false);
          }}
        >
          Finish setup
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-ink-muted">
        Choose a vault passphrase. It encrypts your vault key in this browser and is never sent to the server. Use at
        least 12 characters. A long passphrase is better than a short password.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vault passphrase" htmlFor="passphrase" error={tooShort ? 'Use at least 12 characters.' : null}>
          <Input
            id="passphrase"
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
          />
        </Field>
        <Field
          label="Confirm passphrase"
          htmlFor="passphrase-confirm"
          error={mismatch ? 'The passphrases do not match.' : null}
        >
          <Input
            id="passphrase-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>
      </div>

      <div className="rounded-lg border border-line bg-surface-muted p-3">
        <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
          <FiKey className="h-3.5 w-3.5" /> Argon2id · 64 MiB · 3 passes
        </p>
        <p className="mt-1 text-xs text-ink-muted">A slow key derivation makes guessing the passphrase expensive.</p>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Button disabled={!canSubmit} onClick={createVault} loading={working}>
        {working ? (
          'Deriving key…'
        ) : (
          <>
            <FiLock className="h-4 w-4" /> Create vault
          </>
        )}
      </Button>
    </div>
  );
}
