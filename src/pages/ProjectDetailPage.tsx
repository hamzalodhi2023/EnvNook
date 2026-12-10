import { useUser } from '@clerk/clerk-react';
import { useState } from 'react';
import { FiArrowLeft, FiCopy, FiEdit2, FiLayers, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Link, useParams } from 'react-router-dom';
import { useSupabase } from '../auth/SupabaseProvider';
import {
  createEnvironment,
  deleteEnvironment,
  duplicateEnvironment,
  getProject,
  listEnvironments,
  updateEnvironment,
  type EnvironmentRow,
} from '../data/api';
import { useAsync } from '../hooks/useAsync';
import { isUniqueViolation, messageFor } from '../lib/errors';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Label, Modal, PageHeader, Skeleton } from '../components/ui';
import { ENVIRONMENTS, type EnvironmentKind } from '../../shared/types';

const KIND_TONE: Record<EnvironmentKind, 'neutral' | 'green' | 'amber'> = {
  development: 'neutral',
  staging: 'amber',
  production: 'green',
  custom: 'neutral',
};

export function ProjectDetailPage() {
  const { projectId = '' } = useParams();
  const supabase = useSupabase();
  const { user } = useUser();
  const userId = user?.id ?? '';

  const state = useAsync(async () => {
    const [project, environments] = await Promise.all([
      getProject(supabase, projectId),
      listEnvironments(supabase, projectId),
    ]);
    return { project, environments };
  }, [supabase, projectId]);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<EnvironmentRow | null>(null);
  const [deleting, setDeleting] = useState<EnvironmentRow | null>(null);

  if (state.loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;

  if (!state.data?.project) {
    return (
      <div>
        <PageHeader title="Project not found" />
        <Link to="/app/projects" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">
          Back to projects
        </Link>
      </div>
    );
  }

  const { project, environments } = state.data;

  return (
    <div>
      <Link
        to="/app/projects"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
      >
        <FiArrowLeft className="h-4 w-4" /> Projects
      </Link>

      <PageHeader
        title={project.name}
        description={project.description || 'No description'}
        actions={
          <Button onClick={() => setCreating(true)}>
            <FiPlus className="h-4 w-4" /> New environment
          </Button>
        }
      />

      {environments.length === 0 ? (
        <EmptyState
          icon={<FiLayers className="h-8 w-8" />}
          title="No environments yet"
          description="Add development, staging and production so the CLI can tell them apart."
          action={<Button onClick={() => setCreating(true)}>Create environment</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Environment</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Values</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {environments.map((env) => (
                <tr key={env.id}>
                  <td className="px-4 py-3 font-medium">{env.name}</td>
                  <td className="px-4 py-3">
                    <Badge tone={KIND_TONE[env.kind]}>{env.kind}</Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {env.wrapped_dek ? 'Key ready' : 'No values pushed'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await duplicateEnvironment(supabase, userId, env);
                          state.reload();
                        }}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        aria-label={`Duplicate ${env.name}`}
                        title="Duplicate (structure only)"
                      >
                        <FiCopy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(env)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        aria-label={`Edit ${env.name}`}
                      >
                        <FiEdit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(env)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                        aria-label={`Delete ${env.name}`}
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
        Values are added from the CLI: <code className="font-mono">envnook init</code>, then{' '}
        <code className="font-mono">envnook push</code>. Duplicating an environment copies its name and type only,
        because the browser does not hold decrypted values.
      </p>

      <EnvironmentModal
        open={creating}
        title="New environment"
        onClose={() => setCreating(false)}
        onSubmit={async (name, kind) => {
          await createEnvironment(supabase, userId, project.id, name, kind);
          state.reload();
        }}
      />

      <EnvironmentModal
        open={editing !== null}
        title="Edit environment"
        initialName={editing?.name ?? ''}
        initialKind={editing?.kind ?? 'development'}
        onClose={() => setEditing(null)}
        onSubmit={async (name, kind) => {
          if (editing) await updateEnvironment(supabase, editing.id, { name, kind });
          state.reload();
        }}
      />

      <Modal
        open={deleting !== null}
        title="Delete environment"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!deleting) return;
                await deleteEnvironment(supabase, deleting.id);
                setDeleting(null);
                state.reload();
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Delete <strong>{deleting?.name}</strong>? Its encrypted values and versions are removed.
        </p>
      </Modal>
    </div>
  );
}

function EnvironmentModal({
  open,
  title,
  initialName = '',
  initialKind = 'development',
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initialName?: string;
  initialKind?: EnvironmentKind;
  onClose: () => void;
  onSubmit: (name: string, kind: EnvironmentKind) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<EnvironmentKind>(initialKind);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  if (open && !hydrated) {
    setName(initialName);
    setKind(initialKind);
    setHydrated(true);
  }

  const close = () => {
    setHydrated(false);
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={saving || name.trim().length === 0}
            onClick={async () => {
              setSaving(true);
              setError(null);
              try {
                await onSubmit(name, kind);
                close();
              } catch (cause) {
                setError(isUniqueViolation(cause) ? 'An environment with that name already exists.' : messageFor(cause));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label htmlFor="env-name">Name</Label>
          <Input
            id="env-name"
            value={name}
            maxLength={60}
            placeholder="Development"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="env-kind">Type</Label>
          <select
            id="env-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as EnvironmentKind)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {ENVIRONMENTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}
      </div>
    </Modal>
  );
}
