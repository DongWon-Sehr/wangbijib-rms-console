import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { startOAuth } from '../../api/queries';

/** Set by the OAuth callback after a successful login; the login page marks that button 최근 사용 on this device. */
export const LAST_LOGIN_KEY = 'console-last-login';

function LastUsedBadge() {
  return (
    <span
      data-testid="login-last-used"
      className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-semibold text-stone-600 ring-1 ring-stone-300"
    >
      최근 사용
    </span>
  );
}

export function LoginPage() {
  const [loading, setLoading] = useState<'google' | 'kakao' | null>(null);
  const [lastUsed] = useState(() => localStorage.getItem(LAST_LOGIN_KEY));
  const [error, setError] = useState<string | null>(null);

  async function handleOAuth(provider: 'google' | 'kakao') {
    setError(null);
    setLoading(provider);
    try {
      const redirectUri = `${window.location.origin}/auth/${provider}/callback`;
      const { authorizeUrl } = await startOAuth(provider, redirectUri);
      window.location.assign(authorizeUrl);
    } catch (err) {
      setError(formatApiError(err));
      setLoading(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-(--separator) bg-white p-8 shadow-sm">
        <div className="space-y-2 text-center">
          <img src="/brand/wangbijib-logo.png" alt="왕비집" data-testid="login-logo" className="mx-auto h-14 w-auto" />
          <h1 className="text-xl font-bold text-stone-900">왕비집 예약 관리 콘솔</h1>
          <p className="text-sm text-stone-500">
            매장 · 본사 직원 전용 시스템입니다.<br />승인된 계정으로 로그인해 주세요.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={loading !== null}
            onClick={() => void handleOAuth('google')}
            data-testid="login-google-btn"
            className="relative flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
          >
            {loading === 'google' ? 'Google로 이동 중...' : 'Google 계정으로 계속하기'}
            {lastUsed === 'google' && <LastUsedBadge />}
          </button>

          <button
            type="button"
            disabled={loading !== null}
            onClick={() => void handleOAuth('kakao')}
            data-testid="login-kakao-btn"
            className="relative flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-sm font-semibold text-[#191919] transition hover:brightness-95 disabled:opacity-50"
          >
            {loading === 'kakao' ? 'Kakao로 이동 중...' : '카카오 계정으로 계속하기'}
            {lastUsed === 'kakao' && <LastUsedBadge />}
          </button>
        </div>

        <p className="text-center text-xs text-stone-600">
          최초 로그인 시 가입 신청이 접수되며, 본사 관리자 승인 후 이용할 수 있습니다.
        </p>
      </div>
    </div>
  );
}
