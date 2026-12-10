import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

export const color = {
  dim: (text: string) => `\u001b[2m${text}\u001b[0m`,
  bold: (text: string) => `\u001b[1m${text}\u001b[0m`,
  green: (text: string) => `\u001b[32m${text}\u001b[0m`,
  red: (text: string) => `\u001b[31m${text}\u001b[0m`,
  yellow: (text: string) => `\u001b[33m${text}\u001b[0m`,
  cyan: (text: string) => `\u001b[36m${text}\u001b[0m`,
};

export function heading(text: string): void {
  console.log(`\n${color.bold(text)}\n`);
}

export function row(label: string, value: string): void {
  console.log(`  ${color.dim(label.padEnd(16))} ${value}`);
}

export function info(text: string): void {
  console.log(`${color.cyan('·')} ${text}`);
}

export function success(text: string): void {
  console.log(`${color.green('✓')} ${text}`);
}

export function warn(text: string): void {
  console.log(`${color.yellow('!')} ${text}`);
}

export class CliError extends Error {
  code: number;
  hint?: string;

  constructor(message: string, code = 1, hint?: string) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

export function fail(message: string, code = 1, hint?: string): never {
  throw new CliError(message, code, hint);
}

export async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await rl.question(`${color.bold('?')} ${question} `);
    return answer.trim();
  } finally {
    rl.close();
  }
}

export async function confirm(question: string, defaultYes = false): Promise<boolean> {
  const suffix = defaultYes ? '[Y/n]' : '[y/N]';
  const answer = (await ask(`${question} ${suffix}`)).toLowerCase();
  if (!answer) return defaultYes;
  return answer === 'y' || answer === 'yes';
}

export async function askPassword(question: string): Promise<string> {
  if (!stdin.isTTY) {
    // Non-interactive: read one line from stdin. CI should set ENVNOOK_PASSPHRASE.
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      return (await rl.question(`${question} `)).trim();
    } finally {
      rl.close();
    }
  }

  stdout.write(`${color.bold('?')} ${question} `);
  return new Promise<string>((resolve, reject) => {
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\n' || char === '\r' || char === '\u0004') {
          cleanup();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          cleanup();
          stdout.write('\n');
          reject(new CliError('Cancelled.', 130));
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };

    const cleanup = () => {
      stdin.off('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    stdin.on('data', onData);
  });
}

export async function choose(question: string, options: string[]): Promise<number> {
  if (options.length === 0) fail('Nothing to choose from.');
  console.log(`\n${color.bold(question)}`);
  options.forEach((option, index) => {
    console.log(`  ${color.dim(String(index + 1).padStart(2))}. ${option}`);
  });
  const answer = await ask('Number:');
  const index = Number(answer) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= options.length) {
    fail('That is not a valid choice.', 2);
  }
  return index;
}
