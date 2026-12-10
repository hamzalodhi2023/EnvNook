/**
 * Clerk OAuth 2.0 authorization code flow with PKCE and a loopback callback.
 *
 * This follows Clerk's supported CLI pattern:
 * https://clerk.com/blog/adding-clerk-auth-to-your-cli
 *
 * The CLI is a public client: it has a client_id, no client secret.
 * Tokens are never printed and never passed through argv.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { platform } from 'node:process';
import type { AddressInfo } from 'node:net';
import { CliError, color, info } from './ui';
import type { StoredCredentials } from './credentials';

interface AuthServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  device_authorization_endpoint?: string;
  revocation_endpoint?: string;
  code_challenge_methods_supported?: string[];
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

function base64url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function openBrowser(url: string): void {
  if (process.env.ENVNOOK_NO_BROWSER === '1') return;
  const os = platform;
  const command = os === 'darwin' ? 'open' : os === 'linux' ? 'xdg-open' : 'cmd';
  const args = os === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // The URL is printed anyway.
  }
}

export async function discover(issuer: string): Promise<AuthServerMetadata> {
  const url = `${issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new CliError(`Cannot reach Clerk at ${issuer}.`, 5, 'Check ENVNOOK_CLERK_ISSUER.');
  }

  if (!response.ok) {
    throw new CliError(`Clerk metadata request failed (${response.status}).`, 5, `Checked ${url}`);
  }

  const metadata = (await response.json()) as AuthServerMetadata;
  if (!metadata.authorization_endpoint || !metadata.token_endpoint) {
    throw new CliError('Clerk metadata is missing OAuth endpoints.', 5);
  }
  return metadata;
}

/** Runs the browser flow and returns a token set. Never prints a token. */
export async function loginWithBrowser(
  issuer: string,
  clientId: string,
): Promise<{ tokens: TokenResponse; metadata: AuthServerMetadata }> {
  const metadata = await discover(issuer);
  const { verifier, challenge } = pkce();
  const state = base64url(randomBytes(24));

  let resolveCode: (code: string) => void;
  let rejectCode: (error: Error) => void;
  const codePromise = new Promise<string>((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/callback') {
      res.writeHead(404).end('Not found');
      return;
    }

    const error = url.searchParams.get('error');
    const code = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');

    const page = (title: string, body: string) =>
      `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
       <style>body{font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0f172a;color:#e2e8f0}
       .card{max-width:420px;padding:32px;border:1px solid #334155;border-radius:16px;text-align:center}h1{font-size:18px;margin:0 0 8px}p{color:#94a3b8;font-size:14px}</style>
       </head><body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`;

    // Respond before resolving, so the browser never hangs.
    if (error) {
      res.writeHead(400, { 'Content-Type': 'text/html' }).end(page('Authorization failed', error));
      rejectCode(new CliError(`Authorization failed: ${error}`, 3));
      return;
    }

    if (!code || returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html' }).end(page('Invalid response', 'The request did not pass the state check.'));
      rejectCode(new CliError('The callback did not pass the state check.', 3));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html' }).end(
      page('Approved', 'You can close this tab and return to the terminal.'),
    );
    resolveCode(code);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = (server.address() as AddressInfo).port;
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const authorize = new URL(metadata.authorization_endpoint);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('redirect_uri', redirectUri);
  authorize.searchParams.set('scope', 'openid profile email offline_access');
  authorize.searchParams.set('code_challenge', challenge);
  authorize.searchParams.set('code_challenge_method', 'S256');
  authorize.searchParams.set('state', state);

  info('Opening your browser. If it does not open, use this link:');
  console.log(`  ${color.dim(authorize.toString())}\n`);
  openBrowser(authorize.toString());

  const timeout = setTimeout(() => rejectCode(new CliError('Login timed out after 5 minutes.', 3)), 5 * 60 * 1000);

  let code: string;
  try {
    code = await codePromise;
  } finally {
    clearTimeout(timeout);
    server.close();
  }

  const tokens = await exchangeCode(metadata.token_endpoint, clientId, code, verifier, redirectUri);
  return { tokens, metadata };
}

export async function exchangeCode(
  tokenEndpoint: string,
  clientId: string,
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });

  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new CliError(`Token exchange failed (${response.status}).`, 3, text.slice(0, 200));
  }
  return (await response.json()) as TokenResponse;
}

export async function refreshTokens(
  tokenEndpoint: string,
  clientId: string,
  refreshToken: string,
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: refreshToken,
  });

  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });

  if (!response.ok) {
    throw new CliError('Your session expired.', 3, 'Run: envnook login');
  }
  return (await response.json()) as TokenResponse;
}

export interface UserInfo {
  sub: string;
  email?: string;
  name?: string;
  email_verified?: boolean;
}

export async function fetchUserInfo(issuer: string, accessToken: string): Promise<UserInfo> {
  const response = await fetch(`${issuer.replace(/\/$/, '')}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new CliError('Could not read your account from Clerk.', 3, 'Run: envnook login');
  }
  return (await response.json()) as UserInfo;
}

export async function revoke(credentials: StoredCredentials): Promise<boolean> {
  const endpoint = credentials.revoke_endpoint ?? `${credentials.issuer.replace(/\/$/, '')}/oauth/token/revoke`;
  for (const url of [endpoint, `${credentials.issuer.replace(/\/$/, '')}/oauth/revoke`]) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: credentials.refresh_token,
          client_id: credentials.client_id,
          token_type_hint: 'refresh_token',
        }),
      });
      if (response.ok) return true;
    } catch {
      // Try the next endpoint.
    }
  }
  return false;
}
