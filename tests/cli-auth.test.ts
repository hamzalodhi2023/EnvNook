import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const home = mkdtempSync(join(tmpdir(), 'envnook-auth-'));
const originalXdg = process.env.XDG_CONFIG_HOME;
const originalNoKeychain = process.env.ENVNOOK_NO_KEYCHAIN;

beforeAll(() => {
  process.env.XDG_CONFIG_HOME = home;
  process.env.ENVNOOK_NO_KEYCHAIN = '1';
  vi.resetModules();
});

afterAll(() => {
  if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalXdg;
  if (originalNoKeychain === undefined) delete process.env.ENVNOOK_NO_KEYCHAIN;
  else process.env.ENVNOOK_NO_KEYCHAIN = originalNoKeychain;
  rmSync(home, { recursive: true, force: true });
});

async function credentialsModule() {
  return import('../cli/src/credentials');
}

describe('CLI credential guard', () => {
  it('rejects a command when there are no credentials', async () => {
    const { requireCredentials } = await credentialsModule();
    expect(() => requireCredentials()).toThrow(/not authenticated/i);
    try {
      requireCredentials();
    } catch (error) {
      expect((error as { code: number }).code).toBe(3);
      expect((error as { hint: string }).hint).toContain('envnook login');
    }
  });

  it('stores credentials with mode 0600 and no passphrase', async () => {
    const { saveCredentials, loadCredentials, CONFIG_DIR } = await credentialsModule();
    saveCredentials({
      access_token: 'access-token-value',
      refresh_token: 'refresh-token-value',
      expires_at: Date.now() + 3_600_000,
      issuer: 'https://example.clerk.accounts.dev',
      client_id: 'client_123',
      token_endpoint: 'https://example.clerk.accounts.dev/oauth/token',
      api_url: 'https://example.supabase.co/functions/v1/cli-api',
      account_id: 'user_abc',
      email: 'dev@example.com',
    });

    const loaded = loadCredentials();
    expect(loaded?.account_id).toBe('user_abc');
    expect(loaded?.email).toBe('dev@example.com');
    expect(loaded).not.toHaveProperty('passphrase');

    const file = join(CONFIG_DIR, 'credentials.json');
    const mode = statSync(file).mode & 0o777;
    expect(mode).toBe(0o600);
    expect(readFileSync(file, 'utf8')).not.toMatch(/passphrase/i);
  });

  it('clears credentials on logout', async () => {
    const { clearCredentials, loadCredentials } = await credentialsModule();
    clearCredentials();
    expect(loadCredentials()).toBeNull();
  });
});
