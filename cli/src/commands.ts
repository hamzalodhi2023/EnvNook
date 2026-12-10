import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { ApiClient } from './api';
import {
  clearCredentials,
  credentialLocation,
  loadCredentials,
  requireCredentials,
  saveCredentials,
} from './credentials';
import { fetchUserInfo, loginWithBrowser, revoke, tokenExpiresAt } from './oauth';
import {
  backupFile,
  detectEnvFile,
  ensureGitignore,
  findConfigPath,
  isTrackedByGit,
  requireConfig,
  writeConfig,
} from './local';
import { ask, askPassword, choose, color, confirm, fail, heading, info, row, success, warn } from './ui';
import { diffValues, parseEnvFile, serializeEnvFile } from '../../shared/envfile';
import {
  createEnvironmentKey,
  KDF_PARAMS,
  openEnvironment,
  sealEnvironment,
  sealVariable,
  unlockVaultKey,
  unwrapEnvironmentKey,
} from '../../shared/crypto';
import type { KdfParams } from '../../shared/crypto';
import type { PullResponse } from '../../shared/types';

/* ------------------------------------------------------------------ auth -- */

interface RuntimeConfig {
  issuer: string;
  clientId: string;
  apiUrl: string;
}

function runtimeConfig(): RuntimeConfig {
  const saved = loadCredentials();
  const issuer = process.env.ENVNOOK_CLERK_ISSUER ?? saved?.issuer ?? '';
  const clientId = process.env.ENVNOOK_CLERK_OAUTH_CLIENT_ID ?? saved?.client_id ?? '';
  const apiUrl = process.env.ENVNOOK_API_URL ?? saved?.api_url ?? '';
  return { issuer, clientId, apiUrl };
}

function apiClient(): ApiClient {
  const credentials = requireCredentials();
  const apiUrl = process.env.ENVNOOK_API_URL ?? credentials.api_url;
  return new ApiClient(apiUrl === credentials.api_url ? credentials : { ...credentials, api_url: apiUrl });
}

export async function loginCommand(): Promise<void> {
  const { issuer, clientId, apiUrl } = runtimeConfig();

  if (!issuer || !clientId) {
    fail('Clerk OAuth is not configured.', 2, 'Set ENVNOOK_CLERK_ISSUER and ENVNOOK_CLERK_OAUTH_CLIENT_ID.');
  }
  if (!apiUrl) {
    fail('The EnvNook API URL is not configured.', 2, 'Set ENVNOOK_API_URL.');
  }

  heading('EnvNook Login');
  info('A browser window opens. Sign in and approve this device.');
  info('The CLI never sees your password.');

  const { tokens, metadata } = await loginWithBrowser(issuer, clientId);
  const user = await fetchUserInfo(issuer, tokens.access_token);

  if (!user.sub.startsWith('user_')) {
    fail('Clerk returned an unexpected account id.', 3);
  }

  saveCredentials({
    access_token: tokens.access_token,
    // Empty when the provider does not issue refresh tokens. The CLI then asks
    // for a new sign-in when the access token expires.
    refresh_token: tokens.refresh_token ?? '',
    expires_at: tokenExpiresAt(tokens),
    issuer,
    client_id: clientId,
    token_endpoint: metadata.token_endpoint,
    revoke_endpoint: metadata.revocation_endpoint,
    api_url: apiUrl.replace(/\/$/, ''),
    account_id: user.sub,
    email: user.email ?? '',
  });

  console.log('');
  success('Signed in.');
  row('Account', user.email || user.sub);
  row('Credentials', credentialLocation());

  if (!tokens.refresh_token) {
    warn(
      `This session ends ${new Date(tokenExpiresAt(tokens)).toLocaleString()}. You will need to run envnook login again after that.`,
    );
  }

  try {
    const client = apiClient();
    const me = await client.me();
    if (me.profile && (me.profile as { wrapped_vault_key?: string | null }).wrapped_vault_key) {
      info('Vault found. `envnook pull` asks for your passphrase when it needs it.');
    } else {
      warn('No vault yet. Set one up at /app/security before you push values.');
    }
  } catch (error) {
    warn(error instanceof Error ? error.message : 'Could not reach the EnvNook API.');
  }

  console.log(`\n${color.dim('Next: envnook init')}`);
}

