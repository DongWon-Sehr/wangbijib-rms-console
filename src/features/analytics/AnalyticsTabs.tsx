import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import type { AdminMe } from '../../api/queries';
import { ReloadButton, StatusPage } from '../../components/ui/StatusPage';
import { apiJson } from '../settings/api';
import { Spinner } from '../../components/ui/Spinner';

// Recharts lives only in the analytics chunk (console-spec 5.3 6).
const AnalyticsPage = lazy(() => import('./AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const TABS = [
  { path: 'deposits', label: '예약 보증금' },
  { path: 'card-payments', label: '해외 카드 결제' },
];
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
        className={state === 'ok' ? 'h-[calc(100vh-11rem)] w-full rounded-xl border border-stone-200 bg-white' : 'invisible absolute h-px w-px'}
      />
    </>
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
