import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { ReloadButton, StatusPage } from '../../components/ui/StatusPage';
import { apiJson } from '../settings/api';
import { Spinner } from '../../components/ui/Spinner';

// Recharts lives only in the analytics chunk (console-spec 5.3 6).
const AnalyticsPage = lazy(() => import('./AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const FRAME_CHECK_TICKS = 100; // x 100 ms = 10 s, only reached when the frame never finishes loading
const FRAME_SETTLE_MS = 100;
const loading = <Spinner label="통계 화면을 불러오는 중..." className="py-24" />;

// shortcut: temporary Apps Script page in an iframe, replace with a native page when card-payment analytics are built.
function CardPaymentStats() {
  const q = useQuery({
    queryKey: ['admin', 'analytics', 'card-payments'],
    retry: false,
    queryFn: () => apiJson<{ url: string; available: boolean }>('/admin/analytics/card-payments'),
  });
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'checking' | 'ok' | 'failed'>('checking');
  const url = q.data?.available ? q.data.url : null;

  // The API check cannot see what this browser gets (sign-in state, framing refusal, the script's own error page
  // served as 200). A real Apps Script page always nests its sandbox iframe, while a refused frame, a browser error
  // page or an Apps Script error page has none, and `contentWindow.length` is readable across origins. The frame
  // stays hidden until that check passes, so a raw browser error is never shown.
  useEffect(() => {
    if (!url) return;
    setState('checking');
    let ticks = 0;
    const timer = setInterval(() => {
      if ((frame.current?.contentWindow?.length ?? 0) > 0) setState('ok');
      else if (++ticks >= FRAME_CHECK_TICKS) setState('failed');
      else return;
      clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [url]);

  if (q.isLoading) return loading;
  if (!url || state === 'failed') return <StatusPage kind="error" actions={<ReloadButton />} />;
  return (
    <>
      {state === 'checking' && loading}
      <iframe
        ref={frame}
        src={url}
        title="해외 카드 결제 통계"
        data-testid="card-payments-frame"
        // Loaded without a nested frame = an error page or a refused frame: fail now instead of waiting out the timer.
        onLoad={(e) => {
          const win = e.currentTarget.contentWindow;
          setTimeout(() => setState((s) => (s === 'checking' && !(win && win.length > 0) ? 'failed' : s)), FRAME_SETTLE_MS);
        }}
        className={state === 'ok' ? 'h-[calc(100dvh-13rem)] w-full rounded-xl border border-stone-200 bg-white' : 'invisible absolute h-px w-px'}
      />
    </>
  );
}

/**
 * `/stats/reservations` (예약현황 통계, built-in) and `/stats/overseas-cards` (external page), picked from the GNB
 * 통계 submenu; `/stats` and other sub-paths go to the first, keeping the query.
 */
export function AnalyticsTabs({ me }: { me: AdminMe }) {
  const { search } = useLocation();
  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="reservations" element={<AnalyticsPage me={me} />} />
        <Route
          path="overseas-cards"
          element={
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-2xl border border-(--separator) bg-white p-4">
                <BarChart3 className="h-5 w-5 text-stone-500" />
                <h1 className="text-base font-bold text-stone-900">
                  <span className="font-semibold text-stone-500">통계 · </span>해외 카드 결제
                </h1>
              </div>
              <CardPaymentStats />
            </div>
          }
        />
        <Route path="*" element={<Navigate to={{ pathname: '/stats/reservations', search }} replace />} />
      </Routes>
    </Suspense>
  );
}

/** Old `/analytics`, `/analytics/deposits`, `/analytics/card-payments` links (before v1.2.0) keep working. */
export function LegacyAnalyticsRedirect() {
  const { pathname, search } = useLocation();
  const to = pathname.startsWith('/analytics/card-payments') ? '/stats/overseas-cards' : '/stats/reservations';
  return <Navigate to={{ pathname: to, search }} replace />;
}
