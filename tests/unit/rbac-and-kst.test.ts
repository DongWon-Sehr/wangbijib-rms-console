import { describe, expect, it } from 'vitest';
import { ApiError, formatApiError } from '../../src/api/client';
import { useCan } from '../../src/features/auth/useCan';
import { addDaysYmd, getMonthRange, shiftMonth } from '../../src/utils/kst';

describe('Console RBAC & KST utilities', () => {
  it('enforces role and branch permissions in useCan', () => {
    const admin = useCan({
      id: 'u1',
      email: 'a@w.com',
      name: 'Admin',
      role: 'ADMIN',
      approvalStatus: 'APPROVED',
      providers: ['google'],
      branchIds: ['b1', 'b2'],
    });
    expect(admin.canCreateReservation).toBe(true);
    expect(admin.canRestoreNoShow).toBe(true);
    expect(admin.canTransferToBranch('b1', 'b2')).toBe(true);
    expect(admin.canTransferToBranch('b1', 'b1')).toBe(false);

    const viewer = useCan({
      id: 'u2',
      email: 'v@w.com',
      name: 'Viewer',
      role: 'VIEWER',
      approvalStatus: 'APPROVED',
      providers: ['kakao'],
      branchIds: ['b1'],
    });
    expect(viewer.canCreateReservation).toBe(false);
    expect(viewer.canEditReservation('b1')).toBe(false);
    expect(viewer.canAccessBranch('b1')).toBe(true);
    expect(viewer.canAccessBranch('b2')).toBe(false);
  });

  it('computes month ranges and shifts dates accurately', () => {
    expect(addDaysYmd('2026-12-30', 3)).toBe('2027-01-02');
    expect(getMonthRange('2026-02-15')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
      label: '2026년 2월',
    });
    expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-01');
  });

  it('maps API error codes to Korean messages', () => {
    expect(formatApiError(new ApiError(409, 'VERSION_CONFLICT', 'conflict'))).toContain('먼저 예약을 수정');
    expect(formatApiError(new ApiError(403, 'FORBIDDEN_BRANCH', 'denied'))).toContain('접근 권한');
  });
});
