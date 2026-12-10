import { Link } from 'react-router-dom';
import { Brand } from '../components/Brand';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center">
      <div className="mb-8">
        <Brand />
      </div>
      <p className="text-xs font-semibold uppercase tracking-widest text-ink-faint">Error 404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">This page does not exist</h1>
      <p className="mt-2 max-w-sm text-sm text-ink-muted">
        The link may be old, or the project may have been deleted.
      </p>
      <div className="mt-6 flex gap-2">
        <Link
          to="/app"
          className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-hover"
        >
          Open dashboard
        </Link>
        <Link
          to="/"
          className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}
