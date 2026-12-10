import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { CliError } from './ui';

export const CONFIG_DIR = join(
  process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'),
  'envnook',
);

const CREDENTIALS_FILE = join(CONFIG_DIR, 'credentials.json');
const KEYCHAIN_SERVICE = 'envnook';
const KEYCHAIN_ACCOUNT = 'default';

export interface StoredCredentials {
  access_token: string;
  refresh_token: string;
  expires_at: number; // epoch ms
  issuer: string;
  client_id: string;
  token_endpoint: string;
  revoke_endpoint?: string;
  api_url: string;
  account_id: string;
  email: string;
}

function keychainAvailable(): boolean {
  if (process.env.ENVNOOK_NO_KEYCHAIN === '1') return false;
  const os = platform();
  return os === 'darwin' || os === 'linux';
}

function keychainRead(): string | null {
  try {
    const os = platform();
    if (os === 'darwin') {
      return execFileSync('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', KEYCHAIN_ACCOUNT, '-w'], {
        encoding: 'utf8',
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    }
    if (os === 'linux') {
      return execFileSync('secret-tool', ['lookup', 'service', KEYCHAIN_SERVICE, 'account', KEYCHAIN_ACCOUNT], {
        encoding: 'utf8',
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    }
  } catch {
    return null;
  }
  return null;
}

function keychainWrite(value: string): boolean {
  try {
    const os = platform();
    if (os === 'darwin') {
      execFileSync(
        'security',
        ['add-generic-password', '-U', '-s', KEYCHAIN_SERVICE, '-a', KEYCHAIN_ACCOUNT, '-w', value],
        { timeout: 4000, stdio: ['ignore', 'ignore', 'ignore'] },
      );
      return true;
    }
    if (os === 'linux') {
      execFileSync(
        'secret-tool',
        ['store', '--label=EnvNook CLI', 'service', KEYCHAIN_SERVICE, 'account', KEYCHAIN_ACCOUNT],
        { input: value, timeout: 4000, stdio: ['pipe', 'ignore', 'ignore'] },
      );
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function keychainClear(): void {
  try {
    if (platform() === 'darwin') {
      execFileSync('security', ['delete-generic-password', '-s', KEYCHAIN_SERVICE, '-a', KEYCHAIN_ACCOUNT], {
        timeout: 3000,
        stdio: ['ignore', 'ignore', 'ignore'],
      });
    } else if (platform() === 'linux') {
      execFileSync('secret-tool', ['clear', 'service', KEYCHAIN_SERVICE, 'account', KEYCHAIN_ACCOUNT], {
        timeout: 3000,
        stdio: ['ignore', 'ignore', 'ignore'],
      });
    }
  } catch {
    // Nothing stored, or no keychain. Not an error.
  }
}

function readFileStore(): string | null {
  if (!existsSync(CREDENTIALS_FILE)) return null;
  try {
    return readFileSync(CREDENTIALS_FILE, 'utf8');
  } catch {
    return null;
  }
}

export function loadCredentials(): StoredCredentials | null {
  const raw = keychainAvailable() ? keychainRead() ?? readFileStore() : readFileStore();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredCredentials;
    if (!parsed.access_token || !parsed.api_url || !parsed.issuer) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCredentials(credentials: StoredCredentials): void {
  const value = JSON.stringify(credentials);
  if (keychainAvailable() && keychainWrite(value)) {
    if (existsSync(CREDENTIALS_FILE)) rmSync(CREDENTIALS_FILE, { force: true });
    return;
  }

  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(CREDENTIALS_FILE, value, { mode: 0o600 });
  chmodSync(CREDENTIALS_FILE, 0o600);
}

export function clearCredentials(): void {
  keychainClear();
  if (existsSync(CREDENTIALS_FILE)) rmSync(CREDENTIALS_FILE, { force: true });
}

export function credentialLocation(): string {
  if (keychainAvailable() && keychainRead()) {
    return platform() === 'darwin' ? 'macOS Keychain' : 'Secret Service keyring';
  }
  return CREDENTIALS_FILE;
}

export function requireCredentials(): StoredCredentials {
  const credentials = loadCredentials();
  if (!credentials) {
    throw new CliError('You are not authenticated.', 3, 'Run: envnook login');
  }
  return credentials;
}
