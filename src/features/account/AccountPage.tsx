import { useState, type FormEvent } from 'react';
import { formatApiError } from '../../api/client';
import { useBranches, useUpdateMyName, type AdminMe } from '../../api/queries';
import { roleLabel } from '../auth/roles';

const PROVIDER_LABEL: Record<string, string> = { google: 'Google', kakao: 'Kakao' };

/** 계정 설정: my sign-in info (read-only) and display name change. */
export function AccountPage({ me }: { me: AdminMe }) {
  const [name, setName] = useState(me.name);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateMyName();
  const branches = useBranches();
  const trimmed = name.trim();
  const branchNames =
    me.role === 'ADMIN'
      ? '전 지점'
      : me.branchIds.map((id) => branches.data?.find((b) => b.id === id)?.nameI18n.ko ?? id.slice(0, 8)).join(', ') || '없음';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await update.mutateAsync(trimmed);
      setNotice('이름을 저장했습니다.');
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-testid="account-page">
      <h1 className="text-lg font-bold text-stone-900">계정 설정</h1>

      <section className="space-y-3 rounded-2xl border border-(--separator) bg-white p-5 text-sm">
        <h2 className="font-bold text-stone-900">내 이름</h2>
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            aria-label="이름"
            data-testid="account-name-input"
            className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2"
          />
          <button
            type="submit"
            disabled={!trimmed || trimmed === me.name || update.isPending}
            data-testid="account-name-save"
            className="rounded-lg bg-[#8B2635] px-4 py-2 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
          >
            {update.isPending ? '저장 중...' : '저장'}
          </button>
        </form>
        <p className="text-xs text-stone-500">화면 상단·활동 로그·알림에 표시되는 이름입니다. 1~50자.</p>
        {notice && <p role="status" className="text-xs text-emerald-700" data-testid="account-notice">{notice}</p>}
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </section>

      <section className="space-y-2 rounded-2xl border border-(--separator) bg-white p-5 text-sm" data-testid="account-info">
        <h2 className="font-bold text-stone-900">내 접속 정보</h2>
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2">
          <dt className="text-stone-500">이메일</dt>
          <dd className="break-all">{me.email ?? '이메일 미제공 (Kakao)'}</dd>
          <dt className="text-stone-500">로그인 수단</dt>
          <dd>{me.providers.map((p) => PROVIDER_LABEL[p] ?? p).join(', ') || '—'}</dd>
          <dt className="text-stone-500">권한</dt>
          <dd data-testid="account-role">{roleLabel(me.role, me.isSuperAdmin)}</dd>
          <dt className="text-stone-500">접근 지점</dt>
          <dd className="break-words">{branchNames}</dd>
        </dl>
        <p className="pt-1 text-xs text-stone-500">권한·지점 변경은 관리자에게 요청하세요.</p>
      </section>
    </div>
  );
}
