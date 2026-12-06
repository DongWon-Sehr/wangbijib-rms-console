import { describe, expect, it } from 'vitest';
import { accessBody, accessOf, isLastActiveAdmin, type AdminUser } from '../../src/features/settings/users';

const user = (patch: Partial<AdminUser>): AdminUser => ({
  id: 'u1',
  email: 'a@w.com',
  name: 'A',
  role: 'VIEWER',
  approvalStatus: 'APPROVED',
  branchIds: [],
  ...patch,
});

describe('user access body', () => {
  it('ADMIN sends role only (all branches implied)', () => {
    expect(accessBody({ role: 'ADMIN', allBranches: false, branchIds: [] })).toEqual({ body: { role: 'ADMIN' } });
  });
  it('all branches sends allBranches: true', () => {
    expect(accessBody({ role: 'VIEWER', allBranches: true, branchIds: ['b1'] })).toEqual({
      body: { role: 'VIEWER', allBranches: true },
    });
  });
  it('selected branches send branchIds', () => {
    expect(accessBody({ role: 'MANAGER', allBranches: false, branchIds: ['b1', 'b2'] })).toEqual({
      body: { role: 'MANAGER', branchIds: ['b1', 'b2'] },
    });
  });
  it.each(['MANAGER', 'VIEWER'] as const)('%s without any branch is rejected', (role) => {
    expect(accessBody({ role, allBranches: false, branchIds: [] })).toHaveProperty('error');
  });
});

describe('accessOf / last admin', () => {
  it('detects all-branch access from branchIds', () => {
    expect(accessOf(user({ branchIds: ['b2', 'b1'] }), ['b1', 'b2'])).toEqual({ role: 'VIEWER', allBranches: true, branchIds: [] });
    expect(accessOf(user({ branchIds: ['b1'] }), ['b1', 'b2'])).toEqual({ role: 'VIEWER', allBranches: false, branchIds: ['b1'] });
  });
  it('flags only the single APPROVED ADMIN', () => {
    const users = [
      user({ id: 'a1', role: 'ADMIN' }),
      user({ id: 'a2', role: 'ADMIN', approvalStatus: 'DISABLED' }),
      user({ id: 'v1' }),
    ];
    expect(isLastActiveAdmin(users, 'a1')).toBe(true);
    expect(isLastActiveAdmin(users, 'v1')).toBe(false);
    expect(isLastActiveAdmin([...users, user({ id: 'a3', role: 'ADMIN' })], 'a1')).toBe(false);
  });
});
