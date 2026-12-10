import { AuthenticateWithRedirectCallback, useAuth } from '@clerk/react';
import { useSignIn, useSignUp } from '@clerk/react/legacy';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FiArrowLeft, FiCheck, FiEye, FiEyeOff } from 'react-icons/fi';
import { FcGoogle } from 'react-icons/fc';
import { FaGithub } from 'react-icons/fa6';
import { Link, Navigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { Alert, Button, Field, Input } from '../components/ui';
import { useTheme } from '../lib/theme';

type OAuthStrategy = 'oauth_google' | 'oauth_github';

function clerkMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'errors' in error) {
    const errors = (error as { errors?: Array<{ message?: string; longMessage?: string; code?: string }> }).errors;
    if (errors && errors.length > 0) {
      return errors[0].longMessage ?? errors[0].message ?? 'That did not work. Try again.';
    }
  }
  return error instanceof Error ? error.message : 'That did not work. Try again.';
}

function clerkCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'errors' in error) {
    const errors = (error as { errors?: Array<{ code?: string }> }).errors;
    return errors?.[0]?.code ?? null;
  }
  return null;
}

/* ----------------------------------------------------------------- shell -- */

const POINTS = [
  'AES-256-GCM on your device, before upload',
  'Your passphrase never leaves the browser',
  'A recovery key you keep offline',
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1fr_1.05fr]">
      <aside className="hidden flex-col justify-between border-r border-line bg-surface p-10 lg:flex xl:p-14">
        <Brand />
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-ink">
            Secrets that stay secret, even from us.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            EnvNook stores your environment variables as ciphertext and syncs them to your terminal.
          </p>
          <ul className="mt-8 space-y-3">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-sm text-ink-muted">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                  <FiCheck className="h-3 w-3" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-ink-faint">Free to start. No credit card.</p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto">
            <ThemeToggleLink />
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[380px]">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
            <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-sm text-ink-muted">{footer}</div> : null}
          </div>
        </div>
        <p className="hidden justify-center text-xs text-ink-faint lg:flex">EnvNook keeps values encrypted end to end.</p>
      </main>
    </div>
  );
}

function ThemeToggleLink() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
    >
      {theme === 'dark' ? 'Light theme' : 'Dark theme'}
    </button>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className="pr-10"
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-md text-ink-faint hover:bg-surface-muted hover:text-ink"
      >
        {visible ? <FiEyeOff className="h-4 w-4" /> : <FiEye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function OAuthButtons({
  onSelect,
  disabled,
  busy,
}: {
  onSelect: (strategy: OAuthStrategy) => void;
  disabled: boolean;
  busy: OAuthStrategy | null;
}) {
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="secondary"
        className="w-full justify-start px-3"
        disabled={disabled}
        loading={busy === 'oauth_google'}
        onClick={() => onSelect('oauth_google')}
      >
        <FcGoogle className="h-[18px] w-[18px]" aria-hidden />
        <span className="flex-1 text-center">Continue with Google</span>
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="w-full justify-start px-3"
        disabled={disabled}
        loading={busy === 'oauth_github'}
        onClick={() => onSelect('oauth_github')}
      >
        <FaGithub className="h-[17px] w-[17px]" aria-hidden />
        <span className="flex-1 text-center">Continue with GitHub</span>
      </Button>
    </div>
  );
}

