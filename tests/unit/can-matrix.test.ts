import { describe, expect, it } from 'vitest';
import { ApiError, formatApiError } from '../../src/api/client';
import type { AdminMe } from '../../src/api/queries';
import { canDo, type CanAction } from '../../src/features/auth/useCan';

const user = (role: AdminMe['role'], branchIds = ['b1']): AdminMe =>
  ({ id: 'u', email: 'e', name: 'n', role, approvalStatus: 'APPROVED', providers: ['google'], branchIds }) as AdminMe;
const admin = user('ADMIN', []);
const manager = user('MANAGER');
const viewer = user('VIEWER');

describe('canDo action matrix (console-spec 5.3 4)', () => {
  const branchWrites: CanAction[] = ['reservation.edit', 'deposit.void', 'deposit.refund', 'email.sendTemplate', 'slot.edit', 'branch.edit'];

  it.each(branchWrites)('%s: ADMIN any branch, MANAGER assigned branch only, VIEWER never', (a) => {
    expect(canDo(admin, a, { branchId: 'b9' })).toBe(true);
    expect(canDo(manager, a, { branchId: 'b1' })).toBe(true);
    expect(canDo(manager, a, { branchId: 'b2' })).toBe(false);
    expect(canDo(manager, a)).toBe(false);
    expect(canDo(viewer, a, { branchId: 'b1' })).toBe(false);
  });

  it.each(['reservation.restoreNoShow', 'branch.create', 'branch.telegramChatId', 'holiday.manage', 'telegramChannel.manage', 'user.manage', 'activityLog.view'] as CanAction[])(
    '%s is ADMIN only',
    (a) => {
      expect(canDo(admin, a)).toBe(true);
      expect(canDo(manager, a, { branchId: 'b1' })).toBe(false);
      expect(canDo(viewer, a)).toBe(false);
    },
  );

  it('mail templates: ADMIN only (managers read and send)', () => {
    expect(canDo(admin, 'mailTemplate.create')).toBe(true);
    expect(canDo(manager, 'mailTemplate.create')).toBe(false);
    expect(canDo(manager, 'mailTemplate.delete', { branchId: 'b1' })).toBe(false);
    expect(canDo(viewer, 'mailTemplate.edit')).toBe(false);
  });

  it('read mark is allowed for VIEWER on assigned branches', () => {
    expect(canDo(viewer, 'reservation.readMark', { branchId: 'b1' })).toBe(true);
    expect(canDo(viewer, 'reservation.readMark', { branchId: 'b2' })).toBe(false);
  });

  it('transfer needs both branches and a different target', () => {
    const m = user('MANAGER', ['b1', 'b2']);
    expect(canDo(m, 'reservation.transfer', { branchId: 'b1', targetBranchId: 'b2' })).toBe(true);
    expect(canDo(m, 'reservation.transfer', { branchId: 'b1', targetBranchId: 'b1' })).toBe(false);
    expect(canDo(m, 'reservation.transfer', { branchId: 'b1', targetBranchId: 'b3' })).toBe(false);
    expect(canDo(admin, 'reservation.transfer', { branchId: 'b1', targetBranchId: 'b3' })).toBe(true);
    expect(canDo(viewer, 'reservation.transfer', { branchId: 'b1', targetBranchId: 'b1' })).toBe(false);
    expect(canDo(undefined, 'reservation.edit', { branchId: 'b1' })).toBe(false);
  });

  it('RATE_LIMITED shows the wait time when known', () => {
    expect(formatApiError(new ApiError(429, 'RATE_LIMITED', 'x', { retryAfter: 12 }))).toBe('요청이 너무 많습니다. 12초 후 다시 시도해 주세요.');
    expect(formatApiError(new ApiError(429, 'RATE_LIMITED', 'x'))).toBe('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  });
});
