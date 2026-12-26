import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { Spinner } from '../../components/ui/Spinner';

// Recharts lives only in the analytics chunk (console-spec 5.3 6).
const AnalyticsPage = lazy(() => import('./AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const loading = <Spinner label="통계 화면을 불러오는 중..." className="py-24" />;

/**
 * `/stats/reservations` (예약현황 통계), the GNB 통계 link; `/stats` and other sub-paths (incl. the removed
 * `/stats/overseas-cards`, 2026.12.26) go there, keeping the query.
 */
export function AnalyticsTabs({ me }: { me: AdminMe }) {
  const { search } = useLocation();
  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="reservations" element={<AnalyticsPage me={me} />} />
        <Route path="*" element={<Navigate to={{ pathname: '/stats/reservations', search }} replace />} />
      </Routes>
    </Suspense>
  );
}

/** Old `/analytics/*` links (before v1.2.0) keep working. */
export function LegacyAnalyticsRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/stats/reservations', search }} replace />;
}
