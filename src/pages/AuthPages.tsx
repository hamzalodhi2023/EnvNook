import { SignIn, SignUp, useAuth } from '@clerk/clerk-react';
import { FiArrowLeft } from 'react-icons/fi';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTheme } from '../lib/theme';

function useAppearance() {
  const { theme } = useTheme();
  return {
    variables: {
      colorPrimary: '#4f46e5',
      colorBackground: theme === 'dark' ? '#0f172a' : '#ffffff',
      colorText: theme === 'dark' ? '#e2e8f0' : '#0f172a',
      colorInputBackground: theme === 'dark' ? '#020617' : '#ffffff',
      colorInputText: theme === 'dark' ? '#e2e8f0' : '#0f172a',
      borderRadius: '0.6rem',
    },
  } as const;
}

function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <Link
        to="/"
        className="mb-6 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
      >
        <FiArrowLeft className="h-4 w-4" /> Back to EnvNook
      </Link>
      {children}
    </div>
  );
}

export function SignInPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const appearance = useAppearance();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  if (isLoaded && isSignedIn) return <Navigate to={from} replace />;

  return (
    <AuthFrame>
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl={from} appearance={appearance} />
    </AuthFrame>
  );
}

export function SignUpPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const appearance = useAppearance();

  if (isLoaded && isSignedIn) return <Navigate to="/app" replace />;

  return (
    <AuthFrame>
      <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/app" appearance={appearance} />
    </AuthFrame>
  );
}