export async function logoutCommand(): Promise<void> {
  const credentials = loadCredentials();
  if (!credentials) {
    info('You are not signed in.');
    return;
  }

  const revoked = await revoke(credentials);
  clearCredentials();

  success('Signed out.');
  if (revoked) {
    info('The session was revoked with Clerk.');
  } else {
    warn('Local credentials were deleted. Clerk did not confirm revocation.');
  }
}

export async function whoamiCommand(): Promise<void> {
  const credentials = requireCredentials();
  const user = await fetchUserInfo(credentials.issuer, credentials.access_token);

  heading('EnvNook Account');
  row('Email', user.email ?? color.dim('not shared by Clerk'));
  row('Account', user.sub);
  row('Status', color.green('authenticated'));
  row('Expires', new Date(credentials.expires_at).toLocaleString());
  row('Credentials', credentialLocation());
}

/* -------------------------------------------------------------- helpers -- */

function passphraseFromEnv(): string | null {
  const value = process.env.ENVNOOK_PASSPHRASE;
  return value && value.length >= 12 ? value : null;
}

async function readPassphrase(): Promise<string> {
  const fromEnv = passphraseFromEnv();
  if (fromEnv) return fromEnv;
  const value = await askPassword('Vault passphrase:');
  if (value.length < 12) fail('The passphrase must have at least 12 characters.', 4);
  return value;
}

function assertVaultProfile(pull: PullResponse): { salt: string; params: KdfParams } {
  if (!pull.profile?.kdf_salt || !pull.profile.kdf_params) {
    fail('Your vault is incomplete. Open the dashboard security page.', 4);
  }
  const params = pull.profile.kdf_params as KdfParams;
  return {
    salt: pull.profile.kdf_salt,
    params: params?.alg === 'argon2id' ? params : KDF_PARAMS,
  };
}

async function unlockVault(pull: PullResponse): Promise<Uint8Array> {
  const { salt, params } = assertVaultProfile(pull);
  const passphrase = await readPassphrase();
  try {
    return await unlockVaultKey(passphrase, { ct: pull.vault.ct, iv: pull.vault.iv, alg: 'AES-256-GCM', v: 1 }, salt, pull.user_id, params);
  } catch {
    fail('Wrong passphrase, or the vault key was changed.', 4, 'Try again, or use your recovery key in a future build.');
  }
}

function requireLinkedProject(): { config: ReturnType<typeof requireConfig>['config']; root: string } {
  return requireConfig();
}

/* --------------------------------------------------------------- commands - */

export async function initCommand(): Promise<void> {
  const client = apiClient();
  const { projects } = await client.projects();

  heading('EnvNook Init');

  if (projects.length === 0) {
    fail('You have no projects yet.', 7, 'Create one at /app/projects, then run: envnook init');
  }

  const projectIndex = await choose(
    'Select a project',
    projects.map((project) => project.name),
  );
  const project = projects[projectIndex];

  const { environments } = await client.environments(project.id);
  if (environments.length === 0) {
    fail('That project has no environments.', 7, 'Add one at /app/projects, then run: envnook init');
  }

  const envIndex = await choose(
    'Select an environment',
    environments.map((env) => `${env.name} (${env.kind})`),
  );
  const environment = environments[envIndex];

  const envFile = await ask('Local env file [.env.local]:');
  const root = process.cwd();

  const path = writeConfig(root, {
    version: 1,
    projectId: project.id,
    projectName: project.name,
    environmentId: environment.id,
    environmentName: environment.name,
    envFile: envFile || '.env.local',
  });

  const ignored = ensureGitignore(root);

  console.log('');
  success('Folder linked.');
  row('Project', project.name);
  row('Environment', environment.name);
  row('Config', path);
  if (ignored) info('Added .envnook/ to .gitignore.');
  if (existsSync(findConfigPath(dirname(path)) ?? '')) {
    info('This folder and its children now use that project.');
  }
  console.log(`\n${color.dim('Next: envnook pull')}`);
}

