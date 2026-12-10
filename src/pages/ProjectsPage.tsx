import { useUser } from '@clerk/react';
import { useEffect, useState, type FormEvent } from 'react';
import { FiEdit2, FiFolder, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useSupabase } from '../auth/SupabaseProvider';
import { createProject, deleteProject, listProjects, renameProject, type ProjectRow } from '../data/api';
import { useAsync } from '../hooks/useAsync';
import { isUniqueViolation, messageFor } from '../lib/errors';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
} from '../components/ui';

export function ProjectsPage() {
  const supabase = useSupabase();
  const { user } = useUser();
  const userId = user?.id ?? '';
  const state = useAsync(() => listProjects(supabase), [supabase]);

  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ProjectRow | null>(null);
  const [deleting, setDeleting] = useState<ProjectRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Each project holds one or more environments."
        actions={
          <Button onClick={() => setCreating(true)}>
            <FiPlus className="h-4 w-4" /> New project
          </Button>
        }
      />

      {state.error ? <ErrorState message={state.error} onRetry={state.reload} /> : null}

      {state.loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : state.data && state.data.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {state.data.map((project) => (
            <Card key={project.id} className="flex flex-col justify-between p-5">
              <div className="min-w-0">
                <Link
                  to={`/app/projects/${project.id}`}
                  className="block truncate text-[15px] font-semibold text-ink hover:text-brand-ink"
                >
                  {project.name}
                </Link>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-muted">
                  {project.description || 'No description'}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                <span className="truncate text-xs text-ink-faint">
                  Created {new Date(project.created_at).toLocaleDateString()}
                </span>
                <div className="flex shrink-0 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setRenaming(project)}
                    className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-surface-muted hover:text-ink"
                    aria-label={`Rename ${project.name}`}
                    title="Rename"
                  >
                    <FiEdit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(project)}
                    className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-danger-soft hover:text-danger"
                    aria-label={`Delete ${project.name}`}
                    title="Delete"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<FiFolder className="h-7 w-7" />}
          title="No projects yet"
          description="Create a project for an application, then add environments such as development and production."
          action={<Button onClick={() => setCreating(true)}>Create project</Button>}
        />
      )}

      {creating ? (
        <ProjectModal
          key="create"
          title="New project"
          submitLabel="Create project"
          onClose={() => setCreating(false)}
          onSubmit={async (name, description) => {
            await createProject(supabase, userId, name, description || null);
            state.reload();
          }}
        />
      ) : null}

      {renaming ? (
        <ProjectModal
          key={renaming.id}
          title="Rename project"
          submitLabel="Save changes"
          initialName={renaming.name}
          initialDescription={renaming.description ?? ''}
          onClose={() => setRenaming(null)}
          onSubmit={async (name) => {
            await renameProject(supabase, renaming.id, name);
            state.reload();
          }}
        />
      ) : null}

      <Modal
        open={deleting !== null}
        title="Delete project"
        description={`Delete ${deleting?.name ?? 'this project'} and its environments? This cannot be undone here.`}
        onClose={() => {
          setDeleting(null);
          setDeleteError(null);
        }}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteBusy}
              onClick={async () => {
                if (!deleting) return;
                setDeleteBusy(true);
                setDeleteError(null);
                try {
                  await deleteProject(supabase, deleting.id);
                  setDeleting(null);
                  state.reload();
                } catch (cause) {
                  setDeleteError(messageFor(cause));
                } finally {
                  setDeleteBusy(false);
                }
              }}
            >
              Delete project
            </Button>
          </>
        }
      >
        {deleteError ? <p className="text-sm text-danger">{deleteError}</p> : null}
        <p className="text-sm text-ink-muted">
          Values stay encrypted and are removed with the project. The CLI keeps its local .env file.
        </p>
      </Modal>
    </div>
  );
}

function ProjectModal({
  title,
  submitLabel,
  initialName = '',
  initialDescription = '',
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initialName?: string;
  initialDescription?: string;
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(name.trim(), description);
      onClose();
    } catch (cause) {
      setError(isUniqueViolation(cause) ? 'A project with that name already exists.' : messageFor(cause));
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
          <Button form="project-form" type="submit" loading={saving} disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Field label="Name" htmlFor="project-name">
          <Input
            id="project-name"
            value={name}
            maxLength={80}
            placeholder="My Application"
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Description" hint="Optional. Up to 300 characters." htmlFor="project-description">
          <Textarea
            id="project-description"
            value={description}
            maxLength={300}
            rows={3}
            placeholder="What this project is for"
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
