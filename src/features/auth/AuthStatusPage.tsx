import { Clock, ShieldAlert } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

export function AuthStatusPage({ mode }: { mode: 'pending' | 'denied' }) {
  const [searchParams] = useSearchParams();
  const reason = searchParams.get('reason');

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-(--separator) bg-white p-8 text-center shadow-sm">
        {mode === 'pending' ? (
          <>
            <Clock className="mx-auto h-10 w-10 text-amber-600" aria-hidden="true" />
            <h1 className="text-lg font-bold text-stone-900">관리자 승인 대기 중</h1>
            <p className="text-sm leading-relaxed text-stone-600">
              가입 신청이 정상적으로 접수되었습니다. 본사 관리자가 역할과 담당 지점을 승인하면 바로 이용하실 수 있습니다.
            </p>
          </>
        ) : (
          <>
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" aria-hidden="true" />
            <h1 className="text-lg font-bold text-stone-900">접근이 제한된 계정입니다</h1>
            <p className="text-sm leading-relaxed text-stone-600">
              {reason === 'ACCOUNT_DISABLED'
                ? '비활성화된 계정입니다. 본사 관리자에게 문의해 주세요.'
                : '가입 신청이 승인되지 않았습니다. 본사 관리자에게 문의해 주세요.'}
            </p>
          </>
        )}

        <Link
          to="/login"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 px-5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
        >
          로그인 화면으로 돌아가기
        </Link>
      </div>
    </div>
  );
}
