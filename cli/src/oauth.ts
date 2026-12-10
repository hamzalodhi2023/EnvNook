/**
 * Clerk OAuth 2.0 authorization code flow with PKCE and a loopback callback.
 *
 * This follows Clerk's supported CLI pattern:
 * https://clerk.com/blog/adding-clerk-auth-to-your-cli
 *
 * The CLI is a public client: it has a client_id, no client secret.
 * Tokens are never printed and never passed through argv.
 *
 * The callback uses a fixed port so the redirect URI is known in advance and
 * can be registered in the Clerk dashboard:
 *   http://127.0.0.1:53682/callback
 * Set ENVNOOK_OAUTH_PORT to run on a different port. Register that exact URI
 * in Clerk before you use it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { platform } from 'node:process';
import { CliError, color, info } from './ui';
import type { StoredCredentials } from './credentials';

/**
 * Requested scopes. No `offline_access`: Clerk may reject it for a CLI client,
 * and the CLI must work without a refresh token.
 */
export const OAUTH_SCOPES = 'openid profile email';

const FALLBACK_LIFETIME_SECONDS = 3600;

export const CALLBACK_HOST = '127.0.0.1';
export const CALLBACK_PATH = '/callback';
export const DEFAULT_CALLBACK_PORT = 53682;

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
  /** Absent when the server does not issue refresh tokens. */
  refresh_token?: string;
  /** Absent when the server does not send an expiry. The JWT `exp` is used then. */
  expires_in?: number;
  token_type: string;
  scope?: string;
}

function jwtExpiryMs(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof parsed.exp === 'number' ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * When the access token stops working, as epoch ms.
 * Uses `expires_in`, then the JWT `exp` claim, then one hour.
 */
export function tokenExpiresAt(tokens: TokenResponse, now = Date.now()): number {
  if (typeof tokens.expires_in === 'number' && Number.isFinite(tokens.expires_in) && tokens.expires_in > 0) {
    return now + tokens.expires_in * 1000;
  }
  return jwtExpiryMs(tokens.access_token) ?? now + FALLBACK_LIFETIME_SECONDS * 1000;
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

/** The port the loopback callback listens on. Fixed by default, never random. */
export function callbackPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.ENVNOOK_OAUTH_PORT;
  if (raw === undefined || raw.trim() === '') return DEFAULT_CALLBACK_PORT;

  const port = Number(raw.trim());
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new CliError(
      `ENVNOOK_OAUTH_PORT must be a number between 1 and 65535 (got "${raw}").`,
      2,
      `Use ${DEFAULT_CALLBACK_PORT}, or set the port you registered in Clerk.`,
    );
  }
  return port;
}

/** The one redirect URI used for both the authorization request and the token exchange. */
export function callbackRedirectUri(port: number): string {
  return `http://${CALLBACK_HOST}:${port}${CALLBACK_PATH}`;
}

export function buildAuthorizeUrl(params: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}): string {
  const authorize = new URL(params.authorizationEndpoint);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('client_id', params.clientId);
  authorize.searchParams.set('redirect_uri', params.redirectUri);
  authorize.searchParams.set('scope', OAUTH_SCOPES);
  authorize.searchParams.set('code_challenge', params.codeChallenge);
  authorize.searchParams.set('code_challenge_method', 'S256');
  authorize.searchParams.set('state', params.state);
  return authorize.toString();
}

export function buildTokenRequest(params: {
  clientId: string;
  code: string;
  verifier: string;
  redirectUri: string;
}): URLSearchParams {
  return new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: params.clientId,
    code: params.code,
    code_verifier: params.verifier,
    redirect_uri: params.redirectUri,
  });
}

