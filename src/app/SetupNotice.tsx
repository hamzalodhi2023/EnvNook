import { FiAlertTriangle } from 'react-icons/fi';

/** Shown when required public environment variables are missing. No fake data. */
export function SetupNotice({ missing }: { missing: string[] }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-2xl border border-amber-300 bg-white p-6 dark:border-amber-900 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
          <FiAlertTriangle className="h-5 w-5" />
          <h1 className="text-lg font-semibold">Configuration required</h1>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          EnvNook cannot start without its public configuration. Create
          <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-slate-800">.env.local</code>
          from <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-slate-800">.env.example</code>.
        </p>
        <ul className="mt-4 space-y-1.5 text-sm">
          {missing.map((name) => (
            <li key={name} className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs dark:bg-slate-800">
              {name}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          These values are public. Never put a Clerk secret key or the Supabase service role key in the browser
          environment.
        </p>
      </div>
    </div>
  );
}
