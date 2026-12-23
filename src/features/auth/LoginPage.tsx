import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { startOAuth } from '../../api/queries';

export function LoginPage() {
  const [loading, setLoading] = useState<'google' | 'kakao' | null>(null);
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
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#8B2635] text-lg font-bold text-white">
            W
          </div>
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
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
          >
            {loading === 'google' ? 'Google로 이동 중...' : 'Google 계정으로 계속하기'}
          </button>

          <button
            type="button"
            disabled={loading !== null}
            onClick={() => void handleOAuth('kakao')}
            data-testid="login-kakao-btn"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-sm font-semibold text-[#191919] transition hover:brightness-95 disabled:opacity-50"
          >
            {loading === 'kakao' ? 'Kakao로 이동 중...' : '카카오 계정으로 계속하기'}
          </button>
        </div>

        <p className="text-center text-xs text-stone-600">
          최초 로그인 시 가입 신청이 접수되며, 본사 관리자 승인 후 이용할 수 있습니다.
        </p>
      </div>
    </div>
  );
}
