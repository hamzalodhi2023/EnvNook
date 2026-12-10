import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CALLBACK_HOST,
  CALLBACK_PATH,
  DEFAULT_CALLBACK_PORT,
  OAUTH_SCOPES,
  buildAuthorizeUrl,
  buildTokenRequest,
  callbackPort,
  callbackRedirectUri,
  exchangeCode,
  loginWithBrowser,
  startCallbackServer,
  tokenExpiresAt,
} from '../cli/src/oauth';

/** Reserve a free port for a test, then release it for the server under test. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, CALLBACK_HOST, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

const openServers: Array<() => void> = [];

afterEach(() => {
  while (openServers.length > 0) openServers.pop()?.();
});

describe('callback redirect URI', () => {
  it('uses the fixed default port 53682', () => {
    expect(DEFAULT_CALLBACK_PORT).toBe(53682);
    expect(callbackPort({})).toBe(53682);
    expect(callbackRedirectUri(53682)).toBe('http://127.0.0.1:53682/callback');
  });

  it('binds the host, port and path exactly', () => {
    const url = new URL(callbackRedirectUri(53682));
    expect(url.protocol).toBe('http:');
    expect(url.hostname).toBe('127.0.0.1');
    expect(url.port).toBe('53682');
    expect(url.pathname).toBe('/callback');
    expect(CALLBACK_HOST).toBe('127.0.0.1');
    expect(CALLBACK_PATH).toBe('/callback');
  });

  it('reads a custom port from ENVNOOK_OAUTH_PORT', () => {
    expect(callbackPort({ ENVNOOK_OAUTH_PORT: '41234' })).toBe(41234);
    expect(callbackRedirectUri(callbackPort({ ENVNOOK_OAUTH_PORT: '41234' }))).toBe(
      'http://127.0.0.1:41234/callback',
    );
  });

  it('rejects an invalid port instead of picking a random one', () => {
    for (const value of ['0', '-1', '70000', 'abc', '12.5']) {
      expect(() => callbackPort({ ENVNOOK_OAUTH_PORT: value })).toThrow(/ENVNOOK_OAUTH_PORT/);
    }
  });
});

describe('authorize and token requests', () => {
  const redirectUri = callbackRedirectUri(53682);

  it('sends the exact redirect URI in the authorization request', () => {
    const url = new URL(
      buildAuthorizeUrl({
        authorizationEndpoint: 'https://example.clerk.accounts.dev/oauth/authorize',
        clientId: 'client_123',
        redirectUri,
        codeChallenge: 'challenge-value',
        state: 'state-value',
      }),
    );

    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:53682/callback');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client_123');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-value');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe('state-value');
  });

  it('requests exactly openid profile email and no offline_access', () => {
    expect(OAUTH_SCOPES).toBe('openid profile email');

    const url = new URL(
      buildAuthorizeUrl({
        authorizationEndpoint: 'https://example.clerk.accounts.dev/oauth/authorize',
        clientId: 'client_123',
        redirectUri,
        codeChallenge: 'challenge-value',
        state: 'state-value',
      }),
    );

    expect(url.searchParams.get('scope')).toBe('openid profile email');
    expect(url.searchParams.get('scope')).not.toContain('offline_access');
    expect(url.toString()).not.toContain('offline_access');
  });

  it('sends the same redirect URI in the token request', () => {
    const body = buildTokenRequest({
      clientId: 'client_123',
      code: 'code-value',
      verifier: 'verifier-value',
      redirectUri,
    });

    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code_verifier')).toBe('verifier-value');
    expect(body.get('redirect_uri')).toBe(redirectUri);
    expect(body.get('redirect_uri')).toBe(
      'http://127.0.0.1:53682/callback',
    );
  });
});

describe('token expiry', () => {
  const now = 1_700_000_000_000;

  it('uses expires_in when present', () => {
    expect(
      tokenExpiresAt({ access_token: 'a.b.c', refresh_token: undefined, expires_in: 600, token_type: 'Bearer' }, now),
    ).toBe(now + 600_000);
  });

  it('falls back to the JWT exp claim when expires_in is missing', () => {
    const exp = Math.floor(now / 1000) + 900;
    const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
    expect(tokenExpiresAt({ access_token: `header.${payload}.sig`, token_type: 'Bearer' }, now)).toBe(exp * 1000);
  });

  it('falls back to one hour for an opaque token', () => {
    expect(tokenExpiresAt({ access_token: 'opaque', token_type: 'Bearer' }, now)).toBe(now + 3_600_000);
  });
});

describe('callback server', () => {
  it('accepts a matching state and returns the code', async () => {
    const port = await freePort();
    const server = await startCallbackServer({ port, state: 'expected-state' });
    openServers.push(server.close);

    expect(server.port).toBe(port);
    expect(server.redirectUri).toBe(`http://127.0.0.1:${port}/callback`);

    const response = await fetch(`${server.redirectUri}?code=abc123&state=expected-state`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('You can close this tab');
    await expect(server.code).resolves.toBe('abc123');
  });

  it('rejects a mismatched state and sends a 400 page', async () => {
    const port = await freePort();
    const server = await startCallbackServer({ port, state: 'expected-state' });
    openServers.push(server.close);

    const response = await fetch(`${server.redirectUri}?code=abc123&state=wrong`);
    expect(response.status).toBe(400);
    await expect(server.code).rejects.toThrow(/state check/);
  });

  it('rejects an authorization error', async () => {
    const port = await freePort();
    const server = await startCallbackServer({ port, state: 'expected-state' });
    openServers.push(server.close);

    const response = await fetch(`${server.redirectUri}?error=access_denied&state=expected-state`);
    expect(response.status).toBe(400);
    await expect(server.code).rejects.toThrow(/access_denied/);
  });

  it('answers 404 outside the callback path', async () => {
    const port = await freePort();
    const server = await startCallbackServer({ port, state: 'expected-state' });
    openServers.push(server.close);

    const response = await fetch(`http://127.0.0.1:${port}/other`);
    expect(response.status).toBe(404);
    server.close();
  });

  it('fails clearly when the port is already in use', async () => {
    const port = await freePort();
    const first = await startCallbackServer({ port, state: 'state-one' });
    openServers.push(first.close);

    await expect(startCallbackServer({ port, state: 'state-two' })).rejects.toMatchObject({
      message: expect.stringContaining(`Port ${port} is already in use`),
      hint: expect.stringContaining('ENVNOOK_OAUTH_PORT'),
    });
  });
});

describe('login flow', () => {
  it('uses one redirect URI for both requests and exchanges the code', async () => {
    const calls: Array<{ url: string; body?: URLSearchParams }> = [];

    const fakeClerk = createServer((req, res) => {
      const base = `http://127.0.0.1:${(fakeClerk.address() as AddressInfo).port}`;
      if (req.url === '/.well-known/oauth-authorization-server') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({
            issuer: base,
            authorization_endpoint: `${base}/oauth/authorize`,
            token_endpoint: `${base}/oauth/token`,
          }),
        );
        return;
      }

      if (req.url === '/oauth/token' && req.method === 'POST') {
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        req.on('end', () => {
          calls.push({ url: `${base}/oauth/token`, body: new URLSearchParams(raw) });
          res
            .writeHead(200, { 'Content-Type': 'application/json' })
            .end(
              JSON.stringify({
                access_token: 'access-value',
                refresh_token: 'refresh-value',
                expires_in: 3600,
                token_type: 'Bearer',
              }),
            );
        });
        return;
      }

      res.writeHead(404).end('not found');
    });

    await new Promise<void>((resolve) => fakeClerk.listen(0, CALLBACK_HOST, resolve));
    const base = `http://127.0.0.1:${(fakeClerk.address() as AddressInfo).port}`;
    openServers.push(() => fakeClerk.close());

    const port = await freePort();
    let authorizeUrl = '';

    const result = await loginWithBrowser(base, 'client_123', {
      port,
      onAuthorizeUrl: (url) => {
        authorizeUrl = url;
        // Act as the browser: hit the loopback callback with the code and state.
        const parsed = new URL(url);
        const redirectUri = parsed.searchParams.get('redirect_uri')!;
        const state = parsed.searchParams.get('state')!;
        setTimeout(() => {
          void fetch(`${redirectUri}?code=code-value&state=${state}`);
        }, 0);
      },
    });

    expect(result.tokens.access_token).toBe('access-value');
    expect(authorizeUrl).toContain(encodeURIComponent(`http://127.0.0.1:${port}/callback`));

    const authorize = new URL(authorizeUrl);
    expect(authorize.searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:${port}/callback`);
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');

    expect(calls).toHaveLength(1);
    expect(calls[0].body?.get('redirect_uri')).toBe(authorize.searchParams.get('redirect_uri'));
    expect(calls[0].body?.get('code')).toBe('code-value');
    expect(calls[0].body?.get('client_id')).toBe('client_123');
    expect(calls[0].body?.get('code_verifier')).toBeTruthy();
  });

  it('accepts a token response without a refresh token', async () => {
    const fakeClerk = createServer((req, res) => {
      if (req.url === '/oauth/token') {
        req.resume();
        req.on('end', () =>
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(
            JSON.stringify({
              access_token: 'access-value',
              expires_in: 3600,
              token_type: 'Bearer',
              scope: 'openid profile email',
            }),
          ),
        );
        return;
      }
      res.writeHead(404).end('not found');
    });

    await new Promise<void>((resolve) => fakeClerk.listen(0, CALLBACK_HOST, resolve));
    const base = `http://127.0.0.1:${(fakeClerk.address() as AddressInfo).port}`;
    openServers.push(() => fakeClerk.close());

    const tokens = await exchangeCode(`${base}/oauth/token`, 'client_123', 'code', 'verifier', callbackRedirectUri(53682));
    expect(tokens.access_token).toBe('access-value');
    expect(tokens.refresh_token).toBeUndefined();
    expect(tokens.scope).toBe('openid profile email');
  });

  it('explains a redirect_uri error from the token endpoint', async () => {
    const fakeClerk = createServer((req, res) => {
      if (req.url === '/oauth/token') {
        req.resume();
        req.on('end', () =>
          res
            .writeHead(400, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ error: 'invalid_request', error_description: 'redirect_uri mismatch' })),
        );
        return;
      }
      res.writeHead(404).end('not found');
    });

    await new Promise<void>((resolve) => fakeClerk.listen(0, CALLBACK_HOST, resolve));
    const base = `http://127.0.0.1:${(fakeClerk.address() as AddressInfo).port}`;
    openServers.push(() => fakeClerk.close());

    await expect(
      exchangeCode(`${base}/oauth/token`, 'client_123', 'code', 'verifier', callbackRedirectUri(53682)),
    ).rejects.toMatchObject({
      hint: expect.stringContaining('Register http://127.0.0.1:53682/callback'),
    });
  });
});
