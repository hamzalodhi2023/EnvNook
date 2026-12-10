import { useClerk, useUser } from '@clerk/react';
import { useEffect, useState, type FormEvent } from 'react';
import { FiLogOut, FiMonitor, FiShield } from 'react-icons/fi';
import { useTheme } from '../lib/theme';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, SectionTitle, Skeleton } from '../components/ui';

type SessionRow = {
  id: string;
  browser: string;
  device: string;
  location: string;
  lastActive: string;
  current: boolean;
};

function describe(session: {
  id: string;
  latestActivity?: {
    browserName?: string | null;
    deviceType?: string | null;
    city?: string | null;
    country?: string | null;
    browserVersion?: string | null;
  } | null;
}): SessionRow {
  const activity = session.latestActivity ?? {};
  return {
    id: session.id,
    browser: [activity.browserName, activity.browserVersion].filter(Boolean).join(' ') || 'Unknown browser',
    device: activity.deviceType ?? 'Unknown device',
    location: [activity.city, activity.country].filter(Boolean).join(', ') || 'Unknown location',
    lastActive: 'Active',
    current: false,
  };
}

export function AccountPage() {
  const { user, isLoaded } = useUser();
  const clerk = useClerk();
  const { theme, toggle } = useTheme();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [profileState, setProfileState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordState, setPasswordState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName ?? '');
      setLastName(user.lastName ?? '');
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    user
      .getSessions()
      .then((list) => {
        if (cancelled) return;
        setSessions(
          list.map((session) => ({
            ...describe(session as never),
            current: session.id === clerk.session?.id,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setSessionsError('Could not load your sessions.');
      });
    return () => {
      cancelled = true;
    };
  }, [user, clerk.session?.id]);

  if (!isLoaded || !user) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const email = user.primaryEmailAddress?.emailAddress ?? '—';
  const displayName = user.fullName || user.username || email;

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileError(null);
    setProfileState('saving');
    try {
      await user.update({ firstName: firstName.trim(), lastName: lastName.trim() });
      setProfileState('saved');
      setTimeout(() => setProfileState('idle'), 2500);
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : 'Could not save your name.');
      setProfileState('idle');
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords do not match.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Use at least 8 characters for the new password.');
      return;
    }
    setPasswordState('saving');
    try {
      await user.updatePassword({
        currentPassword,
        newPassword,
        signOutOfOtherSessions: true,
      });
      setPasswordState('saved');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordState('idle'), 2500);
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'Could not change the password.');
      setPasswordState('idle');
    }
  };

  const revokeOthers = async () => {
    setRevoking(true);
    setSessionsError(null);
    try {
      const list = await user.getSessions();
      for (const session of list) {
        if (session.id !== clerk.session?.id) await session.revoke();
      }
      const remaining = await user.getSessions();
      setSessions(
        remaining.map((session) => ({
          ...describe(session as never),
          current: session.id === clerk.session?.id,
        })),
      );
    } catch {
      setSessionsError('Could not revoke the other sessions.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div>
      <PageHeader title="Account" description="Your identity, password and active sessions." />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <SectionTitle>Profile</SectionTitle>
            <form onSubmit={saveProfile} className="space-y-4">
              {profileError ? <Alert tone="danger">{profileError}</Alert> : null}
              {profileState === 'saved' ? <Alert tone="success">Name saved.</Alert> : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="First name" htmlFor="first-name">
                  <Input
                    id="first-name"
                    value={firstName}
                    autoComplete="given-name"
                    onChange={(event) => setFirstName(event.target.value)}
                  />
                </Field>
                <Field label="Last name" htmlFor="last-name">
                  <Input
                    id="last-name"
                    value={lastName}
                    autoComplete="family-name"
                    onChange={(event) => setLastName(event.target.value)}
                  />
                </Field>
              </div>

              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ink">Email address</p>
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-muted px-3 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{email}</span>
                  {user.primaryEmailAddress?.verification?.status === 'verified' ? (
                    <Badge tone="success">Verified</Badge>
                  ) : (
                    <Badge tone="warning">Not verified</Badge>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-ink-faint">
                  Changing the email address is not available in this build.
                </p>
              </div>

              <Button type="submit" loading={profileState === 'saving'} size="sm">
                Save changes
              </Button>
            </form>
          </Card>

          <Card className="p-5">
            <SectionTitle>Password</SectionTitle>
            {user.passwordEnabled ? (
              <form onSubmit={savePassword} className="space-y-4">
                {passwordError ? <Alert tone="danger">{passwordError}</Alert> : null}
                {passwordState === 'saved' ? (
                  <Alert tone="success">Password changed. Other sessions were signed out.</Alert>
                ) : null}

                <Field label="Current password" htmlFor="current-password">
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
                    <Input
                      id="new-password"
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </Field>
                  <Field
                    label="Confirm new password"
                    htmlFor="confirm-new-password"
                    error={confirmPassword && confirmPassword !== newPassword ? 'The passwords do not match.' : null}
                  >
                    <Input
                      id="confirm-new-password"
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </Field>
                </div>
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  loading={passwordState === 'saving'}
                  disabled={!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword}
                >
                  Change password
                </Button>
              </form>
            ) : (
              <p className="text-sm text-ink-muted">
                This account signs in with a social provider. Set a password from the provider, or keep using
                Google or GitHub.
              </p>
            )}
          </Card>

          <Card className="p-5">
            <SectionTitle
              action={
                <Button variant="ghost" size="sm" onClick={revokeOthers} loading={revoking} disabled={!sessions}>
                  Sign out other sessions
                </Button>
              }
            >
              Active sessions
            </SectionTitle>

            {sessionsError ? <Alert tone="danger">{sessionsError}</Alert> : null}
            {!sessions && !sessionsError ? <Skeleton className="h-24" /> : null}

            {sessions && sessions.length === 0 ? (
              <p className="text-sm text-ink-muted">No active sessions.</p>
            ) : null}

            {sessions && sessions.length > 0 ? (
              <ul className="divide-y divide-line">
                {sessions.map((session) => (
                  <li key={session.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-faint">
                      <FiMonitor className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{session.browser}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {session.device} · {session.location}
                      </p>
                    </div>
                    {session.current ? <Badge tone="success">This device</Badge> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <SectionTitle>Sign-in methods</SectionTitle>
            <ul className="space-y-2">
              {user.passwordEnabled ? (
                <li className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                  <span className="text-sm text-ink">Email and password</span>
                  <Badge tone="success">Enabled</Badge>
                </li>
              ) : null}
              {user.externalAccounts.map((account) => (
                <li key={account.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                  <span className="truncate text-sm capitalize text-ink">
                    {account.provider.replace('oauth_', '')}
                  </span>
                  <Badge tone="success">Connected</Badge>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-faint">
              Connected providers are managed at the provider. Disconnecting happens there.
            </p>
          </Card>

          <Card className="p-5">
            <SectionTitle>Appearance</SectionTitle>
            <p className="text-sm text-ink-muted">The theme is stored in this browser.</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={toggle}>
              {theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            </Button>
          </Card>

          <Card className="p-5">
            <SectionTitle>Security</SectionTitle>
            <p className="flex items-start gap-2 text-sm text-ink-muted">
              <FiShield className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
              Your vault passphrase is separate from this account password. It is never sent to a server.
            </p>
          </Card>

          <Card className="p-5">
            <SectionTitle>Account</SectionTitle>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Name</dt>
                <dd className="truncate text-right font-medium text-ink">{displayName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Account id</dt>
                <dd className="truncate text-right font-mono text-xs text-ink-muted">{user.id}</dd>
              </div>
            </dl>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4 w-full"
              onClick={() => clerk.signOut({ redirectUrl: '/' })}
            >
              <FiLogOut className="h-4 w-4" /> Sign out
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
