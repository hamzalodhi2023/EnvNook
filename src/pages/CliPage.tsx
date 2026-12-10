import { FiAlertCircle, FiCheckCircle, FiTerminal } from 'react-icons/fi';
import { Alert, Badge, Card, PageHeader, SectionTitle } from '../components/ui';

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

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border border-line bg-surface-muted p-3 font-mono text-[11.5px] leading-relaxed text-ink-muted">
      <code>{children}</code>
    </pre>
  );
}

export function CliPage() {
  return (
    <div>
      <PageHeader title="Command line" description="Install the CLI, sign in, and keep your .env files in sync." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle>1 · Install</SectionTitle>
          <p className="text-sm leading-relaxed text-ink-muted">
            The CLI is a Node.js package. Node 20 or newer is required. It is not on npm yet, so build it from the
            repository.
          </p>
          <div className="mt-3">
            <Code>{`git clone https://github.com/hamzalodhi2023/EnvNook.git
cd EnvNook
npm install
npm run build:cli
npm link -w envnook-cli`}</Code>
          </div>
        </Card>

        <Card className="p-5">
          <SectionTitle>2 · Configure</SectionTitle>
          <p className="text-sm leading-relaxed text-ink-muted">
            The CLI needs your Clerk OAuth client id and the API URL. These are public identifiers, not secrets.
          </p>
          <div className="mt-3">
            <Code>{`export ENVNOOK_CLERK_ISSUER=https://your-instance.clerk.accounts.dev
export ENVNOOK_CLERK_OAUTH_CLIENT_ID=your_client_id
export ENVNOOK_API_URL=https://<ref>.supabase.co/functions/v1/cli-api`}</Code>
          </div>
          <p className="mt-2 text-xs text-ink-faint">Put them in your shell profile.</p>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <FiTerminal className="h-4 w-4 text-ink-faint" />
            <SectionTitle>3 · Use it</SectionTitle>
          </div>
          <Code>{`envnook login          # opens the browser, approves this device
envnook whoami         # shows your account
envnook init           # pick a project and environment
envnook pull           # writes .env.local (asks for your vault passphrase)
envnook push           # encrypts .env.local and uploads a new version`}</Code>
          <p className="mt-3 text-xs text-ink-faint">
            The CLI asks for the vault passphrase on each push and pull. It does not store the key on disk.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink">Commands</h2>
          </div>
          <ul className="divide-y divide-line px-5">
            {COMMANDS.map((item) => (
              <li key={item.command} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <code className="shrink-0 font-mono text-xs text-ink">{item.command}</code>
                <span className="flex-1 text-sm text-ink-muted">{item.description}</span>
                {item.status === 'ready' ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success">
                    <FiCheckCircle className="h-3.5 w-3.5" /> Ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-warning">
                    <FiAlertCircle className="h-3.5 w-3.5" /> Not yet available
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <div className="lg:col-span-2">
          <Alert tone="neutral">
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Security</Badge>
              Secrets are encrypted before upload. The CLI stores only OAuth tokens, never your vault key or
              passphrase.
            </span>
          </Alert>
        </div>
      </div>
    </div>
  );
}
