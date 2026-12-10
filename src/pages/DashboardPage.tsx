import { useUser } from '@clerk/clerk-react';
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

  const state = useAsync(
    async () => {
      const [projects, environments, secrets, profile] = await Promise.all([
        listProjects(supabase),
        listAllEnvironments(supabase),
        countSecrets(supabase),
        getProfile(supabase, userId),
      ]);
      return { projects, environments, secrets, profile };
    },
    [supabase, userId],
  );

  const vaultReady = Boolean(state.data?.profile?.wrapped_vault_key);

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Your projects, environments and vault state."
        actions={
          <Link
            to="/app/projects"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            New project <FiArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      {state.error ? <ErrorState message={state.error} onRetry={state.reload} /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Projects"
          value={state.data?.projects.length}
          loading={state.loading}
          icon={<FiFolder className="h-4 w-4" />}
        />
        <StatCard
          label="Environments"
          value={state.data?.environments.length}
          loading={state.loading}
          icon={<FiLayers className="h-4 w-4" />}
        />
        <StatCard
          label="Encrypted variables"
          value={state.data?.secrets}
          loading={state.loading}
          icon={<FiShield className="h-4 w-4" />}
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent projects</h2>
            <Link to="/app/projects" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              View all
            </Link>
          </div>

          {state.loading ? (
            <div className="space-y-2">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : state.data && state.data.projects.length > 0 ? (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.data.projects.slice(0, 5).map((project) => {
                const envCount = state.data?.environments.filter((env) => env.project_id === project.id).length ?? 0;
                return (
                  <li key={project.id}>
                    <Link
                      to={`/app/projects/${project.id}`}
                      className="flex items-center justify-between gap-3 py-3 hover:text-indigo-600 dark:hover:text-indigo-400"
                    >
                      <span className="truncate text-sm font-medium">{project.name}</span>
                      <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                        {envCount} {envCount === 1 ? 'environment' : 'environments'}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<FiFolder className="h-8 w-8" />}
              title="No projects yet"
              description="Create a project, then add development, staging and production environments."
              action={
                <Link
                  to="/app/projects"
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
                >
                  Create your first project
                </Link>
              }
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Vault</h2>
              {state.loading ? null : vaultReady ? <Badge tone="green">Ready</Badge> : <Badge tone="amber">Not set up</Badge>}
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              {state.loading
                ? 'Checking the vault…'
                : vaultReady
                  ? 'Your vault key is wrapped with your passphrase. The CLI can unlock it.'
                  : 'Set a vault passphrase before you push values. Without it the CLI cannot encrypt.'}
            </p>
            <Link
              to="/app/security"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {vaultReady ? 'Manage vault' : 'Set up vault'} <FiArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <FiTerminal className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold">CLI</h2>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Install the CLI and pull values into your project.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">
              <code>npm install -g envnook-cli{'\n'}envnook login</code>
            </pre>
            <Link
              to="/app/cli"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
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
  icon,
}: {
  label: string;
  value: number | undefined;
  loading: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-16" />
      ) : (
        <p className="mt-2 text-3xl font-semibold tabular-nums">{value ?? 0}</p>
      )}
    </Card>
  );
}
