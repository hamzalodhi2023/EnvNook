import { describe, expect, it } from 'vitest';
import { diffValues, parseEnvFile, serializeEnvFile } from '../shared/envfile';

describe('parseEnvFile', () => {
  it('parses comments, blanks and export', () => {
    const result = parseEnvFile('# comment\n\nexport A=1\nB=two\n');
    expect(result.errors).toEqual([]);
    expect(result.values).toEqual({ A: '1', B: 'two' });
  });

  it('handles quoted values', () => {
    const result = parseEnvFile('A="hello world"\nB=\'single\'\nC="line\\nnext"\n');
    expect(result.values.A).toBe('hello world');
    expect(result.values.B).toBe('single');
    expect(result.values.C).toBe('line\nnext');
  });

  it('drops inline comments when the value is unquoted', () => {
    const result = parseEnvFile('A=value # note\n');
    expect(result.values.A).toBe('value');
  });

  it('reports invalid lines and names', () => {
    const result = parseEnvFile('NOEQUALS\n1BAD=x\nGOOD=y\n');
    expect(result.errors).toHaveLength(2);
    expect(result.values).toEqual({ GOOD: 'y' });
  });

  it('reports duplicates', () => {
    const result = parseEnvFile('A=1\nA=2\n');
    expect(result.duplicates).toEqual(['A']);
    expect(result.values.A).toBe('2');
  });
});

describe('serializeEnvFile', () => {
  it('round trips values that need quoting', () => {
    const values = { A: 'plain', B: 'with space', C: 'quote"inside', D: '' };
    const parsed = parseEnvFile(serializeEnvFile(values));
    expect(parsed.errors).toEqual([]);
    expect(parsed.values).toEqual(values);
  });
});

describe('diffValues', () => {
  it('finds added, changed and removed keys', () => {
    const diff = diffValues({ A: '1', B: '2' }, { B: '3', C: '4' });
    expect(diff).toEqual([
      { key: 'A', kind: 'added' },
      { key: 'B', kind: 'changed' },
      { key: 'C', kind: 'removed' },
    ]);
  });
});
