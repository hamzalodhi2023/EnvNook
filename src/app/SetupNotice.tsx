import { FiAlertTriangle } from 'react-icons/fi';
import { LogoMark } from '../components/Brand';

/** Shown when required public environment variables are missing. No fake data. */
export function SetupNotice({ missing }: { missing: string[] }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-sm sm:p-7">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="text-[15px] font-semibold tracking-tight text-ink">EnvNook</span>
        </div>

        <div className="mt-6 flex items-start gap-2.5">
          <FiAlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <h1 className="text-base font-semibold text-ink">Configuration required</h1>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              EnvNook cannot start without its public configuration. Create{' '}
              <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink">.env.local</code>{' '}
              from{' '}
              <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink">.env.example</code>{' '}
              and add these values.
            </p>
          </div>
        </div>

        <ul className="mt-4 space-y-1.5">
          {missing.map((name) => (
            <li
              key={name}
              className="rounded-lg border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink-muted"
            >
              {name}
            </li>
          ))}
        </ul>

        <p className="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
          These values are public. Never put a Clerk secret key or the Supabase service role key in the browser
          environment. Restart the dev server after you change the file.
        </p>
      </div>
    </div>
  );
}
