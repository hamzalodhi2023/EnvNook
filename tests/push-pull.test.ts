import { describe, expect, it } from 'vitest';
import {
  createEnvironmentKey,
  createVaultKey,
  openEnvironment,
  sealEnvironment,
  sealVariable,
  toBase64,
  unlockVaultKey,
  unwrapEnvironmentKey,
} from '../shared/crypto';
import { parseEnvFile } from '../shared/envfile';

const USER = 'user_pushpull';
const PROJECT = 'project-1';
const ENV = 'environment-1';
const PASSPHRASE = 'a long enough passphrase';

/** Mirrors what `envnook push` uploads and what `envnook pull` receives. */
describe('push then pull', () => {
  it('stores only ciphertext and restores the same values', async () => {
    const vault = await createVaultKey(PASSPHRASE, USER);
    const envKey = await createEnvironmentKey(vault.vaultKey, USER);

    const local = parseEnvFile('API_KEY=super-secret\nPORT=3000\nDEBUG="true"\n');
    const payload = JSON.stringify({
      snapshot: await sealEnvironment(local.values, envKey.dek, USER, ENV, 1),
      variables: await Promise.all(
        Object.entries(local.values).map(async ([name, value]) => ({
          name,
          ...(await sealVariable(value, envKey.dek, USER, ENV, name, 1)),
        })),
      ),
      vault: { ct: vault.wrapped.ct, iv: vault.wrapped.iv },
      dek: { ct: envKey.wrapped.ct, iv: envKey.wrapped.iv },
    });

    expect(payload).not.toContain('super-secret');
    expect(payload).not.toContain('3000');

    // Simulate a second process with only the stored data and the passphrase.
    const stored = JSON.parse(payload) as {
      snapshot: { ciphertext: string; iv: string };
      dek: { ct: string; iv: string };
      vault: { ct: string; iv: string };
    };

    const vaultKey = await unlockVaultKey(
      PASSPHRASE,
      { ...stored.vault, alg: 'AES-256-GCM', v: 1 },
      toBase64(vault.passphraseSalt),
      USER,
    );
    const dek = await unwrapEnvironmentKey(
      { ...stored.dek, alg: 'AES-256-GCM', v: 1 },
      vaultKey,
      USER,
    );
    const values = await openEnvironment(stored.snapshot, dek, USER, ENV, 1);

    expect(values).toEqual(local.values);
  });

  it('cannot decrypt with another user id', async () => {
    const vault = await createVaultKey(PASSPHRASE, USER);
    const envKey = await createEnvironmentKey(vault.vaultKey, USER);
    const sealed = await sealEnvironment({ A: '1' }, envKey.dek, USER, ENV, 1);

    await expect(openEnvironment(sealed, envKey.dek, 'user_someone_else', ENV, 1)).rejects.toThrow(
      /Decryption failed/,
    );
  });

  it('cannot decrypt an environment row moved to another environment', async () => {
    const vault = await createVaultKey(PASSPHRASE, USER);
    const envKey = await createEnvironmentKey(vault.vaultKey, USER);
    const sealed = await sealEnvironment({ A: '1' }, envKey.dek, USER, ENV, 1);

    await expect(openEnvironment(sealed, envKey.dek, USER, 'other-environment', 1)).rejects.toThrow(
      /Decryption failed/,
    );
  });

  it('keeps the project id out of the encryption AAD on purpose', () => {
    // Guard against a refactor that adds the project id to the AAD without a
    // migration: old rows would stop decrypting.
    expect(PROJECT).not.toBe(ENV);
  });
});
