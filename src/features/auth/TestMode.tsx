import { useState } from 'react';
import { useBranches, useTestMode, type AdminMe } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { TEST_ROLE_LABEL } from './roles';

type TestRole = NonNullable<AdminMe['testRole']>;
const ROLES = Object.keys(TEST_ROLE_LABEL) as TestRole[];

/** Shown on every console page while this session is in test mode; neutral colours, theme colour only on the action. */
export function TestModeBanner({ me }: { me: AdminMe }) {
  const testMode = useTestMode();
  if (!me.testRole) return null;
  return (
    <div role="status" data-testid="test-mode-banner" className="border-b border-sky-200 bg-sky-50">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-medium text-sky-900">
        <span>
          테스트 모드: {TEST_ROLE_LABEL[me.testRole]} 권한으로 보는 중
          {(me.testRole === 'VIEWER' || me.testRole === 'MANAGER') && ` (${me.branchIds.length}개 지점)`}
        </span>
        <button
          type="button"
          data-testid="test-mode-off-btn"
          disabled={testMode.isPending}
          onClick={() => testMode.mutate(null)}
          className="rounded-lg bg-[#8B2635] px-2.5 py-1 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
        >
          {testMode.isPending ? '해제 중...' : '해제'}
        </button>
      </div>
    </div>
  );
}

/** A real ADMIN picks a role (and branches for VIEWER/MANAGER, which are branch-scoped) to view the console as; 슈퍼관리자 only for a real super admin. */
export function TestModeDialog({ me, onClose }: { me: AdminMe; onClose: () => void }) {
  const branches = useBranches().data ?? [];
  const testMode = useTestMode();
  const [role, setRole] = useState<TestRole>(me.testRole ?? 'VIEWER');
  const [branchIds, setBranchIds] = useState<string[]>(me.testRole ? me.branchIds : []);
  const roles = me.realIsSuperAdmin ? ROLES : ROLES.filter((r) => r !== 'SUPER_ADMIN');
  const scoped = role === 'VIEWER' || role === 'MANAGER';
  const toggle = (id: string) => setBranchIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <ModalFrame title="테스트 모드" onClose={onClose} busy={testMode.isPending} testId="test-mode-dialog">
      <p className="text-stone-600">
        이 로그인 세션만 선택한 권한으로 보고 동작합니다(서버 권한도 같이 적용). 해제하거나 로그아웃하면 원래 권한으로
        돌아오고, 기록은 내 계정으로 남습니다.
      </p>
      <fieldset className="space-y-1">
        <legend className="mb-1 font-semibold text-stone-700">권한</legend>
        {roles.map((r) => (
          <label key={r} className="flex items-center gap-2 text-stone-800">
            <input type="radio" name="test-role" value={r} checked={role === r} onChange={() => setRole(r)} data-testid={`test-role-${r}`} />
            {TEST_ROLE_LABEL[r]}
          </label>
        ))}
      </fieldset>
      {scoped && (
        <fieldset className="space-y-1">
          <legend className="mb-1 font-semibold text-stone-700">할당 지점</legend>
          {branches.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-stone-800">
              <input type="checkbox" checked={branchIds.includes(b.id)} onChange={() => toggle(b.id)} data-testid={`test-branch-${b.slug}`} />
              {b.nameI18n.ko}
            </label>
          ))}
        </fieldset>
      )}
      {testMode.isError && (
        <p role="alert" className="text-xs text-rose-700">
          테스트 모드를 바꾸지 못했습니다. 다시 시도하세요.
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        {me.testRole && (
          <button
            type="button"
            disabled={testMode.isPending}
            onClick={() => testMode.mutate(null)}
            className="mr-auto rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
          >
            해제
          </button>
        )}
        <button
          type="button"
          disabled={testMode.isPending}
          onClick={onClose}
          className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
        >
          취소
        </button>
        <button
          type="button"
          disabled={testMode.isPending}
          data-testid="test-mode-apply-btn"
          onClick={() => testMode.mutate({ role, branchIds: scoped ? branchIds : [] })}
          className="rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030] disabled:opacity-50"
        >
          {testMode.isPending ? '적용 중...' : '적용'}
        </button>
      </div>
    </ModalFrame>
  );
}
