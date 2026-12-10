import { FiAlertCircle, FiCheckCircle, FiTerminal } from 'react-icons/fi';
import { Card, PageHeader } from '../components/ui';

const COMMANDS: Array<{ command: string; description: string; status: 'ready' | 'planned' }> = [
  { command: 'envnook login', description: 'Sign in through the browser and store the session.', status: 'ready' },
  { command: 'envnook logout', description: 'Revoke the session and delete local credentials.', status: 'ready' },
  { command: 'envnook whoami', description: 'Show the signed-in account. No tokens.', status: 'ready' },
  { command: 'envnook init', description: 'Link this folder to a project and environment.', status: 'ready' },
  { command: 'envnook projects', description: 'List your projects.', status: 'ready' },
  { command: 'envnook environments', description: 'List environments for a project.', status: 'ready' },
  { command: 'envnook pull', description: 'Decrypt the environment and write .env.local.', status: 'ready' },
  { command: 'envnook push', description: 'Encrypt the local .env and upload a new version.', status: 'ready' },
  { command: 'envnook status', description: 'Show auth, project and local file state.', status: 'ready' },
  { command: 'envnook diff', description: 'Compare the local file with the encrypted version.', status: 'ready' },
  { command: 'envnook backup', description: 'Download an encrypted backup archive.', status: 'ready' },
  { command: 'envnook restore', description: 'Restore a backup. Not available in this build.', status: 'planned' },
];

export function CliPage() {
  return (
    <div>
      <PageHeader
        title="Command line"
        description="Install the CLI, sign in, and keep your .env files in sync."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-semibold">1. Install</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            The CLI is a Node.js package. Node 20 or newer is required. It is not published to npm yet, so build it
            from the repository for now.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">
            <code>{`git clone https://github.com/hamzalodhi2023/EnvNook.git
cd EnvNook
npm install
npm run build:cli
npm link -w envnook-cli`}</code>
          </pre>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold">2. Configure the client</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            The CLI needs your Clerk OAuth client id and the API URL. These are public identifiers.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">
            <code>{`export ENVNOOK_CLERK_ISSUER=https://your-instance.clerk.accounts.dev
export ENVNOOK_CLERK_OAUTH_CLIENT_ID=your_client_id
export ENVNOOK_API_URL=https://<ref>.supabase.co/functions/v1/cli-api`}</code>
          </pre>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Put them in your shell profile. They are not secrets.
          </p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <FiTerminal className="h-4 w-4" /> 3. Use it
          </h2>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">
            <code>{`envnook login          # opens the browser, approves this device
envnook whoami         # shows your account
envnook init           # pick a project and environment
envnook pull           # writes .env.local (asks for your vault passphrase)
envnook push           # encrypts .env.local and uploads a new version`}</code>
          </pre>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            The CLI asks for your vault passphrase on each push and pull. It does not store the key on disk.
          </p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold">Commands</h2>
          <ul className="mt-3 divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {COMMANDS.map((item) => (
              <li key={item.command} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <code className="font-mono text-xs text-slate-800 dark:text-slate-200">{item.command}</code>
                <span className="text-slate-500 dark:text-slate-400">{item.description}</span>
                <span
                  className={`inline-flex items-center gap-1 text-xs ${
                    item.status === 'ready'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {item.status === 'ready' ? <FiCheckCircle className="h-3.5 w-3.5" /> : <FiAlertCircle className="h-3.5 w-3.5" />}
                  {item.status === 'ready' ? 'Ready' : 'Not yet available'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
