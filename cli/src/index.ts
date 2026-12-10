import { Command } from 'commander';
import {
  backupCommand,
  diffCommand,
  environmentsCommand,
  initCommand,
  loginCommand,
  logoutCommand,
  projectsCommand,
  pullCommand,
  pushCommand,
  restoreCommand,
  statusCommand,
  whoamiCommand,
} from './commands';
import { CliError, color } from './ui';

const program = new Command();

program
  .name('envnook')
  .description('Encrypted environment variables for your projects.')
  .version('0.2.0')
  .showHelpAfterError();

program.command('login').description('Sign in through the browser').action(run(loginCommand));
program.command('logout').description('Revoke the session and remove local credentials').action(run(logoutCommand));
program.command('whoami').description('Show the signed-in account').action(run(whoamiCommand));

program
  .command('init')
  .description('Link this folder to a project and environment')
  .action(run(initCommand));

program.command('projects').description('List your projects').action(run(projectsCommand));

program
  .command('environments')
  .argument('[projectId]', 'project id')
  .description('List environments for a project')
  .action(run((projectId?: string) => environmentsCommand(projectId)));

program
  .command('pull')
  .description('Decrypt the environment into a local .env file')
  .option('-f, --file <path>', 'target env file')
  .option('--force', 'replace an existing file without asking')
  .option('--dry-run', 'show what would be written, without writing')
  .action(run((options: { file?: string; force?: boolean; dryRun?: boolean }) => pullCommand(options)));

program
  .command('push')
  .description('Encrypt the local .env file and upload a new version')
  .option('-f, --file <path>', 'source env file')
  .option('--note <text>', 'version note')
  .option('--dry-run', 'encrypt nothing and upload nothing')
  .action(run((options: { file?: string; note?: string; dryRun?: boolean }) => pushCommand(options)));

program.command('status').description('Show auth, project and API state').action(run(statusCommand));

program
  .command('diff')
  .description('Compare the local env file with the saved version')
  .option('-f, --file <path>', 'local env file')
  .action(run((options: { file?: string }) => diffCommand(options)));

program
  .command('backup')
  .description('Download an encrypted backup')
  .option('-o, --out <path>', 'output file')
  .action(run((options: { out?: string }) => backupCommand(options)));

program.command('restore').description('Restore a backup (not available yet)').action(run(restoreCommand));

program.configureOutput({
  outputError: (text, write) => write(color.red(text)),
});

async function main(): Promise<void> {
  await program.parseAsync(process.argv);
}

main().catch((error: unknown) => {
  if (error instanceof CliError) {
    console.error(`\n${color.red('✗')} ${error.message}`);
    if (error.hint) console.error(`  ${color.dim(error.hint)}`);
    process.exit(error.code);
  }
  console.error(`\n${color.red('✗')} ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exit(1);
});

function run<Args extends unknown[]>(fn: (...args: Args) => void | Promise<void>) {
  return async (...args: Args) => {
    await fn(...args);
  };
}