function Divider() {
  return (
    <div className="my-5 flex items-center gap-3">
      <span className="h-px flex-1 bg-line" />
      <span className="text-[11px] uppercase tracking-wide text-ink-faint">or</span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/* --------------------------------------------------------------- sign in -- */

export function SignInPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, setActive } = useSignIn();
  const { signUp } = useSignUp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthStrategy | null>(null);

  if (isLoaded && isSignedIn) return <Navigate to="/app" replace />;

  const startOAuth = async (strategy: OAuthStrategy) => {
    if (!signIn || !signUp) return;
    setError(null);
    setOauthBusy(strategy);
    try {
      await signIn.authenticateWithRedirect({
        strategy,
        redirectUrl: '/sso-callback',
        redirectUrlComplete: '/app',
      });
    } catch (cause) {
      const code = clerkCode(cause);
      if (code === 'external_account_not_found' || code === 'identifier_not_found') {
        try {
          await signUp.authenticateWithRedirect({
            strategy,
            redirectUrl: '/sso-callback',
            redirectUrlComplete: '/app',
          });
          return;
        } catch (transferCause) {
          setError(clerkMessage(transferCause));
        }
      } else {
        setError(clerkMessage(cause));
      }
      setOauthBusy(null);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!signIn) return;
    setError(null);
    setWorking(true);
    try {
      const attempt = await signIn.create({ identifier: email.trim(), password });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return;
      }
      if (attempt.status === 'needs_second_factor') {
        setError('This account needs a second factor. Two-factor authentication is not available on this plan.');
        return;
      }
      setError('That sign-in is not finished. Check your email and try again.');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Welcome back. Unlock your projects and environments."
      footer={
        <span>
          New to EnvNook?{' '}
          <Link to="/sign-up" className="font-medium text-brand-ink hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      <OAuthButtons onSelect={startOAuth} disabled={!isLoaded || working || oauthBusy !== null} busy={oauthBusy} />
      <Divider />

      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Field label="Email address" htmlFor="email">
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            required
            aria-invalid={Boolean(error) || undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <label htmlFor="password" className="text-[13px] font-medium text-ink">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-brand-ink hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            value={password}
            autoComplete="current-password"
            onChange={setPassword}
            invalid={Boolean(error)}
          />
        </div>

        <Button type="submit" className="w-full" loading={working} disabled={!email || !password}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}

/* --------------------------------------------------------------- sign up -- */

export function SignUpPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signUp, setActive } = useSignUp();
  const { signIn } = useSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'form' | 'verify'>('form');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthStrategy | null>(null);

  if (isLoaded && isSignedIn) return <Navigate to="/app" replace />;

  const startOAuth = async (strategy: OAuthStrategy) => {
    if (!signUp || !signIn) return;
    setError(null);
    setOauthBusy(strategy);
    setWorking(true);
    try {
      await signUp.authenticateWithRedirect({
        strategy,
        redirectUrl: '/sso-callback',
        redirectUrlComplete: '/app',
      });
    } catch (cause) {
      const code2 = clerkCode(cause);
      if (code2 === 'external_account_exists' || code2 === 'form_identifier_exists') {
        try {
          await signIn.authenticateWithRedirect({
            strategy,
            redirectUrl: '/sso-callback',
            redirectUrlComplete: '/app',
          });
          return;
        } catch (signInCause) {
          setError(clerkMessage(signInCause));
        }
      } else {
        setError(clerkMessage(cause));
      }
      setWorking(false);
      setOauthBusy(null);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!signUp) return;
    setError(null);

    if (password !== confirm) {
      setError('The passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }

    setWorking(true);
    try {
      const attempt = await signUp.create({ emailAddress: email.trim(), password });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return;
      }
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setStage('verify');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  const verify = async (event: FormEvent) => {
    event.preventDefault();
    if (!signUp) return;
    setError(null);
    setWorking(true);
    try {
      const attempt = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return;
      }
      setError('That code did not work. Check the newest email and try again.');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  if (stage === 'verify') {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a six-digit code to ${email}.`}
        footer={
          <button
            type="button"
            onClick={() => {
              setStage('form');
              setCode('');
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 font-medium text-brand-ink hover:underline"
          >
            <FiArrowLeft className="h-3.5 w-3.5" /> Use a different email
          </button>
        }
      >
        <form onSubmit={verify} className="space-y-4" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Verification code" htmlFor="code">
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              maxLength={6}
              className="text-center font-mono text-lg tracking-[0.35em]"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Button type="submit" className="w-full" loading={working} disabled={code.length !== 6}>
            Verify and continue
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start with one project. Add environments when you need them."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/sign-in" className="font-medium text-brand-ink hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      <OAuthButtons onSelect={startOAuth} disabled={!isLoaded || working || oauthBusy !== null} busy={oauthBusy} />
      <Divider />

      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        <Field label="Email address" htmlFor="signup-email">
          <Input
            id="signup-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            required
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label="Password" htmlFor="signup-password" hint="At least 8 characters.">
          <PasswordInput
            id="signup-password"
            value={password}
            autoComplete="new-password"
            onChange={setPassword}
          />
        </Field>

        <Field
          label="Confirm password"
          htmlFor="signup-confirm"
          error={confirm.length > 0 && confirm !== password ? 'The passwords do not match.' : null}
        >
          <PasswordInput
            id="signup-confirm"
            value={confirm}
            autoComplete="new-password"
            onChange={setConfirm}
            invalid={confirm.length > 0 && confirm !== password}
          />
        </Field>

        <Button
          type="submit"
          className="w-full"
          loading={working}
          disabled={!email || !password || !confirm || password !== confirm}
        >
          Create account
        </Button>
        <div id="clerk-captcha" />
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------- forgot password -- */

export function ForgotPasswordPage() {
  const { signIn, setActive } = useSignIn();
  const [stage, setStage] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [emailId, setEmailId] = useState<string | null>(null);

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!signIn) return;
    setError(null);
    setWorking(true);
    try {
      const attempt = await signIn.create({ identifier: email.trim() });
      const factor = attempt.supportedFirstFactors?.find((item) => item.strategy === 'reset_password_email_code');
      if (!factor || !('emailAddressId' in factor) || !factor.emailAddressId) {
        setError('Password reset by email is not enabled for this account. Use a social sign-in instead.');
        return;
      }
      setEmailId(factor.emailAddressId);
      await signIn.prepareFirstFactor({
        strategy: 'reset_password_email_code',
        emailAddressId: factor.emailAddressId,
      });
      setStage('code');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    if (!signIn) return;
    setError(null);
    setWorking(true);
    try {
      const attempt = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: code.trim(),
      });
      if (attempt.status === 'needs_new_password') {
        setStage('password');
        return;
      }
      setError('That code did not work. Try again.');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!signIn) return;
    if (password !== confirm) {
      setError('The passwords do not match.');
      return;
    }
    setError(null);
    setWorking(true);
    try {
      const attempt = await signIn.resetPassword({ password });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return;
      }
      setError('The password was not changed. Start again.');
    } catch (cause) {
      setError(clerkMessage(cause));
    } finally {
      setWorking(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle={
        stage === 'email'
          ? 'We send a six-digit code to your email.'
          : stage === 'code'
            ? `Enter the code sent to ${email}.`
            : 'Choose a new password for your account.'
      }
      footer={
        <Link to="/sign-in" className="inline-flex items-center gap-1.5 font-medium text-brand-ink hover:underline">
          <FiArrowLeft className="h-3.5 w-3.5" /> Back to sign in
        </Link>
      }
    >
      {stage === 'email' ? (
        <form onSubmit={requestCode} className="space-y-4" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Email address" htmlFor="reset-email">
            <Input
              id="reset-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              required
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full" loading={working} disabled={!email}>
            Send code
          </Button>
        </form>
      ) : null}

      {stage === 'code' ? (
        <form onSubmit={verifyCode} className="space-y-4" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="Verification code" htmlFor="reset-code" hint={emailId ? undefined : 'Check your inbox.'}>
            <Input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              maxLength={6}
              value={code}
              className="text-center font-mono text-lg tracking-[0.35em]"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Button type="submit" className="w-full" loading={working} disabled={code.length !== 6}>
            Continue
          </Button>
        </form>
      ) : null}

      {stage === 'password' ? (
        <form onSubmit={savePassword} className="space-y-4" noValidate>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
            <PasswordInput id="new-password" value={password} autoComplete="new-password" onChange={setPassword} />
          </Field>
          <Field
            label="Confirm new password"
            htmlFor="confirm-password"
            error={confirm.length > 0 && confirm !== password ? 'The passwords do not match.' : null}
          >
            <PasswordInput
              id="confirm-password"
              value={confirm}
              autoComplete="new-password"
              onChange={setConfirm}
              invalid={confirm.length > 0 && confirm !== password}
            />
          </Field>
          <Button
            type="submit"
            className="w-full"
            loading={working}
            disabled={password.length < 8 || password !== confirm}
          >
            Save password
          </Button>
        </form>
      ) : null}
    </AuthShell>
  );
}

/* ------------------------------------------------------------ sso return -- */

export function SsoCallbackPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-6">
      <Brand />
      <div className="flex items-center gap-2 text-sm text-ink-muted" role="status">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
        Finishing sign-in…
      </div>
      <div className="w-full max-w-sm">
        <AuthenticateWithRedirectCallback
          signInFallbackRedirectUrl="/app"
          signUpFallbackRedirectUrl="/app"
          signInForceRedirectUrl="/app"
          signUpForceRedirectUrl="/app"
        />
      </div>
    </div>
  );
}
