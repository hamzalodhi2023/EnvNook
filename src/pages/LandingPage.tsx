import { SignedIn, SignedOut, UserButton } from '@clerk/clerk-react';
import { FiArrowRight, FiCloud, FiCode, FiKey, FiLock, FiShield } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useTheme } from '../lib/theme';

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
    title: 'One source for every environment',
    body: 'Keep development, staging and production separate, with an encrypted version history.',
  },
  {
    icon: FiCode,
    title: 'Works with your terminal',
    body: 'Install the CLI, run envnook pull, and start your app with the right values.',
  },
  {
    icon: FiShield,
    title: 'Ownership enforced in the database',
    body: 'Clerk identity plus Postgres row level security. No user can read another user’s rows.',
  },
  {
    icon: FiArrowRight,
    title: 'Free to start',
    body: 'Built on free tiers. No card, no paid add-ons, no hidden billing.',
  },
];

export function LandingPage() {
  const { theme, toggle } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            EN
          </span>
          <span className="text-base font-semibold tracking-tight">EnvNook</span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggle}
            className="rounded-lg px-2 py-2 text-sm text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <SignedOut>
            <Link
              to="/sign-in"
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              Sign in
            </Link>
            <Link
              to="/sign-up"
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Get started
            </Link>
          </SignedOut>
          <SignedIn>
            <Link
              to="/app"
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Dashboard
            </Link>
            <UserButton afterSignOutUrl="/" />
          </SignedIn>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <section className="py-16 sm:py-24">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300">
            <FiLock className="h-3.5 w-3.5" /> Client-side encryption
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Environment variables, encrypted before they leave your machine.
          </h1>
          <p className="mt-5 max-w-2xl text-base text-slate-600 dark:text-slate-400 sm:text-lg">
            EnvNook keeps your .env files in sync across projects and machines. The database holds ciphertext. The
            keys stay with you and your CLI.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/sign-up"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Create an account <FiArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/app/cli"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-white dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              Read the CLI guide
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <feature.icon className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden />
              <h2 className="mt-3 text-sm font-semibold">{feature.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{feature.body}</p>
            </div>
          ))}
        </section>

        <section className="mt-16 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/60">
          <h2 className="text-lg font-semibold">How the key works</h2>
          <div className="mt-4 grid gap-4 text-sm text-slate-600 dark:text-slate-400 sm:grid-cols-3">
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-200">1. Unlock</p>
              <p className="mt-1">Your passphrase derives a key with Argon2id. It never leaves the device.</p>
            </div>
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-200">2. Encrypt</p>
              <p className="mt-1">Each environment has its own AES-256-GCM key, wrapped by your vault key.</p>
            </div>
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-200">3. Sync</p>
              <p className="mt-1">Only ciphertext is uploaded. The recovery key restores access on a new machine.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-500">
        EnvNook runs on free tiers. No analytics, no tracking scripts.
      </footer>
    </div>
  );
}
