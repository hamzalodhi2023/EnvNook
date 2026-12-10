import type { StoredCredentials } from './credentials';
import { clearCredentials, saveCredentials } from './credentials';
import { refreshTokens, tokenExpiresAt } from './oauth';
import { CliError } from './ui';
import type { PullResponse, PushResponse } from '../../shared/types';

interface ApiErrorBody {
  error?: string;
  code?: string;
}

export class ApiClient {
  private credentials: StoredCredentials;

  constructor(credentials: StoredCredentials) {
    this.credentials = credentials;
  }

  get accountId(): string {
    return this.credentials.account_id;
  }

  private async accessToken(): Promise<string> {
    const expiresSoon = this.credentials.expires_at - Date.now() < 60_000;
    if (!expiresSoon) return this.credentials.access_token;

    // No refresh token from the provider: the only safe path is a new sign-in.
    if (!this.credentials.refresh_token) {
      clearCredentials();
      throw new CliError('Your session expired.', 3, 'Run: envnook login');
    }

    try {
      const tokens = await refreshTokens(
        this.credentials.token_endpoint,
        this.credentials.client_id,
        this.credentials.refresh_token,
      );

      this.credentials = {
        ...this.credentials,
        access_token: tokens.access_token,
        // Keep the old token when the server does not rotate it.
        refresh_token: tokens.refresh_token ?? this.credentials.refresh_token,
        expires_at: tokenExpiresAt(tokens),
      };
      saveCredentials(this.credentials);
      return this.credentials.access_token;
    } catch (error) {
      // A failed refresh means the stored session is dead. Remove it.
      clearCredentials();
      if (error instanceof CliError) throw error;
      throw new CliError('Your session expired.', 3, 'Run: envnook login');
    }
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.accessToken();
    let response: Response;
    try {
      response = await fetch(`${this.credentials.api_url.replace(/\/$/, '')}${path}`, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      });
    } catch {
      throw new CliError('Cannot reach the EnvNook API.', 5, 'Check your network and ENVNOOK_API_URL.');
    }

    if (response.status === 401) {
      throw new CliError('Your session is not valid.', 3, 'Run: envnook login');
    }
    if (response.status === 403) {
      throw new CliError('This account cannot access that resource.', 6);
    }

    const text = await response.text();
    const body = text ? (JSON.parse(text) as unknown) : {};

    if (!response.ok) {
      const parsed = body as ApiErrorBody;
      const message = parsed.error ?? `Request failed (${response.status}).`;
      const code = parsed.code ?? '';
      if (response.status === 404 || code === 'not_found' || code === 'empty') {
        throw new CliError(message, 7);
      }
      if (code === 'vault_missing' || response.status === 409) {
        throw new CliError(message, 4, 'Set up your vault in the dashboard: /app/security');
      }
      throw new CliError(message, response.status >= 500 ? 5 : 1);
    }

    return body as T;
  }

  me(): Promise<{ user_id: string; profile: Record<string, unknown> | null }> {
    return this.request('/?action=me');
  }

  projects(): Promise<{ projects: Array<{ id: string; name: string; description: string | null }> }> {
    return this.request('/?action=projects');
  }

  environments(projectId: string): Promise<{
    project: { id: string; name: string };
    environments: Array<{ id: string; name: string; kind: string }>;
  }> {
    return this.request(`/?action=environments&project_id=${encodeURIComponent(projectId)}`);
  }

  pull(environmentId: string): Promise<PullResponse> {
    return this.request(`/?action=pull&environment_id=${encodeURIComponent(environmentId)}`);
  }

  push(payload: {
    environment_id: string;
    ciphertext: string;
    iv: string;
    enc_version: number;
    variables: Array<{ name: string; ciphertext: string; iv: string; value_version: number }>;
    dek_wrapped?: string;
    dek_iv?: string;
    note?: string;
  }): Promise<PushResponse> {
    return this.request('/?action=push', { method: 'POST', body: JSON.stringify(payload) });
  }

  exportAll(): Promise<unknown> {
    return this.request('/?action=export');
  }
}
