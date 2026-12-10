import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectEnvFile, ensureGitignore, findConfigPath, requireConfig, writeConfig } from '../cli/src/local';

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'envnook-test-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

describe('local config', () => {
  it('writes and reads .envnook/config.json', () => {
    const dir = tempDir();
    writeConfig(dir, {
      version: 1,
      projectId: 'p1',
      projectName: 'Project',
      environmentId: 'e1',
      environmentName: 'Development',
      envFile: '.env.local',
    });

    expect(findConfigPath(dir)).toBe(join(dir, '.envnook', 'config.json'));

    const nested = join(dir, 'src', 'deep');
    mkdirSync(nested, { recursive: true });
    expect(findConfigPath(nested)).toBe(join(dir, '.envnook', 'config.json'));
  });

  it('throws a helpful error when the folder is not linked', () => {
    const dir = tempDir();
    expect(findConfigPath(dir)).toBeNull();
    const previous = process.cwd();
    process.chdir(dir);
    try {
      expect(() => requireConfig()).toThrow(/not linked/);
    } finally {
      process.chdir(previous);
    }
  });

  it('adds .envnook/ to .gitignore once', () => {
    const dir = tempDir();
    expect(ensureGitignore(dir)).toBe(true);
    expect(ensureGitignore(dir)).toBe(false);
    const content = readFileSync(join(dir, '.gitignore'), 'utf8');
    expect(content.match(/\.envnook\//g)).toHaveLength(1);
  });

  it('keeps an existing .gitignore content', () => {
    const dir = tempDir();
    writeFileSync(join(dir, '.gitignore'), 'node_modules\n');
    ensureGitignore(dir);
    const content = readFileSync(join(dir, '.gitignore'), 'utf8');
    expect(content.startsWith('node_modules')).toBe(true);
    expect(content).toContain('.envnook/');
  });

  it('detects an existing env file', () => {
    const dir = tempDir();
    writeFileSync(join(dir, '.env.local'), 'A=1\n');
    expect(detectEnvFile(dir, undefined)).toBe(join(dir, '.env.local'));
    expect(existsSync(detectEnvFile(dir, undefined, join(dir, '.env.missing')))).toBe(false);
    expect(detectEnvFile(dir, '.env.custom')).toBe(join(dir, '.env.custom'));
  });

  it('never stores values in the config file', () => {
    const dir = tempDir();
    writeConfig(dir, {
      version: 1,
      projectId: 'p1',
      projectName: 'Project',
      environmentId: 'e1',
      environmentName: 'Development',
      envFile: '.env.local',
    });
    const raw = readFileSync(join(dir, '.envnook', 'config.json'), 'utf8');
    expect(raw).not.toMatch(/API_KEY|SECRET|password/i);
  });
});
