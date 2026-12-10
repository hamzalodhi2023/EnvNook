import { UserButton, useUser } from '@clerk/clerk-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  FiBookOpen,
  FiGrid,
  FiMenu,
  FiMoon,
  FiShield,
  FiSun,
  FiTerminal,
  FiUser,
  FiX,
} from 'react-icons/fi';
import { useTheme } from '../lib/theme';
import { useSupabase } from '../auth/SupabaseProvider';
import { bootstrapProfile } from '../data/api';

const NAV = [
  { to: '/app', label: 'Overview', icon: FiGrid, end: true },
  { to: '/app/projects', label: 'Projects', icon: FiBookOpen, end: false },
  { to: '/app/cli', label: 'CLI', icon: FiTerminal, end: false },
  { to: '/app/security', label: 'Security', icon: FiShield, end: false },
  { to: '/app/account', label: 'Account', icon: FiUser, end: false },
];

export function AppShell() {
  const { user } = useUser();
  const supabase = useSupabase();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    const name = user.fullName ?? user.username ?? user.primaryEmailAddress?.emailAddress ?? '';
    bootstrapProfile(supabase, name).catch(() => {
      // The dashboard still works if this fails; the security page reports it.
    });
  }, [supabase, user]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200 bg-white transition-transform dark:border-slate-800 dark:bg-slate-900 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <NavLink to="/app" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              EN
            </span>
            <span className="text-base font-semibold tracking-tight">EnvNook</span>
          </NavLink>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md p-1 text-slate-500 lg:hidden"
            aria-label="Close menu"
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <nav className="mt-2 space-y-1 px-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`
              }
            >
              <item.icon className="h-4 w-4" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="absolute inset-x-0 bottom-0 border-t border-slate-200 p-4 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-500">
            Values are encrypted before upload. The server never sees them.
          </p>
        </div>
      </aside>

      {open ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/80 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open menu"
            >
              <FiMenu className="h-5 w-5" />
            </button>
            <span className="hidden text-sm text-slate-500 dark:text-slate-400 sm:block">
              {user?.primaryEmailAddress?.emailAddress ?? user?.fullName ?? 'Signed in'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <FiSun className="h-4 w-4" /> : <FiMoon className="h-4 w-4" />}
            </button>
            <UserButton afterSignOutUrl="/" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
