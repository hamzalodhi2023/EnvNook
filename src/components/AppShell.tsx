import { useClerk, useUser } from '@clerk/react';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  FiBookOpen,
  FiChevronDown,
  FiGrid,
  FiLogOut,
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
import { Brand } from './Brand';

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
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (!user) return;
    const name = user.fullName ?? user.username ?? user.primaryEmailAddress?.emailAddress ?? '';
    bootstrapProfile(supabase, name).catch(() => {
      // The dashboard still works if this fails; the security page reports it.
    });
  }, [supabase, user]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-canvas">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Brand to="/app" />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md p-1.5 text-ink-faint hover:bg-surface-muted hover:text-ink lg:hidden"
            aria-label="Close navigation"
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-soft text-brand-ink'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                }`
              }
            >
              <item.icon className="h-[17px] w-[17px]" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line px-5 py-4">
          <p className="text-xs leading-relaxed text-ink-faint">
            Values are encrypted on your device. The server stores ciphertext only.
          </p>
        </div>
      </aside>

      {open ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-[#04070d]/50 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="-ml-1 rounded-lg p-2 text-ink-muted hover:bg-surface-muted hover:text-ink lg:hidden"
              aria-label="Open navigation"
            >
              <FiMenu className="h-5 w-5" />
            </button>
            <span className="hidden truncate text-sm text-ink-muted sm:block">
              {user?.primaryEmailAddress?.emailAddress ?? 'Signed in'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
    >
      {theme === 'dark' ? <FiSun className="h-4 w-4" /> : <FiMoon className="h-4 w-4" />}
    </button>
  );
}

function initials(name: string | null, email: string | null): string {
  const source = (name ?? '').trim() || (email ?? '').trim();
  if (!source) return '?';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? '?').concat(parts[1]?.[0] ?? '').toUpperCase();
}

export function UserMenu() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const name = user?.fullName ?? user?.username ?? null;
  const email = user?.primaryEmailAddress?.emailAddress ?? null;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-9 items-center gap-2 rounded-lg pl-1 pr-2 text-ink transition-colors hover:bg-surface-muted"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-ink">
          {initials(name, email)}
        </span>
        <FiChevronDown className={`h-3.5 w-3.5 text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-lg shadow-black/10"
        >
          <div className="border-b border-line px-3.5 py-3">
            <p className="truncate text-sm font-medium text-ink">{name ?? 'Signed in'}</p>
            <p className="truncate text-xs text-ink-muted">{email ?? 'No email on this account'}</p>
          </div>
          <div className="p-1">
            <MenuLink to="/app/account" icon={<FiUser className="h-4 w-4" />} onNavigate={() => setOpen(false)}>
              Account
            </MenuLink>
            <MenuLink to="/app/security" icon={<FiShield className="h-4 w-4" />} onNavigate={() => setOpen(false)}>
              Security
            </MenuLink>
          </div>
          <div className="border-t border-line p-1">
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await signOut({ redirectUrl: '/' });
                } finally {
                  setBusy(false);
                }
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-60"
            >
              <FiLogOut className="h-4 w-4" aria-hidden />
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({
  to,
  icon,
  children,
  onNavigate,
}: {
  to: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  onNavigate: () => void;
}) {
  return (
    <NavLink
      to={to}
      role="menuitem"
      onClick={onNavigate}
      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
    >
      <span className="text-ink-faint">{icon}</span>
      {children}
    </NavLink>
  );
}
