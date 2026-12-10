import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const home = mkdtempSync(join(tmpdir(), 'envnook-session-'));
const originalXdg = process.env.XDG_CONFIG_HOME;
const originalNoKeychain = process.env.ENVNOOK_NO_KEYCHAIN;

beforeAll(() => {
  process.env.XDG_CONFIG_HOME = home;
  process.env.ENVNOOK_NO_KEYCHAIN = '1';
});

afterAll(() => {
  if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalXdg;
  if (originalNoKeychain === undefined) delete process.env.ENVNOOK_NO_KEYCHAIN;
  else process.env.ENVNOOK_NO_KEYCHAIN = originalNoKeychain;
  rmSync(home, { recursive: true, force: true });
});

/** Modules read CONFIG_DIR when imported, so import them after the env is set. */
async function modules() {
  const [{ ApiClient }, credentials] = await Promise.all([
    import('../cli/src/api'),
    import('../cli/src/credentials'),
  ]);
  return { ApiClient, ...credentials };
}

function expiredCredentials(overrides: Record<string, unknown> = {}) {
  return {
    access_token: 'expired-access-token',
    refresh_token: '',
    expires_at: Date.now() - 60_000,
    issuer: 'https://example.clerk.accounts.dev',
    client_id: 'client_123',
    token_endpoint: 'http://127.0.0.1:9/oauth/token',
    api_url: 'http://127.0.0.1:9',
    account_id: 'user_abc',
    email: 'dev@example.com',
    ...overrides,
  };
}

describe('CLI session expiry', () => {
  it('asks for sign-in when the token expired and no refresh token exists', async () => {
    const { ApiClient, saveCredentials, loadCredentials } = await modules();
    saveCredentials(expiredCredentials());

    const client = new ApiClient(loadCredentials()!);
    const error = await client.me().catch((cause: unknown) => cause);

    expect(error).toMatchObject({
      code: 3,
      hint: expect.stringContaining('envnook login'),
    });
    expect((error as Error).message).toMatch(/session expired/i);
    expect((error as Error).message).not.toContain('expired-access-token');

    // The dead session must not be reused.
    expect(loadCredentials()).toBeNull();
  });

  it('clears the session when a refresh attempt fails', async () => {
    const tokenServer = createServer((req, res) => {
      req.resume();
      req.on('end', () =>
        res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'invalid_grant' })),
      );
    });
    await new Promise<void>((resolve) => tokenServer.listen(0, '127.0.0.1', resolve));
    const tokenEndpoint = `http://127.0.0.1:${(tokenServer.address() as AddressInfo).port}/oauth/token`;

    try {
      const { ApiClient, saveCredentials, loadCredentials } = await modules();
      saveCredentials(expiredCredentials({ refresh_token: 'refresh-token', token_endpoint: tokenEndpoint }));

      const client = new ApiClient(loadCredentials()!);
      const error = await client.me().catch((cause: unknown) => cause);

      expect(error).toMatchObject({ code: 3, hint: expect.stringContaining('envnook login') });
      expect(loadCredentials()).toBeNull();
    } finally {
      await new Promise<void>((resolve) => tokenServer.close(() => resolve()));
    }
  });
});
