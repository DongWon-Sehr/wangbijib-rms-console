import { Navigate, Route, Routes } from 'react-router-dom';
import { useAdminMe } from './api/queries';
import { AppShell } from './components/layout/AppShell';
import { AuthStatusPage } from './features/auth/AuthStatusPage';
import { LoginPage } from './features/auth/LoginPage';
import { OAuthCallbackPage } from './features/auth/OAuthCallbackPage';
import { AnalyticsPage } from './features/analytics/AnalyticsPage';
import { CalendarPage } from './features/calendar/CalendarPage';
import { ActivityLogsPage } from './features/logs/ActivityLogsPage';
import { ReservationsPage } from './features/reservations/ReservationsPage';
import { SettingsPage } from './features/settings/SettingsPage';

function ProtectedConsole() {
  const meQuery = useAdminMe();

  if (meQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        관리자 세션을 확인하고 있습니다...
      </div>
    );
  }

  if (meQuery.error || !meQuery.data) {
    return <Navigate to="/login" replace />;
  }

  const me = meQuery.data;
  return (
    <AppShell me={me}>
      <Routes>
        <Route path="/reservations" element={<ReservationsPage me={me} />} />
        <Route path="/calendar" element={<CalendarPage me={me} />} />
        <Route path="/analytics" element={<AnalyticsPage me={me} />} />
        {me.role !== 'VIEWER' && <Route path="/settings" element={<SettingsPage me={me} />} />}
        {me.role === 'ADMIN' && <Route path="/logs" element={<ActivityLogsPage />} />}
        <Route path="*" element={<Navigate to="/reservations" replace />} />
      </Routes>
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
