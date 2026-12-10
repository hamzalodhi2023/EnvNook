import { describe, expect, it } from 'vitest';
import {
  createEnvironmentKey,
  createRecoveryKey,
  createVaultKey,
  decodeRecoveryKey,
  encodeRecoveryKey,
  open,
  openEnvironment,
  randomBytes,
  seal,
  sealEnvironment,
  toBase64,
  unlockVaultKey,
  unlockVaultKeyWithRecovery,
  unwrapEnvironmentKey,
} from '../shared/crypto';

const USER = 'user_test_123';
const ENV = '8f1c1a9e-0000-4000-8000-000000000001';

describe('AES-256-GCM', () => {
  it('round trips a value', async () => {
    const key = randomBytes(32);
    const sealed = await seal(key, 'DATABASE_URL=postgres://x', 'ctx');
    expect(sealed.ct).not.toContain('DATABASE_URL');
    expect(await open(key, sealed, 'ctx')).toBe('DATABASE_URL=postgres://x');
  });

  it('rejects a different AAD', async () => {
    const key = randomBytes(32);
    const sealed = await seal(key, 'secret', 'envnook:env:v1|a|b|1');
    await expect(open(key, sealed, 'envnook:env:v1|a|b|2')).rejects.toThrow(/Decryption failed/);
  });

  it('rejects a different key', async () => {
    const sealed = await seal(randomBytes(32), 'secret', 'ctx');
    await expect(open(randomBytes(32), sealed, 'ctx')).rejects.toThrow(/Decryption failed/);
  });

  it('uses a new IV every time', async () => {
    const key = randomBytes(32);
    const a = await seal(key, 'same', 'ctx');
    const b = await seal(key, 'same', 'ctx');
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });
});

describe('vault key', () => {
  it('wraps and unwraps with the passphrase', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    const unlocked = await unlockVaultKey(
      'correct horse battery staple',
      created.wrapped,
      toBase64(created.passphraseSalt),
      USER,
    );
    expect(toBase64(unlocked)).toBe(toBase64(created.vaultKey));
  });

  it('fails with a wrong passphrase', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    await expect(
      unlockVaultKey('wrong passphrase 123', created.wrapped, toBase64(created.passphraseSalt), USER),
    ).rejects.toThrow(/Decryption failed/);
  });

  it('fails when the wrapped key is used for another user', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    await expect(
      unlockVaultKey('correct horse battery staple', created.wrapped, toBase64(created.passphraseSalt), 'user_other'),
    ).rejects.toThrow(/Decryption failed/);
  });
});

describe('recovery key', () => {
  it('encodes and decodes 32 bytes', () => {
    const raw = randomBytes(32);
    const decoded = decodeRecoveryKey(encodeRecoveryKey(raw));
    expect(toBase64(decoded)).toBe(toBase64(raw));
  });

  it('accepts lowercase and dashes', () => {
    const raw = randomBytes(32);
    const formatted = encodeRecoveryKey(raw).toLowerCase();
    expect(toBase64(decodeRecoveryKey(formatted))).toBe(toBase64(raw));
  });

  it('rejects invalid characters', () => {
    expect(() => decodeRecoveryKey('!!!!')).toThrow(/invalid/);
  });

  it('unlocks the vault key', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    const recovery = await createRecoveryKey(created.vaultKey, USER);
    const unlocked = await unlockVaultKeyWithRecovery(
      recovery.formatted,
      recovery.wrapped,
      toBase64(recovery.salt),
      USER,
    );
    expect(toBase64(unlocked)).toBe(toBase64(created.vaultKey));
  });
});

describe('environment payload', () => {
  it('round trips variables with a wrapped environment key', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    const envKey = await createEnvironmentKey(created.vaultKey, USER);
    const dek = await unwrapEnvironmentKey(envKey.wrapped, created.vaultKey, USER);

    const sealed = await sealEnvironment({ API_KEY: 'abc', PORT: '3000' }, dek, USER, ENV, 3);
    expect(JSON.stringify(sealed)).not.toContain('abc');

    const values = await openEnvironment(sealed, dek, USER, ENV, 3);
    expect(values).toEqual({ API_KEY: 'abc', PORT: '3000' });
  });

  it('fails on a version mismatch, which blocks rollback replay', async () => {
    const created = await createVaultKey('correct horse battery staple', USER);
    const envKey = await createEnvironmentKey(created.vaultKey, USER);
    const sealed = await sealEnvironment({ A: '1' }, envKey.dek, USER, ENV, 2);
    await expect(openEnvironment(sealed, envKey.dek, USER, ENV, 1)).rejects.toThrow(/Decryption failed/);
  });
});
