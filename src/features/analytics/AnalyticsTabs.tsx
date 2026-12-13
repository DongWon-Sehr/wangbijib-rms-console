import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { ReloadButton, StatusPage } from '../../components/ui/StatusPage';
import { apiJson } from '../settings/api';

// Recharts lives only in the analytics chunk (console-spec 5.3 6).
const AnalyticsPage = lazy(() => import('./AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const TABS = [
  { path: 'deposits', label: '예약 보증금' },
  { path: 'card-payments', label: '해외 카드 결제' },
];
const loading = <div className="p-8 text-center text-sm text-stone-500">통계 화면을 불러오는 중...</div>;

// shortcut: temporary Apps Script page in an iframe, replace with a native page when card-payment analytics are built.
function CardPaymentStats() {
  // The browser cannot see errors inside a cross-origin iframe, so the API checks the page first.
  const q = useQuery({
    queryKey: ['admin', 'analytics', 'card-payments'],
    retry: false,
    queryFn: () => apiJson<{ url: string; available: boolean }>('/admin/analytics/card-payments'),
  });
  if (q.isLoading) return loading;
  if (!q.data?.available) return <StatusPage kind="error" actions={<ReloadButton />} />;
  return (
    <iframe
      src={q.data.url}
      title="해외 카드 결제 통계"
      data-testid="card-payments-frame"
      className="h-[calc(100vh-11rem)] w-full rounded-xl border border-stone-200 bg-white"
    />
  );
}

/** `/analytics/deposits` (built-in) and `/analytics/card-payments` (external page); `/analytics` keeps old links working. */
export function AnalyticsTabs({ me }: { me: AdminMe }) {
  const { search } = useLocation();
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-1.5" aria-label="통계 종류">
        {TABS.map((t) => (
          <NavLink
            key={t.path}
            to={`/analytics/${t.path}`}
            data-testid={`analytics-tab-${t.path}`}
            className={({ isActive }) =>
              `rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                isActive ? 'bg-[#8B2635] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Suspense fallback={loading}>
        <Routes>
          <Route path="deposits" element={<AnalyticsPage me={me} />} />
          <Route path="card-payments" element={<CardPaymentStats />} />
          <Route path="*" element={<Navigate to={{ pathname: '/analytics/deposits', search }} replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
