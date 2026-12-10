import { useUser } from '@clerk/clerk-react';
import { useState } from 'react';
import { FiEdit2, FiFolder, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useSupabase } from '../auth/SupabaseProvider';
import { createProject, deleteProject, listProjects, renameProject, type ProjectRow } from '../data/api';
import { useAsync } from '../hooks/useAsync';
import { isUniqueViolation, messageFor } from '../lib/errors';
import { Button, Card, EmptyState, ErrorState, Input, Label, Modal, PageHeader, Skeleton, Textarea } from '../components/ui';

export function ProjectsPage() {
  const supabase = useSupabase();
  const { user } = useUser();
  const userId = user?.id ?? '';
  const state = useAsync(() => listProjects(supabase), [supabase]);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ProjectRow | null>(null);
  const [deleting, setDeleting] = useState<ProjectRow | null>(null);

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
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : state.data && state.data.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {state.data.map((project) => (
            <Card key={project.id} className="flex flex-col justify-between p-5">
              <div>
                <Link
                  to={`/app/projects/${project.id}`}
                  className="text-base font-semibold hover:text-indigo-600 dark:hover:text-indigo-400"
                >
                  {project.name}
                </Link>
                <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
                  {project.description || 'No description'}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  Created {new Date(project.created_at).toLocaleDateString()}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setRenaming(project)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    aria-label={`Rename ${project.name}`}
                  >
                    <FiEdit2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(project)}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    aria-label={`Delete ${project.name}`}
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
          icon={<FiFolder className="h-8 w-8" />}
          title="No projects yet"
          description="Create a project for an application, then add environments such as development and production."
          action={<Button onClick={() => setCreating(true)}>Create project</Button>}
        />
      )}

      <ProjectFormModal
        open={creating}
        title="New project"
        onClose={() => setCreating(false)}
        onSubmit={async (name, description) => {
          await createProject(supabase, userId, name, description || null);
          state.reload();
        }}
      />

      <ProjectFormModal
        open={renaming !== null}
        title="Rename project"
        initialName={renaming?.name}
        initialDescription={renaming?.description ?? ''}
        onClose={() => setRenaming(null)}
        onSubmit={async (name) => {
          if (renaming) await renameProject(supabase, renaming.id, name);
          state.reload();
        }}
      />

      <Modal
        open={deleting !== null}
        title="Delete project"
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
                await deleteProject(supabase, deleting.id);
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
          Delete <strong>{deleting?.name}</strong> and its environments? This cannot be undone in the app. Values stay
          encrypted and are removed with the project.
        </p>
      </Modal>
    </div>
  );
}

function ProjectFormModal({
  open,
  title,
  initialName = '',
  initialDescription = '',
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initialName?: string;
  initialDescription?: string;
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState(0);

  // Reset fields when the modal opens with a different record.
  if (open && key === 0 && (initialName || initialDescription)) {
    setName(initialName);
    setDescription(initialDescription);
    setKey(1);
  }

  const close = () => {
    setName('');
    setDescription('');
    setError(null);
    setKey(0);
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
                await onSubmit(name, description);
                close();
              } catch (cause) {
                setError(isUniqueViolation(cause) ? 'A project with that name already exists.' : messageFor(cause));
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
          <Label htmlFor="project-name">Name</Label>
          <Input
            id="project-name"
            value={name}
            maxLength={80}
            placeholder="My Application"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="project-description">Description (optional)</Label>
          <Textarea
            id="project-description"
            value={description}
            maxLength={300}
            rows={3}
            placeholder="What this project is for"
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}
      </div>
    </Modal>
  );
}
