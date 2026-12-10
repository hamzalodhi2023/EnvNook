import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { CliError } from './ui';

export interface LocalConfig {
  version: 1;
  projectId: string;
  projectName: string;
  environmentId: string;
  environmentName: string;
  envFile: string;
}

export const CONFIG_PATH = '.envnook/config.json';

export function findConfigPath(startDir = process.cwd()): string | null {
  let current = resolve(startDir);
  for (;;) {
    const candidate = join(current, CONFIG_PATH);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function requireConfig(): { config: LocalConfig; root: string } {
  const path = findConfigPath();
  if (!path) {
    throw new CliError('This folder is not linked to a project.', 8, 'Run: envnook init');
  }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as LocalConfig;
    if (!parsed.projectId || !parsed.environmentId) {
      throw new Error('missing ids');
    }
    return { config: parsed, root: dirname(dirname(path)) };
  } catch {
    throw new CliError('The local EnvNook configuration is damaged.', 8, `Delete ${CONFIG_PATH} and run: envnook init`);
  }
}

export function writeConfig(root: string, config: LocalConfig): string {
  const dir = join(root, '.envnook');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, 'config.json');
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o644 });
  return path;
}

/** Adds .envnook/ to .gitignore once. Returns true when the file changed. */
export function ensureGitignore(root: string): boolean {
  const path = join(root, '.gitignore');
  const entry = '.envnook/';
  if (!existsSync(path)) {
    writeFileSync(path, `${entry}\n`, 'utf8');
    return true;
  }
  const current = readFileSync(path, 'utf8');
  if (current.split(/\r?\n/).some((line) => line.trim() === entry)) return false;
  writeFileSync(path, `${current.replace(/\n?$/, '\n')}${entry}\n`, 'utf8');
  return true;
}

export function detectEnvFile(root: string, configured: string | undefined, explicit?: string): string {
  if (explicit) return resolve(explicit);
  // A configured name is the target even before it exists, so a first pull
  // writes the file the user chose.
  if (configured) return join(root, configured);
  for (const name of ['.env.local', '.env']) {
    const candidate = join(root, name);
    if (existsSync(candidate)) return candidate;
  }
  return join(root, configured ?? '.env.local');
}

/** True when git tracks the file. Git may be absent; then we cannot tell. */
export function isTrackedByGit(filePath: string, root: string): boolean {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', filePath], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore'],
      timeout: 4000,
    });
    return true;
  } catch {
    return false;
  }
}

export function backupFile(filePath: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = `${filePath}.backup-${stamp}`;
  copyFileSync(filePath, backup);
  return backup;
}
