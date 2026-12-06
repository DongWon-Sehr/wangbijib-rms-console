import { RefreshCw, SearchX, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export type StatusKind = 'notFound' | 'error' | 'update';

const VISUAL: Record<StatusKind, { code?: string; icon: ReactNode; ring: string }> = {
  notFound: { code: '404', icon: <SearchX className="h-6 w-6" aria-hidden="true" />, ring: 'bg-stone-100 text-stone-500' },
  error: { code: '500', icon: <TriangleAlert className="h-6 w-6" aria-hidden="true" />, ring: 'bg-rose-50 text-rose-600' },
  update: { icon: <RefreshCw className="h-6 w-6" aria-hidden="true" />, ring: 'bg-amber-50 text-amber-600' },
};

const DEFAULT_TEXT: Record<StatusKind, { title: string; body: string }> = {
  notFound: { title: '페이지를 찾을 수 없습니다', body: '주소가 바뀌었거나 삭제된 페이지입니다. 메뉴에서 다시 찾아 주세요.' },
  error: { title: '일시적인 오류가 발생했습니다', body: '잠시 후 새로고침해 주세요. 계속되면 본사 관리자에게 문의해 주세요.' },
  update: { title: '새 버전이 배포되었습니다', body: '새로고침하면 최신 화면으로 이어서 사용할 수 있습니다.' },
};

export const primaryBtn =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#8B2635] px-5 text-sm font-semibold text-white hover:bg-[#711E2A]';
export const secondaryBtn =
  'inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 bg-white px-5 text-sm font-semibold text-stone-700 hover:bg-stone-50';

export const ReloadButton = () => (
  <button type="button" onClick={() => window.location.reload()} className={primaryBtn}>
    <RefreshCw className="h-4 w-4" aria-hidden="true" />
    새로고침
  </button>
);

/**
 * Shared 404 / error / new-version screen (same look as the booking site's).
 * `fullScreen` centers it in the viewport (outside the app shell); otherwise it fills the content area.
 * Never pass raw error text or module names: log those to the console instead.
 */
export function StatusPage({
  kind,
  title,
  body,
  actions,
  fullScreen = false,
}: {
  kind: StatusKind;
  title?: string;
  body?: ReactNode;
  actions?: ReactNode;
  fullScreen?: boolean;
}) {
  const v = VISUAL[kind];
  const text = DEFAULT_TEXT[kind];
  return (
    <div
      data-testid="status-page"
      data-kind={kind}
      className={`flex items-center justify-center px-4 ${fullScreen ? 'min-h-screen bg-[#FAF8F5]' : 'py-16'}`}
    >
      <div className="w-full max-w-md rounded-3xl border border-[#E7E2DA] bg-white px-8 py-10 text-center shadow-sm">
        <img src="/brand/wangbijib-logo.png" alt="왕비집" className="mx-auto h-16 w-auto" />
        <div className="mt-6 flex items-center justify-center gap-3">
          <span className={`inline-flex h-12 w-12 items-center justify-center rounded-full ${v.ring}`}>{v.icon}</span>
          {v.code && <span className="font-mono text-4xl font-bold tracking-tight text-[#8B2635]/25">{v.code}</span>}
        </div>
        <h1 className="mt-5 text-lg font-bold text-stone-900">{title ?? text.title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">{body ?? text.body}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">{actions}</div>
      </div>
    </div>
  );
}
