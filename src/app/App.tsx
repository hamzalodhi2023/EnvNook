import { Route, Routes } from 'react-router-dom';
import type { AppConfig } from '../lib/config';
import { SupabaseProvider } from '../auth/SupabaseProvider';
import { ProtectedRoute } from '../auth/ProtectedRoute';
import { AppShell } from '../components/AppShell';
import { LandingPage } from '../pages/LandingPage';
import { ForgotPasswordPage, SignInPage, SignUpPage, SsoCallbackPage } from '../pages/AuthPages';
import { DashboardPage } from '../pages/DashboardPage';
import { ProjectsPage } from '../pages/ProjectsPage';
import { ProjectDetailPage } from '../pages/ProjectDetailPage';
import { SecurityPage } from '../pages/SecurityPage';
import { CliPage } from '../pages/CliPage';
import { AccountPage } from '../pages/AccountPage';
import { NotFoundPage } from '../pages/NotFoundPage';

export function App({ config }: { config: AppConfig }) {
  return (
    <SupabaseProvider config={config}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/sso-callback" element={<SsoCallbackPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/app" element={<DashboardPage />} />
            <Route path="/app/projects" element={<ProjectsPage />} />
            <Route path="/app/projects/:projectId" element={<ProjectDetailPage />} />
            <Route path="/app/security" element={<SecurityPage />} />
            <Route path="/app/cli" element={<CliPage />} />
            <Route path="/app/account" element={<AccountPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </SupabaseProvider>
  );
}
