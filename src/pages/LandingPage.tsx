import { useAuth } from '@clerk/react';
import { FiArrowRight, FiCloud, FiCode, FiKey, FiLock, FiShield } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { ThemeToggle } from '../components/AppShell';

const FEATURES = [
  {
    icon: FiLock,
    title: 'Encrypted before upload',
    body: 'AES-256-GCM runs in your browser and in the CLI. Supabase stores ciphertext only.',
  },
  {
    icon: FiKey,
    title: 'Keys stay with you',
    body: 'Your passphrase is never sent. A recovery key gets you back in if you forget it.',
  },
  {
    icon: FiCloud,
    title: 'Every environment in one place',
    body: 'Keep development, staging and production apart, with an encrypted version history.',
  },
  {
    icon: FiCode,
    title: 'Built for the terminal',
    body: 'Install the CLI, run envnook pull, and start your app with the right values.',
  },
  {
    icon: FiShield,
    title: 'Ownership enforced in the database',
    body: 'Your sign-in identity plus Postgres row level security. No user can read another user’s rows.',
  },
  {
    icon: FiArrowRight,
    title: 'Free to start',
    body: 'Runs on free tiers. No card, no paid add-ons, no hidden billing.',
  },
];

export function LandingPage() {
  const { isLoaded, isSignedIn } = useAuth();
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Brand />
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle />
            {isLoaded && !isSignedIn && (
              <>
              <Link
                to="/sign-in"
                className="rounded-lg px-3 py-2 text-sm font-medium text-ink-muted transition-colors hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                to="/sign-up"
                className="rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
              >
                Get started
              </Link>
              </>
            )}
            {isLoaded && isSignedIn && (
              <Link
                to="/app"
                className="rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
              >
                Open dashboard
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Client-side encryption
          </p>
          <h1 className="mt-5 max-w-3xl text-3xl font-semibold leading-[1.15] tracking-tight text-ink sm:text-5xl">
            Environment variables, encrypted before they leave your machine.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-muted">
            EnvNook keeps your .env files in sync across projects and machines. The database holds ciphertext. The
            keys stay with you and your CLI.
          </p>
          <div className="mt-8 flex flex-col gap-2 sm:flex-row">
            <Link
              to="/sign-up"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Create an account <FiArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/sign-in"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              I already have an account
            </Link>
          </div>
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-px bg-line px-0 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="bg-surface p-6">
                <feature.icon className="h-5 w-5 text-brand-ink" aria-hidden />
                <h2 className="mt-3 text-sm font-semibold text-ink">{feature.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-lg font-semibold tracking-tight text-ink">How the key works</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              ['1. Unlock', 'Your passphrase derives a key with Argon2id. It never leaves the device.'],
              ['2. Encrypt', 'Each environment has its own AES-256-GCM key, wrapped by your vault key.'],
              ['3. Sync', 'Only ciphertext is uploaded. The recovery key restores access on a new machine.'],
            ].map(([title, body]) => (
              <div key={title} className="rounded-xl border border-line bg-surface p-5">
                <p className="text-sm font-semibold text-ink">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>EnvNook</span>
          <span>No analytics, no tracking scripts.</span>
        </div>
      </footer>
    </div>
  );
}
