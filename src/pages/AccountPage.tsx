import { useClerk, useUser } from '@clerk/clerk-react';
import { useState } from 'react';
import { FiLogOut, FiMoon, FiSettings, FiSun } from 'react-icons/fi';
import { useTheme } from '../lib/theme';
import { Badge, Button, Card, PageHeader } from '../components/ui';

export function AccountPage() {
  const { user } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { theme, toggle } = useTheme();
  const [busy, setBusy] = useState(false);

  const email = user?.primaryEmailAddress?.emailAddress ?? '—';
  const name = user?.fullName || user?.username || '—';

  return (
    <div>
      <PageHeader title="Account" description="Your identity and session." />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold">Profile</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Name</dt>
              <dd className="font-medium">{name}</dd>
            </div>
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Email</dt>
              <dd className="font-medium">{email}</dd>
            </div>
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Account id</dt>
              <dd className="font-mono text-xs">{user?.id ?? '—'}</dd>
            </div>
            <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Sign-in method</dt>
              <dd className="flex flex-wrap gap-1">
                {user?.externalAccounts.length
                  ? user.externalAccounts.map((account) => (
                      <Badge key={account.id}>{account.provider.replace('oauth_', '')}</Badge>
                    ))
                  : <Badge>email</Badge>}
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => openUserProfile()}>
              <FiSettings className="h-4 w-4" /> Manage account
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await signOut({ redirectUrl: '/' });
              }}
            >
              <FiLogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            The theme is stored in this browser only.
          </p>
          <Button variant="secondary" className="mt-3" onClick={toggle}>
            {theme === 'dark' ? <FiSun className="h-4 w-4" /> : <FiMoon className="h-4 w-4" />}
            {theme === 'dark' ? 'Switch to light' : 'Switch to dark'}
          </Button>
        </Card>
      </div>
    </div>
  );
}
