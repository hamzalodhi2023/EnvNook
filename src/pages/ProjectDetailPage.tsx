import { useUser } from '@clerk/react';
import { useState, type FormEvent } from 'react';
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
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from '../components/ui';
import { ENVIRONMENTS, type EnvironmentKind } from '../../shared/types';

const KIND_TONE: Record<EnvironmentKind, 'neutral' | 'success' | 'warning'> = {
  development: 'neutral',
  staging: 'warning',
  production: 'success',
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
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;

  if (!state.data?.project) {
    return (
      <div>
        <PageHeader title="Project not found" description="It may have been deleted." />
        <Link to="/app/projects" className="text-sm font-medium text-brand-ink hover:underline">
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
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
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
          icon={<FiLayers className="h-7 w-7" />}
          title="No environments yet"
          description="Add development, staging and production so the CLI can tell them apart."
          action={<Button onClick={() => setCreating(true)}>Create environment</Button>}
        />
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden sm:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-3 font-semibold">Environment</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Values</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {environments.map((env) => (
                  <tr key={env.id} className="hover:bg-surface-muted/60">
                    <td className="px-4 py-3 font-medium text-ink">{env.name}</td>
                    <td className="px-4 py-3">
                      <Badge tone={KIND_TONE[env.kind]}>{env.kind}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{env.wrapped_dek ? 'Key ready' : 'No values pushed'}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-0.5">
                        <EnvActions
                          env={env}
                          onDuplicate={async () => {
                            await duplicateEnvironment(supabase, userId, env);
                            state.reload();
                          }}
                          onEdit={() => setEditing(env)}
                          onDelete={() => setDeleting(env)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile cards */}
          <ul className="space-y-2 sm:hidden">
            {environments.map((env) => (
              <li key={env.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{env.name}</p>
                    <p className="mt-1 text-xs text-ink-muted">{env.wrapped_dek ? 'Key ready' : 'No values pushed'}</p>
                  </div>
                  <Badge tone={KIND_TONE[env.kind]}>{env.kind}</Badge>
                </div>
                <div className="mt-3 flex justify-end gap-0.5 border-t border-line pt-2">
                  <EnvActions
                    env={env}
                    onDuplicate={async () => {
                      await duplicateEnvironment(supabase, userId, env);
                      state.reload();
                    }}
                    onEdit={() => setEditing(env)}
                    onDelete={() => setDeleting(env)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        Values are added from the CLI: <code className="font-mono">envnook init</code>, then{' '}
        <code className="font-mono">envnook push</code>. Duplicating an environment copies its name and type only,
        because the browser does not hold decrypted values.
      </p>

      {creating ? (
        <EnvironmentModal
          key="create"
          title="New environment"
          submitLabel="Create environment"
          onClose={() => setCreating(false)}
          onSubmit={async (name, kind) => {
            await createEnvironment(supabase, userId, project.id, name, kind);
            state.reload();
          }}
        />
      ) : null}

      {editing ? (
        <EnvironmentModal
          key={editing.id}
          title="Edit environment"
          submitLabel="Save changes"
          initialName={editing.name}
          initialKind={editing.kind}
          onClose={() => setEditing(null)}
          onSubmit={async (name, kind) => {
            await updateEnvironment(supabase, editing.id, { name, kind });
            state.reload();
          }}
        />
      ) : null}

      <Modal
        open={deleting !== null}
        title="Delete environment"
        description={`Delete ${deleting?.name ?? 'this environment'}?`}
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
              Delete environment
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">Its encrypted values and version history are removed.</p>
      </Modal>
    </div>
  );
}

function EnvActions({
  env,
  onDuplicate,
  onEdit,
  onDelete,
}: {
  env: EnvironmentRow;
  onDuplicate: () => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onDuplicate}
        className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-surface-muted hover:text-ink"
        aria-label={`Duplicate ${env.name}`}
        title="Duplicate (structure only)"
      >
        <FiCopy className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onEdit}
        className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-surface-muted hover:text-ink"
        aria-label={`Edit ${env.name}`}
        title="Edit"
      >
        <FiEdit2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-danger-soft hover:text-danger"
        aria-label={`Delete ${env.name}`}
        title="Delete"
      >
        <FiTrash2 className="h-4 w-4" />
      </button>
    </>
  );
}

function EnvironmentModal({
  title,
  submitLabel,
  initialName = '',
  initialKind = 'development',
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initialName?: string;
  initialKind?: EnvironmentKind;
  onClose: () => void;
  onSubmit: (name: string, kind: EnvironmentKind) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState<EnvironmentKind>(initialKind);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(name.trim(), kind);
      onClose();
    } catch (cause) {
      setError(isUniqueViolation(cause) ? 'An environment with that name already exists.' : messageFor(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button form="env-form" type="submit" loading={saving} disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="env-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Field label="Name" htmlFor="env-name">
          <Input
            id="env-name"
            value={name}
            maxLength={60}
            placeholder="Development"
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Type" htmlFor="env-kind">
          <Select
            id="env-kind"
            value={kind}
            onChange={(event) => setKind((event.target as HTMLSelectElement).value as EnvironmentKind)}
          >
            {ENVIRONMENTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}
