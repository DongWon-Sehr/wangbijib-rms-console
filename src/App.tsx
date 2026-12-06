import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation, type Location } from 'react-router-dom';
import { ApiError } from './api/client';
import { useAdminMe } from './api/queries';
import { AppShell } from './components/layout/AppShell';
import { ReloadButton, secondaryBtn, StatusPage } from './components/ui/StatusPage';
import { AuthStatusPage } from './features/auth/AuthStatusPage';
import { LoginPage } from './features/auth/LoginPage';
import { OAuthCallbackPage } from './features/auth/OAuthCallbackPage';
import { saveReturnTo } from './features/auth/returnTo';
import { AccountPage } from './features/account/AccountPage';
import { CalendarPage } from './features/calendar/CalendarPage';
import { ActivityLogsPage } from './features/logs/ActivityLogsPage';
import { UnsavedChangesBlocker } from './components/ui/useUnsavedChangesGuard';
import { ReservationRouteDrawer } from './features/reservations/ReservationRouteDrawer';
import { ReservationsPage } from './features/reservations/ReservationsPage';
import { SettingsPage } from './features/settings/SettingsPage';

// Recharts lives only in the analytics chunk (console-spec 5.3 6).
const AnalyticsPage = lazy(() => import('./features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

function ProtectedConsole() {
  const meQuery = useAdminMe();
  const location = useLocation();
  // Drawer opened over another page (e.g. calendar) keeps that page rendered behind it.
  const background = (location.state as { background?: Location } | null)?.background;

  if (meQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        관리자 세션을 확인하고 있습니다...
      </div>
    );
  }

  // Server/network failure is not a logout: show the error page instead of bouncing to /login.
  if (meQuery.error && !(meQuery.error instanceof ApiError && meQuery.error.status < 500)) {
    return <StatusPage fullScreen kind="error" actions={<ReloadButton />} />;
  }

  if (meQuery.error || !meQuery.data) {
    saveReturnTo(location.pathname + location.search);
    return <Navigate to="/login" replace />;
  }

  const me = meQuery.data;
  return (
    <AppShell me={me}>
      <Routes location={background ?? location}>
        <Route path="/reservations/:id?" element={<ReservationsPage me={me} />} />
        <Route path="/calendar" element={<CalendarPage me={me} />} />
        <Route
          path="/analytics"
          element={
            <Suspense fallback={<div className="p-8 text-center text-sm text-stone-500">통계 화면을 불러오는 중...</div>}>
              <AnalyticsPage me={me} />
            </Suspense>
          }
        />
        <Route path="/settings" element={<SettingsPage me={me} />} />
        <Route path="/account" element={<AccountPage me={me} />} />
        <Route
          path="/activity-logs"
          element={me.role === 'ADMIN' ? <ActivityLogsPage /> : <Navigate to="/reservations" replace />}
        />
        <Route path="/logs" element={<Navigate to="/activity-logs" replace />} />
        <Route path="/" element={<Navigate to="/reservations" replace />} />
        <Route
          path="*"
          element={
            <StatusPage
              kind="notFound"
              actions={
                <Link to="/reservations" className={secondaryBtn}>
                  예약 목록으로
                </Link>
              }
            />
          }
        />
      </Routes>
      <ReservationRouteDrawer me={me} />
      <UnsavedChangesBlocker />
    </AppShell>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/:provider/callback" element={<OAuthCallbackPage />} />
      <Route path="/pending" element={<AuthStatusPage mode="pending" />} />
      <Route path="/denied" element={<AuthStatusPage mode="denied" />} />
      <Route path="/*" element={<ProtectedConsole />} />
    </Routes>
  );
}
