import { useUser } from '@clerk/react';
import { FiArrowRight, FiFolder, FiLayers, FiShield, FiTerminal } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useSupabase } from '../auth/SupabaseProvider';
import { useAsync } from '../hooks/useAsync';
import { countSecrets, getProfile, listAllEnvironments, listProjects } from '../data/api';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui';

export function DashboardPage() {
  const supabase = useSupabase();
  const { user } = useUser();
  const userId = user?.id ?? '';

  const state = useAsync(async () => {
    const [projects, environments, secrets, profile] = await Promise.all([
      listProjects(supabase),
      listAllEnvironments(supabase),
      countSecrets(supabase),
      getProfile(supabase, userId),
    ]);
    return { projects, environments, secrets, profile };
  }, [supabase, userId]);

  const vaultReady = Boolean(state.data?.profile?.wrapped_vault_key);
  const firstName = user?.firstName ?? null;

  return (
    <div>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Overview'}
        description="Your projects, environments and vault state."
        actions={
          <Link
            to="/app/projects"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-3.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
          >
            New project <FiArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      {state.error ? <ErrorState message={state.error} onRetry={state.reload} /> : null}

      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label="Projects"
          value={state.data?.projects.length}
          loading={state.loading}
          failed={Boolean(state.error)}
          icon={<FiFolder className="h-4 w-4" />}
        />
        <StatCard
          label="Environments"
          value={state.data?.environments.length}
          loading={state.loading}
          failed={Boolean(state.error)}
          icon={<FiLayers className="h-4 w-4" />}
        />
        <StatCard
          label="Encrypted variables"
          value={state.data?.secrets}
          loading={state.loading}
          failed={Boolean(state.error)}
          icon={<FiShield className="h-4 w-4" />}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink">Recent projects</h2>
            <Link to="/app/projects" className="text-xs font-medium text-brand-ink hover:underline">
              View all
            </Link>
          </div>
          <div className="p-5">
            {state.loading ? (
              <div className="space-y-2">
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
              </div>
            ) : state.data && state.data.projects.length > 0 ? (
              <ul className="divide-y divide-line">
                {state.data.projects.slice(0, 5).map((project) => {
                  const envCount = state.data?.environments.filter((env) => env.project_id === project.id).length ?? 0;
                  return (
                    <li key={project.id}>
                      <Link
                        to={`/app/projects/${project.id}`}
                        className="group flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <span className="min-w-0 truncate text-sm font-medium text-ink group-hover:text-brand-ink">
                          {project.name}
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">
                          {envCount} {envCount === 1 ? 'environment' : 'environments'}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<FiFolder className="h-7 w-7" />}
                title="No projects yet"
                description="Create a project, then add development, staging and production environments."
                action={
                  <Link
                    to="/app/projects"
                    className="inline-flex h-10 items-center rounded-lg bg-brand px-3.5 text-sm font-medium text-white hover:bg-brand-hover"
                  >
                    Create your first project
                  </Link>
                }
              />
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Vault</h2>
              {state.loading ? null : vaultReady ? <Badge tone="success">Ready</Badge> : <Badge tone="warning">Not set up</Badge>}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {state.loading
                ? 'Checking the vault…'
                : vaultReady
                  ? 'Your vault key is wrapped with your passphrase. The CLI can unlock it.'
                  : 'Set a vault passphrase before you push values. Without it the CLI cannot encrypt.'}
            </p>
            <Link
              to="/app/security"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-ink hover:underline"
            >
              {vaultReady ? 'Manage vault' : 'Set up vault'} <FiArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FiTerminal className="h-4 w-4 text-ink-faint" />
              <h2 className="text-sm font-semibold text-ink">Command line</h2>
            </div>
            <p className="mt-2 text-sm text-ink-muted">Install the CLI and pull values into your project.</p>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface-muted p-3 font-mono text-[11.5px] leading-relaxed text-ink-muted">
              <code>npm install -g envnook-cli{'\n'}envnook login</code>
            </pre>
            <Link
              to="/app/cli"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-ink hover:underline"
            >
              Setup guide <FiArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  loading,
  failed,
  icon,
}: {
  label: string;
  value: number | undefined;
  loading: boolean;
  failed: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center gap-2 text-ink-faint">
        {icon}
        <span className="text-[11px] font-semibold uppercase tracking-wide">{label}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-7 w-14" />
      ) : (
        <p className="mt-1.5 text-2xl font-semibold tabular-nums text-ink sm:text-3xl">
          {failed ? '—' : (value ?? 0)}
        </p>
      )}
    </Card>
  );
}
