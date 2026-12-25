import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/app/AuthContext';
import { ThemeProvider } from '@/app/ThemeContext';
import { AppShell } from '@/components/layout/AppShell';
import { Spinner } from '@/components/ui';

const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const AcceptInvitePage = lazy(() =>
  import('@/features/auth/AcceptInvitePage').then((m) => ({ default: m.AcceptInvitePage })),
);
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const OrganizationSettingsPage = lazy(() =>
  import('@/features/settings/OrganizationSettingsPage').then((m) => ({
    default: m.OrganizationSettingsPage,
  })),
);
const MembersPage = lazy(() =>
  import('@/features/settings/MembersPage').then((m) => ({ default: m.MembersPage })),
);
const AuditLogsPage = lazy(() =>
  import('@/features/settings/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const ProfileSessionsPage = lazy(() =>
  import('@/features/settings/ProfileSessionsPage').then((m) => ({ default: m.ProfileSessionsPage })),
);
const AdminOrganizationsPage = lazy(() =>
  import('@/features/admin/AdminOrganizationsPage').then((m) => ({ default: m.AdminOrganizationsPage })),
);
const AiChatPage = lazy(() => import('@/features/ai/AiChatPage').then((m) => ({ default: m.AiChatPage })));
const AiProvidersPage = lazy(() =>
  import('@/features/ai/AiProvidersPage').then((m) => ({ default: m.AiProvidersPage })),
);
const MapPage = lazy(() => import('@/features/map/MapPage').then((m) => ({ default: m.MapPage })));
const AlertsPage = lazy(() =>
  import('@/features/monitoring/AlertsPage').then((m) => ({ default: m.AlertsPage })),
);
const DiagnosticsPage = lazy(() =>
  import('@/features/monitoring/DiagnosticsPage').then((m) => ({ default: m.DiagnosticsPage })),
);
const IntegrationsPage = lazy(() =>
  import('@/features/integrations/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })),
);
const RfoListPage = lazy(() =>
  import('@/features/rfo/RfoListPage').then((m) => ({ default: m.RfoListPage })),
);
const RfoEditorPage = lazy(() =>
  import('@/features/rfo/RfoEditorPage').then((m) => ({ default: m.RfoEditorPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function PageLoader() {
  return (
    <div className="flex min-h-[240px] items-center justify-center">
      <Spinner className="h-6 w-6" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-noc-bg">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </AppShell>
  );
}

function AppRoutes() {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-noc-bg">
          <Spinner className="h-7 w-7" />
        </div>
      }
    >
      <Routes>
        <Route
          path="/login"
          element={!isLoading && isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />}
        />
        <Route path="/invite/:token" element={<AcceptInvitePage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ia"
          element={
            <ProtectedRoute>
              <AiChatPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ia/provedores"
          element={
            <ProtectedRoute>
              <AiProvidersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mapa"
          element={
            <ProtectedRoute>
              <MapPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/alertas"
          element={
            <ProtectedRoute>
              <AlertsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/diagnosticos"
          element={
            <ProtectedRoute>
              <DiagnosticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/integracoes"
          element={
            <ProtectedRoute>
              <IntegrationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rfos"
          element={
            <ProtectedRoute>
              <RfoListPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rfos/:id"
          element={
            <ProtectedRoute>
              <RfoEditorPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/config/empresa"
          element={
            <ProtectedRoute>
              <OrganizationSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/config/usuarios"
          element={
            <ProtectedRoute>
              <MembersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/config/auditoria"
          element={
            <ProtectedRoute>
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/config/perfil"
          element={
            <ProtectedRoute>
              <ProfileSessionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/empresas"
          element={
            <ProtectedRoute>
              <AdminOrganizationsPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
