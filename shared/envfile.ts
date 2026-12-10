/** Parse and write .env files without losing valid syntax. */

export interface EnvEntry {
  key: string;
  value: string;
  line: number;
}

export interface EnvParseResult {
  entries: EnvEntry[];
  values: Record<string, string>;
  errors: string[];
  duplicates: string[];
}

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseEnvFile(source: string): EnvParseResult {
  const entries: EnvEntry[] = [];
  const errors: string[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();
  const lines = source.split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) return;
    if (line.startsWith('export ')) line = line.slice(7).trim();

    const eq = line.indexOf('=');
    if (eq <= 0) {
      errors.push(`Line ${lineNumber}: expected KEY=value.`);
      return;
    }

    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();

    if (!KEY_PATTERN.test(key)) {
      errors.push(`Line ${lineNumber}: "${key}" is not a valid variable name.`);
      return;
    }

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '\r')
          .replace(/\\t/g, '\t')
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\');
      }
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }

    if (seen.has(key)) {
      if (!duplicates.includes(key)) duplicates.push(key);
    } else {
      seen.add(key);
    }

    entries.push({ key, value, line: lineNumber });
  });

  const values: Record<string, string> = {};
  for (const entry of entries) values[entry.key] = entry.value;

  return { entries, values, errors, duplicates };
}

export function serializeEnvFile(values: Record<string, string>): string {
  const lines = Object.keys(values).map((key) => `${key}=${quoteIfNeeded(values[key])}`);
  return `${lines.join('\n')}\n`;
}

function quoteIfNeeded(value: string): string {
  if (value === '') return '""';
  if (/[\s#"']/.test(value) || value.includes('\n') || value.includes('\t')) {
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return `"${escaped}"`;
  }
  return value;
}

export type DiffKind = 'added' | 'changed' | 'removed';

export interface DiffEntry {
  key: string;
  kind: DiffKind;
}

export function diffValues(local: Record<string, string>, remote: Record<string, string>): DiffEntry[] {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const out: DiffEntry[] = [];
  for (const key of [...keys].sort()) {
    const inLocal = key in local;
    const inRemote = key in remote;
    if (inLocal && !inRemote) out.push({ key, kind: 'added' });
    else if (!inLocal && inRemote) out.push({ key, kind: 'removed' });
    else if (local[key] !== remote[key]) out.push({ key, kind: 'changed' });
  }
  return out;
}
