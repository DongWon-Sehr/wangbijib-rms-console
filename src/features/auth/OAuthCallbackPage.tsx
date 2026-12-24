import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ApiError, formatApiError } from '../../api/client';
import { completeOAuth } from '../../api/queries';
import { consumeReturnTo } from './returnTo';
import { Spinner } from '../../components/ui/Spinner';
import { LAST_LOGIN_KEY } from './LoginPage';

/**
 * Leaves the callback with a full page load, not an SPA navigate: the provider's redirect query
 * (`iss=https://accounts.google.com`, `scope=…https://www.googleapis.com/…`) makes URL-glob browser extensions
 * meant for Google pages (e.g. "Dark Theme for Google") inject into this document, and an SPA navigate would keep
 * their styles on every screen until a reload. A fresh document also drops the one-time code from the URL.
 */
const leave = (path: string) => window.location.replace(path);

export function OAuthCallbackPage() {
  const { provider } = useParams<{ provider: string }>();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if ((provider !== 'google' && provider !== 'kakao') || !code || !state) {
      setError('인증 응답이 올바르지 않습니다. 다시 로그인해 주세요.');
      return;
    }

    const redirectUri = `${window.location.origin}/auth/${provider}/callback`;
    void completeOAuth(provider, { code, redirectUri, state })
      .then(() => {
        localStorage.setItem(LAST_LOGIN_KEY, provider);
        leave(consumeReturnTo());
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
            leave('/pending');
            return;
          }
          if (err.code === 'ACCOUNT_REJECTED' || err.code === 'ACCOUNT_DISABLED') {
            leave(`/denied?reason=${err.code}`);
            return;
          }
        }
        setError(formatApiError(err));
      });
  }, [provider, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-(--separator) bg-white p-8 text-center shadow-sm">
        {error ? (
          <>
            <h1 className="text-lg font-bold text-stone-900">로그인에 실패했습니다</h1>
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-800"
            >
              {error}
            </p>
            <a
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#8B2635] px-5 text-sm font-semibold text-white hover:bg-[#711E2A]"
            >
              로그인 화면으로 돌아가기
            </a>
          </>
        ) : (
          <Spinner label="로그인 인증을 확인하고 있습니다..." className="" />
        )}
      </div>
    </div>
  );
}
