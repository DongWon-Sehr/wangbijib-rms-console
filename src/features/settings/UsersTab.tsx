import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EllipsisVertical, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError, formatApiError } from '../../api/client';
import type { AdminMe } from '../../api/queries';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { menuMotion, rejectSave } from '../../components/ui/motion';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { ROLE_LABEL, SUPER_ADMIN_LABEL, roleLabel } from '../auth/roles';
import { apiJson } from './api';
import {
  accessBody,
  accessOf,
  isLastActiveAdmin,
  LAST_ADMIN_MESSAGE,
  SUPER_ADMIN_ONLY_MESSAGE,
  type Access,
  type AccessBody,
  type AdminUser,
  type ApprovalStatus,
} from './users';

type Branch = { id: string; slug: string; nameI18n: { ko: string; en: string } };

const STATUS_TABS: Array<{ id: ApprovalStatus | 'ALL'; label: string }> = [
  { id: 'ALL', label: '전체' },
  { id: 'PENDING', label: '승인 대기' },
  { id: 'APPROVED', label: '승인됨' },
  { id: 'REJECTED', label: '거절' },
  { id: 'DISABLED', label: '비활성' },
];
const STATUS_BADGE: Record<ApprovalStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-stone-100 text-stone-600',
  DISABLED: 'bg-rose-100 text-rose-800',
};

type DialogState =
  | { kind: 'approve'; user: AdminUser }
  | { kind: 'edit'; user: AdminUser }
  | { kind: 'reject' | 'reopen' | 'enable' | 'disable'; user: AdminUser }
  | { kind: 'create' };

interface Props {
  me: AdminMe;
  branches: Branch[];
  onResult: (msg: string | null, err: string | null) => void;
}

