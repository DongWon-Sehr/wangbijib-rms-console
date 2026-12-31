import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation, type Location } from 'react-router-dom';
import { isLoggedOutError } from './api/client';
import { APP_ENV } from './config/env';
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
import { ConfirmDialogHost } from './components/ui/ConfirmDialog';
import { UnsavedChangesBlocker } from './components/ui/useUnsavedChangesGuard';
import { ReservationRouteDrawer } from './features/reservations/ReservationRouteDrawer';
import { ReservationsPage } from './features/reservations/ReservationsPage';
import { AnalyticsTabs, LegacyAnalyticsRedirect } from './features/analytics/AnalyticsTabs';
import { SettingsRoute } from './features/settings/SettingsPage';
import { Spinner } from './components/ui/Spinner';

const SettlementsPage = lazy(() => import('./features/settlements/SettlementsPage').then((m) => ({ default: m.SettlementsPage })));


function ProtectedConsole() {
  const meQuery = useAdminMe();
  const location = useLocation();
  // Drawer opened over another page (e.g. calendar) keeps that page rendered behind it.
  const background = (location.state as { background?: Location } | null)?.background;

  if (meQuery.isLoading) {
    return (
      <Spinner label="관리자 세션을 확인하고 있습니다..." className="min-h-screen" />
    );
  }

  // Only 401/403 is a logout. A failed re-check (429, 5xx, network) keeps the loaded session on screen;
  // with no session loaded yet it shows the error page instead of bouncing to /login.
  const loggedOut = isLoggedOutError(meQuery.error);
  if (meQuery.error && !loggedOut && !meQuery.data) {
    return <StatusPage fullScreen kind="error" actions={<ReloadButton />} />;
  }

  if (loggedOut || !meQuery.data) {
    saveReturnTo(location.pathname + location.search);
    return <Navigate to="/login" replace />;
  }

  const me = meQuery.data;
  return (
    <AppShell me={me}>
      <Routes location={background ?? location}>
        <Route path="/reservations/:id?" element={<ReservationsPage me={me} />} />
        <Route path="/calendar" element={<CalendarPage me={me} />} />
        <Route path="/stats/*" element={me.role === 'VIEWER' ? <Navigate to="/reservations" replace /> : <AnalyticsTabs me={me} />} />
        <Route
          path="/settlements"
          element={
            me.role === 'VIEWER' ? (
              <Navigate to="/reservations" replace />
            ) : (
              <Suspense fallback={<Spinner label="정산 화면을 불러오는 중..." className="py-24" />}>
                <SettlementsPage me={me} />
              </Suspense>
            )
          }
        />
        <Route path="/analytics/*" element={<LegacyAnalyticsRedirect />} />
        <Route path="/settings/:tab?" element={<SettingsRoute me={me} />} />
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

// Non-prod marker on every page (login too). Fixed and click-through so no layout or tap target moves;
// amber = warning, not the theme colour (action buttons only).
function EnvBanner() {
  if (APP_ENV !== 'dev' && APP_ENV !== 'local') return null;
  return (
    <div
      data-testid="env-banner"
      className="pointer-events-none fixed top-0 left-1/2 z-[100] -translate-x-1/2 rounded-b-md border border-t-0 border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold leading-4 text-amber-900"
    >
      {APP_ENV === 'local' ? 'LOCAL 환경' : 'DEV 환경'}
    </div>
  );
}

export function App() {
  return (
    <>
      <EnvBanner />
      <ConfirmDialogHost />
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/:provider/callback" element={<OAuthCallbackPage />} />
      <Route path="/pending" element={<AuthStatusPage mode="pending" />} />
      <Route path="/denied" element={<AuthStatusPage mode="denied" />} />
      <Route path="/*" element={<ProtectedConsole />} />
      </Routes>
    </>
  );
}
