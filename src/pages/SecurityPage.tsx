import { useUser } from '@clerk/clerk-react';
import { useState } from 'react';
import { FiAlertTriangle, FiCheck, FiCopy, FiDownload, FiKey, FiLock, FiRefreshCw } from 'react-icons/fi';
import { useSupabase } from '../auth/SupabaseProvider';
import { getProfile, saveVaultSetup } from '../data/api';
import { useAsync } from '../hooks/useAsync';
import { messageFor } from '../lib/errors';
import {
  createRecoveryKey,
  createVaultKey,
  KDF_PARAMS,
  toBase64,
  type WrappedKey,
} from '../../shared/crypto';
import { Badge, Button, Card, ErrorState, Input, Label, PageHeader, Skeleton } from '../components/ui';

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

      {state.error ? <ErrorState message={state.error} onRetry={state.reload} /> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Vault</h2>
            {state.loading ? <Skeleton className="h-5 w-16" /> : vaultReady ? <Badge tone="green">Ready</Badge> : <Badge tone="amber">Not set up</Badge>}
          </div>

          {state.loading ? (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-16" />
            </div>
          ) : vaultReady ? (
            <VaultStatus />
          ) : (
            <VaultSetupForm
              userId={userId}
              onSaved={() => state.reload()}
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FiLock className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold">What the server sees</h2>
            </div>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>Ciphertext, IVs and algorithm versions.</li>
              <li>Project and variable names, timestamps, counts.</li>
              <li>Never your passphrase, vault key or plaintext values.</li>
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FiAlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-500" />
              <h2 className="text-sm font-semibold">If you lose both keys</h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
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
    <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-400">
      <p>
        Your vault key is wrapped with Argon2id and AES-256-GCM. It unlocks with your passphrase or your recovery
        key. The CLI asks for the passphrase each time it needs to decrypt or encrypt.
      </p>
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs dark:bg-slate-800">
        Changing the passphrase and rotating the recovery key are not available in this build. They are planned for
        the rotation phase in DEVELOPMENT_ROADMAP.md.
      </p>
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
      <div className="mt-4 space-y-4">
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Save this recovery key now. It is shown once and cannot be recovered later.
        </div>

        <div>
          <Label>Recovery key</Label>
          <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-sm break-all dark:border-slate-700 dark:bg-slate-950">
            {recovery.formatted}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="secondary"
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
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FiDownload className="h-4 w-4" /> Download
            </a>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={confirmedSaved}
            onChange={(event) => setConfirmedSaved(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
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
    <div className="mt-4 space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Choose a vault passphrase. It encrypts your vault key in this browser. It is never sent to the server.
        Use at least 12 characters. A passphrase is better than a short password.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="passphrase">Vault passphrase</Label>
          <Input
            id="passphrase"
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
          />
          {tooShort ? <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">Use at least 12 characters.</p> : null}
        </div>
        <div>
          <Label htmlFor="passphrase-confirm">Confirm passphrase</Label>
          <Input
            id="passphrase-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
          {mismatch ? <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">The passphrases do not match.</p> : null}
        </div>
      </div>

      <div className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400">
        <p className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
          <FiKey className="h-3.5 w-3.5" /> Argon2id, 64 MiB, 3 passes
        </p>
        <p className="mt-1">A slow key derivation makes guessing the passphrase expensive.</p>
      </div>

      {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}

      <Button disabled={!canSubmit} onClick={createVault}>
        {working ? (
          <>
            <FiRefreshCw className="h-4 w-4 animate-spin" /> Deriving key…
          </>
        ) : (
          <>
            <FiLock className="h-4 w-4" /> Create vault
          </>
        )}
      </Button>
    </div>
  );
}