export async function projectsCommand(): Promise<void> {
  const client = apiClient();
  const { projects } = await client.projects();

  heading('Projects');
  if (projects.length === 0) {
    info('No projects. Create one at /app/projects.');
    return;
  }

  for (const project of projects) {
    console.log(`  ${project.name} ${color.dim(project.id)}`);
    if (project.description) console.log(`    ${color.dim(project.description)}`);
  }
}

export async function environmentsCommand(projectIdArg?: string): Promise<void> {
  const client = apiClient();
  let projectId = projectIdArg;

  if (!projectId) {
    const local = findConfigPath();
    if (local) {
      projectId = requireConfig().config.projectId;
    }
  }

  if (!projectId) {
    const { projects } = await client.projects();
    if (projects.length === 0) fail('You have no projects.', 7);
    const index = await choose('Project', projects.map((project) => project.name));
    projectId = projects[index].id;
  }

  const { project, environments } = await client.environments(projectId);

  heading(`${project.name} — environments`);
  if (environments.length === 0) {
    info('No environments. Add one in the dashboard.');
    return;
  }
  for (const env of environments) {
    console.log(`  ${env.name.padEnd(24)} ${color.dim(env.kind.padEnd(12))} ${color.dim(env.id)}`);
  }
}

export async function statusCommand(): Promise<void> {
  const credentials = loadCredentials();
  heading('EnvNook Status');

  if (!credentials) {
    row('Auth', color.red('not signed in'));
    console.log(`\n${color.dim('Run: envnook login')}`);
  } else {
    row('Auth', color.green('signed in'));
    row('Account', credentials.email || credentials.account_id);
    row('Expires', new Date(credentials.expires_at).toLocaleString());
  }

  const configPath = findConfigPath();
  if (!configPath) {
    row('Project', color.dim('not linked (run envnook init)'));
  } else {
    const { config, root } = requireConfig();
    row('Project', config.projectName);
    row('Environment', config.environmentName);
    const file = detectEnvFile(root, config.envFile);
    row('Env file', `${basename(file)} ${existsSync(file) ? color.green('present') : color.dim('missing')}`);
    if (existsSync(file) && isTrackedByGit(file, root)) {
      row('Git', color.yellow('env file is tracked by git'));
    }
  }

  const apiUrl = process.env.ENVNOOK_API_URL ?? credentials?.api_url;
  if (apiUrl) {
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/?action=health`);
      row('API', response.ok ? color.green('reachable') : color.yellow(`status ${response.status}`));
    } catch {
      row('API', color.red('unreachable'));
    }
  }
}

export async function pullCommand(options: { file?: string; force?: boolean; dryRun?: boolean }): Promise<void> {
  const client = apiClient();
  const { config, root } = requireLinkedProject();
  const pull = await client.pull(config.environmentId);

  heading('EnvNook Pull');
  row('Project', pull.environment.project_name);
  row('Environment', pull.environment.name);

  if (pull.version === 0) {
    info('This environment has no saved values yet.');
    console.log(`\n${color.dim('Run: envnook push')}`);
    return;
  }

  const vaultKey = await unlockVault(pull);

  if (!pull.dek.ct || !pull.dek.iv) {
    vaultKey.fill(0);
    fail('This environment has no encryption key yet. Push values once first.', 4);
  }

  const dek = await unwrapEnvironmentKey(
    { ct: pull.dek.ct, iv: pull.dek.iv, alg: 'AES-256-GCM', v: 1 },
    vaultKey,
    pull.user_id,
  );
  vaultKey.fill(0);

  let values: Record<string, string>;
  try {
    values = await openEnvironment(
      { ciphertext: pull.ciphertext, iv: pull.iv },
      dek,
      pull.user_id,
      pull.environment.id,
      pull.version,
    );
  } catch (error) {
    dek.fill(0);
    throw error;
  }
  dek.fill(0);

  const target = detectEnvFile(root, config.envFile, options.file);
  const exists = existsSync(target);
  const keyCount = Object.keys(values).length;

  console.log('');
  info(`${keyCount} ${keyCount === 1 ? 'variable' : 'variables'} decrypted.`);
  row('Target', target);
  row('Version', String(pull.version));

  if (options.dryRun) {
    warn('Dry run. No file was written.');
    for (const key of Object.keys(values).sort()) console.log(`  ${key}=${color.dim('***')}`);
    return;
  }

  if (exists && !options.force) {
    const tracked = isTrackedByGit(target, root);
    if (tracked) {
      warn('This file is tracked by git. Values would be committed.');
    }
    const answer = await confirm(`${basename(target)} exists. Replace it? A backup is kept.`);
    if (!answer) {
      info('Nothing changed.');
      return;
    }
  }

  const backup = exists ? backupFile(target) : null;
  writeFileSync(target, serializeEnvFile(values), { mode: 0o600 });

  console.log('');
  success('Environment written.');
  if (backup) row('Backup', backup);
  info('The file has mode 0600.');
}

export async function pushCommand(options: { file?: string; dryRun?: boolean; note?: string }): Promise<void> {
  const client = apiClient();
  const { config, root } = requireLinkedProject();
  const target = detectEnvFile(root, config.envFile, options.file);

  if (!existsSync(target)) {
    fail(`No env file at ${target}.`, 8, 'Run: envnook pull, or pass --file <path>');
  }

  const parsed = parseEnvFile(readFileSync(target, 'utf8'));
  if (parsed.errors.length > 0) {
    fail(`The env file has invalid lines:\n  ${parsed.errors.join('\n  ')}`, 2);
  }
  if (parsed.duplicates.length > 0) {
    fail(`Duplicate keys: ${parsed.duplicates.join(', ')}. Fix them before pushing.`, 2);
  }
  if (parsed.entries.length === 0) {
    fail('The env file has no variables.', 2);
  }
  if (parsed.entries.length > 500) {
    fail('EnvNook supports at most 500 variables per environment.', 2);
  }

  if (isTrackedByGit(target, root)) {
    warn(`${basename(target)} is tracked by git. Remove it from the index before you commit.`);
  }

  const pull = await client.pull(config.environmentId);
  const vaultKey = await unlockVault(pull);

  const existingKey = Boolean(pull.dek.ct && pull.dek.iv);
  const newEnvKey = existingKey ? null : await createEnvironmentKey(vaultKey, pull.user_id);
  const usedDek = existingKey
    ? await unwrapEnvironmentKey({ ct: pull.dek.ct, iv: pull.dek.iv, alg: 'AES-256-GCM', v: 1 }, vaultKey, pull.user_id)
    : (newEnvKey as NonNullable<typeof newEnvKey>).dek;

  const nextVersion = (pull.version ?? 0) + 1;

  heading('EnvNook Push');
  row('Project', pull.environment.project_name);
  row('Environment', pull.environment.name);
  row('Variables', String(parsed.entries.length));
  row('Version', String(nextVersion));

  if (options.dryRun) {
    vaultKey.fill(0);
    usedDek.fill(0);
    warn('Dry run. Nothing was uploaded.');
    for (const entry of parsed.entries) console.log(`  ${entry.key}=${color.dim('***')}`);
    return;
  }

  console.log('');
  info('Encrypting configuration...');

  const snapshot = await sealEnvironment(parsed.values, usedDek, pull.user_id, pull.environment.id, nextVersion);
  const variables = [];
  for (const [name, value] of Object.entries(parsed.values)) {
    const sealed = await sealVariable(value, usedDek, pull.user_id, pull.environment.id, name, nextVersion);
    variables.push({ name, ciphertext: sealed.ct, iv: sealed.iv, value_version: nextVersion });
  }

  info('Uploading ciphertext...');

  const result = await client.push({
    environment_id: pull.environment.id,
    ciphertext: snapshot.ciphertext,
    iv: snapshot.iv,
    enc_version: snapshot.encVersion,
    variables,
    dek_wrapped: newEnvKey ? newEnvKey.wrapped.ct : undefined,
    dek_iv: newEnvKey ? newEnvKey.wrapped.iv : undefined,
    note: options.note,
  });

  vaultKey.fill(0);
  usedDek.fill(0);

  if (result.version !== nextVersion) {
    warn(`The server stored version ${result.version}, not ${nextVersion}. Run envnook pull to check.`);
  }

  console.log('');
  success('Successfully synchronized.');
  row('Stored version', String(result.version));
  row('Variables', String(result.variable_count));
  console.log(`\n${color.dim('No plaintext value left this machine.')}`);
}

export async function diffCommand(options: { file?: string }): Promise<void> {
  const client = apiClient();
  const { config, root } = requireLinkedProject();
  const pull = await client.pull(config.environmentId);

  if (pull.version === 0) {
    info('The remote environment is empty. Every local key is new.');
  }

  const target = detectEnvFile(root, config.envFile, options.file);
  if (!existsSync(target)) fail(`No local env file at ${target}.`, 8);

  const local = parseEnvFile(readFileSync(target, 'utf8'));
  if (local.errors.length > 0) fail(`Invalid local lines:\n  ${local.errors.join('\n  ')}`, 2);

  let remote: Record<string, string> = {};
  if (pull.version > 0) {
    const vaultKey = await unlockVault(pull);
    const dek = await unwrapEnvironmentKey(
      { ct: pull.dek.ct, iv: pull.dek.iv, alg: 'AES-256-GCM', v: 1 },
      vaultKey,
      pull.user_id,
    );
    vaultKey.fill(0);
    remote = await openEnvironment(
      { ciphertext: pull.ciphertext, iv: pull.iv },
      dek,
      pull.user_id,
      pull.environment.id,
      pull.version,
    );
    dek.fill(0);
  }

  const diff = diffValues(local.values, remote);

  heading(`Diff — ${pull.environment.project_name} / ${pull.environment.name}`);
  if (diff.length === 0) {
    success('Local file matches the saved version.');
    return;
  }

  for (const entry of diff) {
    const mark = entry.kind === 'added' ? color.green('+') : entry.kind === 'removed' ? color.red('-') : color.yellow('~');
    console.log(`  ${mark} ${entry.key}`);
  }
  console.log(`\n${color.dim('Values are hidden. Use envnook pull or push to synchronize.')}`);
}

export async function backupCommand(options: { out?: string }): Promise<void> {
  const client = apiClient();
  const data = await client.exportAll();
  const out = resolve(options.out ?? `envnook-backup-${new Date().toISOString().slice(0, 10)}.json`);

  writeFileSync(out, `${JSON.stringify({ exported_at: new Date().toISOString(), data }, null, 2)}\n`, { mode: 0o600 });

  heading('EnvNook Backup');
  success('Encrypted backup written.');
  row('File', out);
  console.log(
    `\n${color.yellow('!')} This file holds ciphertext and wrapped keys. It is useless without your passphrase or recovery key.\n`,
  );
}

export function restoreCommand(): never {
  fail('Restore is not available in this build.', 1, 'Keep the backup file safe. Restore is planned for the rotation phase.');
}
