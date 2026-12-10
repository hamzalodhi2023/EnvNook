import { useAuth } from '@clerk/react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

export function FullPageLoader({ label = 'Checking your session' }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="flex flex-col items-center gap-3">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
        <p className="text-sm text-ink-muted">{label}</p>
      </div>
    </div>
  );
}

/**
 * Blocks the dashboard for signed-out users.
 * This is a user experience guard only. Supabase verifies the token and RLS
 * enforces ownership on every request.
 */
export function ProtectedRoute() {
  const { isLoaded, isSignedIn } = useAuth();
  const location = useLocation();

  if (!isLoaded) return <FullPageLoader />;

  if (!isSignedIn) {
    return <Navigate to="/sign-in" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  return <Outlet />;
}