function callbackPage(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
       <style>body{font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0f172a;color:#e2e8f0}
       .card{max-width:420px;padding:32px;border:1px solid #334155;border-radius:16px;text-align:center}h1{font-size:18px;margin:0 0 8px}p{color:#94a3b8;font-size:14px}</style>
       </head><body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`;
}

export interface CallbackServer {
  port: number;
  redirectUri: string;
  /** Resolves with the authorization code after a valid callback. */
  code: Promise<string>;
  close: () => void;
}

/**
 * Start the loopback callback server on a fixed port.
 * Binds to 127.0.0.1 only. An occupied port is an error, not a reason to move.
 */
export function startCallbackServer(options: { port: number; state: string }): Promise<CallbackServer> {
  const { port, state } = options;
  const redirectUri = callbackRedirectUri(port);

  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: Error) => void;
  const code = new Promise<string>((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  // A rejected promise is read by loginWithBrowser. Avoid an unhandled
  // rejection if the caller only observes a later failure.
  code.catch(() => {});

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${CALLBACK_HOST}`);
    if (url.pathname !== CALLBACK_PATH) {
      res.writeHead(404).end('Not found');
      return;
    }

    const error = url.searchParams.get('error');
    const returnedCode = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');

    // Respond before resolving, so the browser never hangs.
    if (error) {
      res.writeHead(400, { 'Content-Type': 'text/html' }).end(callbackPage('Authorization failed', error));
      rejectCode(new CliError(`Authorization failed: ${error}`, 3));
      return;
    }

    if (!returnedCode || returnedState !== state) {
      res
        .writeHead(400, { 'Content-Type': 'text/html' })
        .end(callbackPage('Invalid response', 'The request did not pass the state check.'));
      rejectCode(new CliError('The callback did not pass the state check.', 3));
      return;
    }

    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(callbackPage('Approved', 'You can close this tab and return to the terminal.'));
    resolveCode(returnedCode);
  });

  return new Promise<CallbackServer>((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.close();
      if (error.code === 'EADDRINUSE') {
        reject(
          new CliError(
            `Port ${port} is already in use, so the sign-in callback cannot start.`,
            3,
            `Free port ${port} and run the command again. To use another port, set ENVNOOK_OAUTH_PORT and register http://127.0.0.1:<port>/callback in Clerk first.`,
          ),
        );
        return;
      }
      reject(new CliError(`Could not start the sign-in callback on ${redirectUri}.`, 3, error.message));
    };

    server.once('error', onError);
    server.listen(port, CALLBACK_HOST, () => {
      server.off('error', onError);
      server.on('error', () => {});
      resolve({
        port,
        redirectUri,
        code,
        close: () => {
          server.close();
        },
      });
    });
  });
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
  options: { port?: number; onAuthorizeUrl?: (url: string) => void } = {},
): Promise<{ tokens: TokenResponse; metadata: AuthServerMetadata }> {
  const metadata = await discover(issuer);
  const { verifier, challenge } = pkce();
  const state = base64url(randomBytes(24));
  const port = options.port ?? callbackPort();

  const server = await startCallbackServer({ port, state });
  const authorizeUrl = buildAuthorizeUrl({
    authorizationEndpoint: metadata.authorization_endpoint,
    clientId,
    redirectUri: server.redirectUri,
    codeChallenge: challenge,
    state,
  });

  options.onAuthorizeUrl?.(authorizeUrl);
  info('Opening your browser. If it does not open, use this link:');
  console.log(`  ${color.dim(authorizeUrl)}\n`);
  console.log(`  ${color.dim(`Redirect URI: ${server.redirectUri}`)}\n`);
  openBrowser(authorizeUrl);

  let timeout: NodeJS.Timeout | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new CliError('Login timed out after 5 minutes.', 3)), 5 * 60 * 1000);
    timeout.unref();
  });

  let code: string;
  try {
    code = await Promise.race([server.code, timedOut]);
  } finally {
    clearTimeout(timeout);
    server.close();
  }

  // The token request sends the same redirect_uri string as the authorize URL.
  const tokens = await exchangeCode(metadata.token_endpoint, clientId, code, verifier, server.redirectUri);
  return { tokens, metadata };
}

export async function exchangeCode(
  tokenEndpoint: string,
  clientId: string,
  code: string,
  verifier: string,
  redirectUri: string,
): Promise<TokenResponse> {
  const body = buildTokenRequest({ clientId, code, verifier, redirectUri });

  const response = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    const hint = /redirect_uri/i.test(text)
      ? `Register ${redirectUri} as a redirect URI for this Clerk OAuth client.`
      : text.slice(0, 200);
    throw new CliError(`Token exchange failed (${response.status}).`, 3, hint);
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
          token: credentials.refresh_token || credentials.access_token,
          client_id: credentials.client_id,
          token_type_hint: credentials.refresh_token ? 'refresh_token' : 'access_token',
        }),
      });
      if (response.ok) return true;
    } catch {
      // Try the next endpoint.
    }
  }
  return false;
}
