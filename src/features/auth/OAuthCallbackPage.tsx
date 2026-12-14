import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, formatApiError } from '../../api/client';
import { completeOAuth, queryKeys } from '../../api/queries';
import { consumeReturnTo } from './returnTo';
import { Spinner } from '../../components/ui/Spinner';

export function OAuthCallbackPage() {
  const { provider } = useParams<{ provider: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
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
      .then((me) => {
        qc.setQueryData(queryKeys.me, me);
        navigate(consumeReturnTo(), { replace: true });
      })
      .catch((err) => {
        if (err instanceof ApiError) {
          if (err.code === 'ACCOUNT_PENDING_APPROVAL') {
            navigate('/pending', { replace: true });
            return;
          }
          if (err.code === 'ACCOUNT_REJECTED' || err.code === 'ACCOUNT_DISABLED') {
            navigate(`/denied?reason=${err.code}`, { replace: true });
            return;
          }
        }
        setError(formatApiError(err));
      });
  }, [navigate, provider, qc, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#E7E2DA] bg-white p-8 text-center shadow-sm">
        {error ? (
          <>
            <h1 className="text-lg font-bold text-stone-900">로그인에 실패했습니다</h1>
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-800"
            >
              {error}
            </p>
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#8B2635] px-5 text-sm font-semibold text-white hover:bg-[#711E2A]"
            >
              로그인 화면으로 돌아가기
            </Link>
          </>
        ) : (
          <Spinner label="로그인 인증을 확인하고 있습니다..." className="" />
        )}
      </div>
    </div>
  );
}
