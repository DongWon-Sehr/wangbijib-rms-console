import type { ReactNode } from 'react';
import type { AdminMe } from '../../api/queries';

/** Action matrix from console-spec 5.3 4) (`<Can>` / `useCan`). */
export type CanAction =
  | 'reservation.create'
  | 'reservation.edit'
  | 'reservation.transfer'
  | 'reservation.restoreNoShow'
  | 'reservation.readMark'
  | 'deposit.void'
  | 'deposit.refund'
  | 'deposit.retry'
  | 'email.sendTemplate'
  | 'telegram.resend'
  | 'slot.edit'
  | 'branch.edit'
  | 'branch.create'
  | 'branch.telegramChatId'
  | 'mailTemplate.create'
  | 'mailTemplate.edit'
  | 'mailTemplate.delete'
  | 'holiday.manage'
  | 'telegramChannel.manage'
  | 'user.manage'
  | 'activityLog.view';

export interface CanContext {
  branchId?: string;
  targetBranchId?: string;
}

const ADMIN_ONLY = new Set<CanAction>([
  'reservation.restoreNoShow',
  'branch.create',
  'branch.telegramChatId',
  'holiday.manage',
  'telegramChannel.manage',
  'user.manage',
  'activityLog.view',
]);
// MANAGER+ regardless of branch.
const MANAGER_ANY_BRANCH = new Set<CanAction>(['mailTemplate.create', 'mailTemplate.edit', 'mailTemplate.delete']);

export function canDo(me: AdminMe | undefined, action: CanAction, ctx: CanContext = {}): boolean {
  if (!me) return false;
  const isAdmin = me.role === 'ADMIN';
  const inBranch = (id?: string) => isAdmin || (id != null && me.branchIds.includes(id));
  if (action === 'reservation.readMark') return ctx.branchId ? inBranch(ctx.branchId) : true;
  if (ADMIN_ONLY.has(action)) return isAdmin;
  if (me.role === 'VIEWER') return false;
  if (MANAGER_ANY_BRANCH.has(action)) return true;
  if (action === 'reservation.create') return ctx.branchId ? inBranch(ctx.branchId) : true;
  if (action === 'reservation.transfer') {
    return (
      inBranch(ctx.branchId) &&
      (ctx.targetBranchId === undefined || (ctx.targetBranchId !== ctx.branchId && inBranch(ctx.targetBranchId)))
    );
  }
  // Remaining writes (edit, deposit, mail, telegram, slot, branch) need the resource branch.
  return inBranch(ctx.branchId);
}

/** Renders children only when the current user may perform `action` (optionally a fallback). */
export function Can({
  me,
  action,
  branchId,
  targetBranchId,
  fallback = null,
  children,
}: CanContext & { me: AdminMe | undefined; action: CanAction; fallback?: ReactNode; children: ReactNode }) {
  return canDo(me, action, { branchId, targetBranchId }) ? children : fallback;
}

export function useCan(me: AdminMe | undefined) {
  const isAdmin = me?.role === 'ADMIN';
  const isManagerOrAbove = me?.role === 'ADMIN' || me?.role === 'MANAGER';
  const canAccessBranch = (branchId: string) => Boolean(isAdmin || me?.branchIds.includes(branchId));

  return {
    can: (action: CanAction, ctx?: CanContext) => canDo(me, action, ctx),
    isAdmin,
    isManagerOrAbove,
    canCreateReservation: canDo(me, 'reservation.create'),
    canEditReservation: (branchId: string) => canDo(me, 'reservation.edit', { branchId }),
    canRestoreNoShow: canDo(me, 'reservation.restoreNoShow'),
    canTransferToBranch: (fromBranchId: string, toBranchId: string) =>
      canDo(me, 'reservation.transfer', { branchId: fromBranchId, targetBranchId: toBranchId }),
    canAccessBranch,
  };
}