export function UsersTab({ me, branches, onResult }: Props) {
  const qc = useQueryClient();
  // Status filter lives in the URL so the telegram signup alert can deep-link to /settings/users?status=PENDING.
  const [params, setParams] = useSearchParams();
  const status: ApprovalStatus | 'ALL' = STATUS_TABS.find((t) => t.id === params.get('status'))?.id ?? 'ALL';
  const setStatus = (next: ApprovalStatus | 'ALL') =>
    setParams(
      (p) => {
        if (next === 'ALL') p.delete('status');
        else p.set('status', next);
        return p;
      },
      { replace: true },
    );
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const usersQ = useQuery({
    queryKey: ['admin', 'ops', 'users'],
    queryFn: () => apiJson<AdminUser[]>('/admin/users'),
  });
  const users = usersQ.data ?? [];
  const shown = status === 'ALL' ? users : users.filter((u) => u.approvalStatus === status);
  const pendingCount = users.filter((u) => u.approvalStatus === 'PENDING').length;
  const branchName = (id: string) => branches.find((b) => b.id === id)?.nameI18n.ko ?? id.slice(0, 8);
  const allIds = branches.map((b) => b.id);

  async function run(path: string, method: 'POST' | 'PATCH', body: unknown, success: string) {
    try {
      await apiJson(path, { method, body: JSON.stringify(body) });
    } catch (e) {
      // Someone else changed the account (or it exists already): show the current list behind the dialog error.
      if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries({ queryKey: ['admin', 'ops', 'users'] });
      throw e;
    }
    await qc.invalidateQueries({ queryKey: ['admin', 'ops', 'users'] });
    onResult(success, null);
    setDialog(null);
  }

  function accessLabel(u: AdminUser) {
    if (u.role === 'ADMIN') return '전 지점 (ADMIN)';
    if (u.branchIds.length === 0) return '지점 없음';
    if (allIds.length > 0 && allIds.every((id) => u.branchIds.includes(id))) return '전체 지점';
    return u.branchIds.map(branchName).join(', ');
  }

  return (
    <div className="space-y-3" data-testid="users-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStatus(t.id)}
            data-testid={`users-status-${t.id}`}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              status === t.id ? 'bg-(--select-bg) text-(--select-fg)' : 'bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50'
            }`}
          >
            {t.label}
            {t.id === 'PENDING' && pendingCount > 0 && (
              <span className="rounded-full bg-rose-600 px-1.5 text-[10px] text-white">{pendingCount}</span>
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDialog({ kind: 'create' })}
          data-testid="create-user-btn"
          className="ml-auto rounded-xl bg-[#8B2635] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7a2030]"
        >
          사전 계정 등록
        </button>
      </div>

      {usersQ.error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {formatApiError(usersQ.error)}
        </div>
      )}
      {!usersQ.isLoading && shown.length === 0 && (
        <p className="rounded-2xl border border-[#E7E2DA] bg-white py-8 text-center text-xs text-stone-400">해당 상태의 사용자가 없습니다.</p>
      )}

      {shown.length > 0 && (
        // Compact table, one line per user (long values truncate, full text on hover); phones scroll sideways.
        <div className="relative overflow-x-auto rounded-2xl border border-[#E7E2DA] bg-white">
          <table className="w-full min-w-[760px] table-fixed text-xs" data-testid="users-table">
            <thead className="border-b border-stone-100 text-left text-[11px] font-semibold text-stone-500">
              <tr>
                <th className="w-[16%] px-3 py-2">이름</th>
                <th className="w-[22%] px-3 py-2">이메일</th>
                <th className="w-[10%] px-3 py-2">상태</th>
                <th className="w-[14%] px-3 py-2">역할</th>
                <th className="px-3 py-2">지점</th>
                <th className="w-[11%] px-3 py-2">가입 신청</th>
                <th className="sticky right-0 w-11 bg-white px-2 py-2">
                  <span className="sr-only">작업</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {shown.map((u) => {
                const lastAdmin = isLastActiveAdmin(users, u.id);
                const superLocked = !!u.isSuperAdmin && !me.isSuperAdmin;
                const email = u.email ?? 'Kakao · 이메일 미제공';
                const access =
                  u.approvalStatus === 'REJECTED'
                    ? `거절 사유(내부): ${u.rejectedReason ?? '-'} · ${u.rejectedAt?.slice(0, 10) ?? ''} · 거절 후 90일 경과 시 자동 삭제`
                    : u.approvalStatus === 'PENDING'
                      ? ''
                      : accessLabel(u);
                const items: RowMenuItem[] =
                  u.approvalStatus === 'PENDING'
                    ? [
                        { testId: `approve-${u.id}`, label: '승인', onSelect: () => setDialog({ kind: 'approve', user: u }) },
                        { testId: `reject-${u.id}`, label: '거절', danger: true, onSelect: () => setDialog({ kind: 'reject', user: u }) },
                      ]
                    : u.approvalStatus === 'APPROVED'
                      ? [
                          {
                            testId: `edit-${u.id}`,
                            label: '역할·지점 수정',
                            disabled: superLocked,
                            title: superLocked ? SUPER_ADMIN_ONLY_MESSAGE : undefined,
                            onSelect: () => setDialog({ kind: 'edit', user: u }),
                          },
                          {
                            testId: `disable-${u.id}`,
                            label: '비활성화',
                            danger: true,
                            disabled: lastAdmin || superLocked,
                            title: superLocked ? SUPER_ADMIN_ONLY_MESSAGE : lastAdmin ? LAST_ADMIN_MESSAGE : undefined,
                            onSelect: () => setDialog({ kind: 'disable', user: u }),
                          },
                        ]
                      : u.approvalStatus === 'DISABLED'
                        ? [{ testId: `enable-${u.id}`, label: '재활성화', onSelect: () => setDialog({ kind: 'enable', user: u }) }]
                        : [
                            { testId: `reopen-${u.id}`, label: '재심사', onSelect: () => setDialog({ kind: 'reopen', user: u }) },
                            { testId: `approve-${u.id}`, label: '직접 승인', onSelect: () => setDialog({ kind: 'approve', user: u }) },
                          ];
                return (
                  <tr key={u.id} data-testid={`user-row-${u.id}`} className="h-11 hover:bg-stone-50/60">
                    <td className="truncate px-3 font-bold text-stone-900" title={u.name}>
                      {u.name}
                      {u.id === me.id && <span className="ml-1 text-[10px] font-normal text-stone-400">(나)</span>}
                    </td>
                    <td className="truncate px-3 text-stone-500" title={email}>
                      {email}
                    </td>
                    <td className="px-3">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[u.approvalStatus]}`}>{u.approvalStatus}</span>
                    </td>
                    <td className="truncate px-3">
                      {u.approvalStatus !== 'PENDING' && (
                        <span
                          data-testid={`user-role-${u.id}`}
                          title={`${u.isSuperAdmin ? 'SUPER ADMIN' : u.role} · ${roleLabel(u.role, u.isSuperAdmin)}`}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${roleBadgeClass(u)}`}
                        >
                          {roleLabel(u.role, u.isSuperAdmin)}
                          <span className="sr-only"> ({u.isSuperAdmin ? 'SUPER ADMIN' : u.role})</span>
                        </span>
                      )}
                      {lastAdmin && (
                        <span className="ml-1 text-[10px] font-semibold text-amber-700" title={LAST_ADMIN_MESSAGE}>
                          마지막 ADMIN<span className="sr-only"> — {LAST_ADMIN_MESSAGE}</span>
                        </span>
                      )}
                    </td>
                    <td
                      className={`truncate px-3 ${u.approvalStatus === 'REJECTED' ? 'text-stone-600' : 'text-stone-500'}`}
                      title={access || undefined}
                      data-testid={u.approvalStatus === 'APPROVED' || u.approvalStatus === 'DISABLED' ? `user-access-${u.id}` : undefined}
                    >
                      {access || <span className="text-stone-300">-</span>}
                    </td>
                    <td className="px-3 whitespace-nowrap text-stone-400">{u.createdAt?.slice(0, 10) ?? '-'}</td>
                    {/* ⋮ stays in view while the table scrolls sideways on phones */}
                    <td className="sticky right-0 bg-white px-2 text-right">
                      <RowMenu testId={`user-actions-${u.id}`} items={items} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {dialog?.kind === 'approve' && (
        <AccessDialog
          title={`가입 승인 · ${dialog.user.name}`}
          user={dialog.user}
          branches={branches}
          initial={{ role: 'VIEWER', allBranches: false, branchIds: [] }}
          requireReason={dialog.user.approvalStatus === 'REJECTED'}
          confirmLabel="승인 확정"
          onClose={() => setDialog(null)}
          onSubmit={(body, reason) =>
            run(
              `/admin/users/${dialog.user.id}/approve`,
              'POST',
              { ...body, ...(reason ? { reason } : {}) },
              `${dialog.user.name} 계정을 ${body.role}(으)로 승인했습니다.`,
            )
          }
        />
      )}
      {dialog?.kind === 'create' && (
        <CreateUserDialog
          branches={branches}
          onClose={() => setDialog(null)}
          onSubmit={(identity, body) =>
            run('/admin/users', 'POST', { ...identity, ...body }, `${identity.name} 계정을 ${body.role}(으)로 사전 등록했습니다.`)
          }
        />
      )}
      {dialog?.kind === 'edit' && (
        <AccessDialog
          title={`역할·지점 수정 · ${dialog.user.name}`}
          user={dialog.user}
          branches={branches}
          initial={accessOf(dialog.user, allIds, me.isSuperAdmin)}
          allowSuper={me.isSuperAdmin}
          lockRole={isLastActiveAdmin(users, dialog.user.id)}
          confirmLabel="저장"
          notice="역할·지점 권한을 바꾸면 해당 사용자는 모든 기기에서 즉시 로그아웃되며 다시 로그인해야 합니다."
          onClose={() => setDialog(null)}
          onSubmit={(body) => run(`/admin/users/${dialog.user.id}`, 'PATCH', body, `${dialog.user.name} 계정의 역할·지점을 저장했습니다.`)}
        />
      )}
      {dialog && (dialog.kind === 'reject' || dialog.kind === 'reopen' || dialog.kind === 'enable' || dialog.kind === 'disable') && (
        <ReasonDialog
          {...REASON_DIALOGS[dialog.kind]}
          userName={dialog.user.name}
          onClose={() => setDialog(null)}
          onConfirm={(reason) => {
            const id = dialog.user.id;
            const n = dialog.user.name;
            if (dialog.kind === 'reject') return run(`/admin/users/${id}/reject`, 'POST', { reason }, `${n} 가입 신청을 거절했습니다.`);
            if (dialog.kind === 'reopen') return run(`/admin/users/${id}/reopen`, 'POST', { reason }, `${n} 계정을 재심사(승인 대기)로 돌렸습니다.`);
            if (dialog.kind === 'enable')
              return run(`/admin/users/${id}`, 'PATCH', { approvalStatus: 'APPROVED', reason }, `${n} 계정을 재활성화했습니다.`);
            return run(`/admin/users/${id}`, 'PATCH', { approvalStatus: 'DISABLED' }, `${n} 계정을 비활성화했습니다.`);
          }}
        />
      )}
    </div>
  );
}

const REASON_DIALOGS = {
  reject: {
    title: '가입 거절',
    minLength: 5,
    message: '거절 사유는 신청자에게 공개되지 않는 내부 기록입니다 (5자 이상).',
    confirmLabel: '거절 확정',
    danger: true,
  },
  reopen: { title: '재심사', minLength: 1, message: '승인 대기(PENDING) 상태로 되돌립니다. 사유를 입력하세요.', confirmLabel: '재심사', danger: false },
  enable: { title: '재활성화', minLength: 1, message: '이전 역할·지점 권한으로 다시 승인됩니다. 사유를 입력하세요.', confirmLabel: '재활성화', danger: false },
  disable: {
    title: '계정 비활성화',
    minLength: 0,
    message: '비활성화하면 해당 사용자는 모든 기기에서 즉시 로그아웃되며 로그인할 수 없습니다.',
    confirmLabel: '비활성화',
    danger: true,
  },
} as const;

/**
 * Role badges: neutral and distinct from each other, never sand (selected states only) or wine (key actions only).
 * 슈퍼관리자 slate, ADMIN stone, MANAGER/VIEWER plain outline.
 */
function roleBadgeClass(u: AdminUser) {
  if (u.isSuperAdmin) return 'bg-slate-200 text-slate-700';
  if (u.role === 'ADMIN') return 'bg-stone-100 text-stone-700';
  return 'border border-stone-300 bg-white text-stone-600';
}

type RowMenuItem = { testId: string; label: string; onSelect: () => void; danger?: boolean; disabled?: boolean; title?: string };

/** ⋮ row actions: opens under the button (fixed, so the scrolling table never clips it); ↑/↓, Esc, outside click. */
function RowMenu({ testId, items }: { testId: string; items: RowMenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = (refocus = false) => {
    setPos(null);
    if (refocus) btnRef.current?.focus();
  };
  const menuRef = useDialogLayer(pos !== null, () => close(true), { trap: false });
  const open = pos !== null;
  const menuRefMotion = useCallback(
    (el: HTMLDivElement | null) => {
      menuRef.current = el;
      const done = menuMotion(el);
      return () => {
        menuRef.current = null;
        done?.();
      };
    },
    [menuRef],
  );
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [open, menuRef]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    // Fixed menu: follow the button when the page or the table scrolls; a resize closes it.
    const follow = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 4, right: Math.max(8, document.documentElement.clientWidth - r.right) });
    };
    const onResize = () => close();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', follow, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', follow, true);
    };
  }, [open, menuRef]);
  function onKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])')];
    const i = list.indexOf(document.activeElement as HTMLElement);
    list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
  }
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid={testId}
        aria-label="사용자 작업"
        title="사용자 작업"
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        aria-controls={pos ? menuId : undefined}
        onClick={(e) => {
          if (pos) return close();
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: r.bottom + 4, right: Math.max(8, document.documentElement.clientWidth - r.right) });
        }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900"
      >
        <EllipsisVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      {pos && (
        <div
          ref={menuRefMotion}
          id={menuId}
          role="menu"
          aria-label="사용자 작업"
          onKeyDown={onKey}
          style={{ top: pos.top, right: pos.right }}
          className="motion-menu fixed z-50 min-w-36 rounded-xl border border-[#E7E2DA] bg-white py-1 text-left shadow-xl"
        >
          {items.map((it) => (
            <button
              key={it.testId}
              type="button"
              role="menuitem"
              data-testid={it.testId}
              disabled={it.disabled}
              title={it.title}
              onClick={() => {
                close();
                it.onSelect();
              }}
              className={`block w-full px-3 py-2 text-left text-xs font-semibold whitespace-nowrap focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${
                it.danger ? 'text-rose-700 hover:bg-rose-50 focus:bg-rose-50' : 'text-stone-700 hover:bg-stone-50 focus:bg-stone-50'
              }`}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function useSubmit<A extends unknown[]>(fn: (...args: A) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(...args: A) {
    setBusy(true);
    setError(null);
    try {
      await fn(...args);
    } catch (e) {
      setError(formatApiError(e));
      setBusy(false);
    }
  }
  return { busy, error, setError, submit };
}

function ReasonDialog({
  title,
  message,
  minLength,
  confirmLabel,
  danger,
  userName,
  onClose,
  onConfirm,
}: {
  title: string;
  message: string;
  minLength: number;
  confirmLabel: string;
  danger: boolean;
  userName: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const { busy, error, submit } = useSubmit(onConfirm);
  const ok = reason.trim().length >= minLength;
  return (
    <ModalFrame title={`${title} · ${userName}`} onClose={onClose} busy={busy} testId="user-reason-dialog">
      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {error}
        </div>
      )}
      <p className="text-stone-600">{message}</p>
      {minLength > 0 && (
        <textarea
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="사유"
          data-testid="user-reason-input"
          className="w-full rounded-lg border border-stone-200 px-2.5 py-2"
        />
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold">
          취소
        </button>
        <button
          type="button"
          disabled={!ok || busy}
          onClick={() => void submit(reason.trim())}
          data-testid="user-reason-confirm"
          className={`rounded-lg px-3.5 py-1.5 font-semibold text-white disabled:opacity-40 ${danger ? 'bg-rose-700' : 'bg-[#8B2635]'}`}
        >
          {busy ? '처리 중...' : confirmLabel}
        </button>
      </div>
    </ModalFrame>
  );
}

/** Role + branch access picker shared by the approve and edit dialogs. */
function AccessDialog({
  title,
  user,
  branches,
  initial,
  lockRole = false,
  allowSuper = false,
  requireReason = false,
  confirmLabel,
  notice,
  children,
  validate,
  onClose,
  onSubmit,
}: {
  title: string;
  user?: AdminUser;
  children?: ReactNode;
  /** Extra checks before save: the message, and the data-testid of the field to mark. */
  validate?: () => { error: string; field: string } | null;
  branches: Branch[];
  initial: Access;
  lockRole?: boolean;
  /** Super admin editing: offers the SUPER ADMIN choice (role ADMIN + isSuperAdmin). */
  allowSuper?: boolean;
  requireReason?: boolean;
  confirmLabel: string;
  notice?: string;
  onClose: () => void;
  onSubmit: (body: Exclude<ReturnType<typeof accessBody>, { error: string }>['body'], reason: string) => Promise<void>;
}) {
  const [access, setAccess] = useState<Access>(initial);
  const [reason, setReason] = useState('');
  const { busy, error, setError, submit } = useSubmit(onSubmit);
  const set = (patch: Partial<Access>) => {
    setError(null);
    // The branch picker's checkboxes live outside its trigger, so the typing listener cannot clear its mark.
    document.querySelector('[data-testid="branch-multiselect-trigger"][data-invalid]')?.removeAttribute('data-invalid');
    setAccess((a) => ({ ...a, ...patch }));
  };

  function confirm(e: ReactMouseEvent<HTMLButtonElement>) {
    const panel = e.currentTarget.closest('.motion-pop');
    // Blocked: the message shows in the dialog, the field gets a red border and the dialog shakes.
    const reject = (message: string, field: string) => {
      rejectSave(panel, [panel?.querySelector(`[data-testid="${field}"]`)]);
      setError(message);
    };
    const invalid = validate?.();
    if (invalid) return reject(invalid.error, invalid.field);
    const r = accessBody(access);
    if ('error' in r) return reject(r.error, 'branch-multiselect-trigger');
    if (requireReason && !reason.trim()) return reject('거절된 계정을 직접 승인하려면 사유를 입력해 주세요.', 'approve-reason-input');
    void submit(r.body, reason.trim());
  }

  return (
    <ModalFrame title={title} onClose={onClose} busy={busy} testId="user-access-dialog">
      {user && (
        <p className="text-stone-500">
          {user.name} · {user.email ?? 'Kakao · 이메일 미제공'}
        </p>
      )}
      {children}
      {error && (
        <div role="alert" data-testid="user-access-error" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {error}
        </div>
      )}
      <fieldset className="space-y-1.5">
        <legend className="mb-1 font-semibold text-stone-700">역할</legend>
        <div className="flex flex-wrap gap-2">
          {([...(['VIEWER', 'MANAGER', 'ADMIN'] as const), ...(allowSuper ? (['SUPER_ADMIN'] as const) : [])] as const).map((r) => {
            const current = access.role === 'ADMIN' && access.superAdmin ? 'SUPER_ADMIN' : access.role;
            const locked = lockRole && r !== 'ADMIN' && r !== 'SUPER_ADMIN';
            return (
              <label
                key={r}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${
                  current === r ? 'border-(--select-fg)/40 bg-(--select-bg)' : 'border-stone-200'
                } ${locked ? 'cursor-not-allowed opacity-40' : ''}`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={current === r}
                  disabled={locked}
                  onChange={() =>
                    set(
                      r === 'SUPER_ADMIN'
                        ? { role: 'ADMIN', superAdmin: true }
                        : { role: r, ...(allowSuper ? { superAdmin: false } : {}) },
                    )
                  }
                  data-testid={`role-${r}`}
                  className="accent-(--select-fg)"
                />
                <span className="font-semibold">{r === 'SUPER_ADMIN' ? 'SUPER ADMIN' : r}</span>
                <span className="text-stone-500">{r === 'SUPER_ADMIN' ? SUPER_ADMIN_LABEL : ROLE_LABEL[r]}</span>
              </label>
            );
          })}
        </div>
        {lockRole && <p className="text-[11px] font-semibold text-amber-700">{LAST_ADMIN_MESSAGE}</p>}
      </fieldset>

      <fieldset className="space-y-1.5">
        <legend className="mb-1 font-semibold text-stone-700">지점 접근 권한</legend>
        {access.role === 'ADMIN' ? (
          <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-500" data-testid="admin-all-branches-note">
            ADMIN은 항상 전 지점에 접근합니다.
          </p>
        ) : (
          <>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={access.allBranches}
                onChange={(e) => set({ allBranches: e.target.checked })}
                data-testid="all-branches-checkbox"
                className="h-4 w-4 accent-(--select-fg)"
              />
              <span className="font-semibold">전체 지점</span>
              <span className="text-[11px] text-stone-400">(현재 등록된 모든 지점 — 이후 신설 지점은 자동 포함되지 않음)</span>
            </label>
            {!access.allBranches && (
              <>
                <BranchMultiSelect
                  branches={branches}
                  selectedIds={access.branchIds}
                  onChange={(ids) => set({ branchIds: ids })}
                  emptyLabel="지점을 선택하세요"
                />
                <div className="flex flex-wrap gap-1" data-testid="selected-branch-chips">
                  {access.branchIds.map((id) => (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
                      {branches.find((b) => b.id === id)?.nameI18n.ko ?? id.slice(0, 8)}
                      <button
                        type="button"
                        onClick={() => set({ branchIds: access.branchIds.filter((x) => x !== id) })}
                        aria-label={`${branches.find((b) => b.id === id)?.nameI18n.ko ?? id} 제거`}
                        className="rounded-full text-stone-400 hover:text-stone-700"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </fieldset>

      {requireReason && (
        <input
          type="text"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="직접 승인 사유 (필수)"
          data-testid="approve-reason-input"
          className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
        />
      )}
      {notice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900">{notice}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold">
          취소
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={confirm}
          data-testid="user-access-confirm"
          className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '저장 중...' : confirmLabel}
        </button>
      </div>
    </ModalFrame>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

/** Pre-register a staff account (`POST /admin/users`, immediately APPROVED; linked on first OAuth login with this email). */
function CreateUserDialog({
  branches,
  onClose,
  onSubmit,
}: {
  branches: Branch[];
  onClose: () => void;
  onSubmit: (identity: { email: string; name: string }, body: AccessBody) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const identity = { email: email.trim().toLowerCase(), name: name.trim() };
  return (
    <AccessDialog
      title="사전 계정 등록"
      branches={branches}
      initial={{ role: 'VIEWER', allBranches: false, branchIds: [] }}
      confirmLabel="등록"
      notice="등록 즉시 승인(APPROVED) 상태가 되며, 해당 이메일로 Google·Kakao 첫 로그인 시 이 계정에 연결됩니다."
      validate={() =>
        !EMAIL_RE.test(identity.email)
          ? { error: '올바른 이메일 주소를 입력해 주세요.', field: 'create-user-email' }
          : !identity.name
            ? { error: '이름을 입력해 주세요.', field: 'create-user-name' }
            : null
      }
      onClose={onClose}
      onSubmit={(body) => onSubmit(identity, body)}
    >
      <label className="block space-y-1">
        <span className="font-semibold text-stone-700">이메일</span>
        <input
          type="email"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="create-user-email"
          className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
        />
      </label>
      <label className="block space-y-1">
        <span className="font-semibold text-stone-700">이름</span>
        <input
          type="text"
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          data-testid="create-user-name"
          className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5"
        />
      </label>
    </AccessDialog>
  );
}
