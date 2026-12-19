import type { AdminMe } from '../../api/queries';

// Super admin is an ADMIN with is_super_admin (API stores a flag, not a fourth role).
export const ROLE_LABEL: Record<AdminMe['role'], string> = { ADMIN: '관리자', MANAGER: '지점관리자', VIEWER: '열람전용' };
export const SUPER_ADMIN_LABEL = '슈퍼관리자';

export function roleLabel(role: AdminMe['role'], isSuperAdmin?: boolean): string {
  return role === 'ADMIN' && isSuperAdmin ? SUPER_ADMIN_LABEL : ROLE_LABEL[role];
}

// Test mode role choices (API TEST_ROLES; SUPER_ADMIN = ADMIN + super admin flag).
export const TEST_ROLE_LABEL: Record<NonNullable<AdminMe['testRole']>, string> = {
  VIEWER: ROLE_LABEL.VIEWER,
  MANAGER: ROLE_LABEL.MANAGER,
  ADMIN: ROLE_LABEL.ADMIN,
  SUPER_ADMIN: SUPER_ADMIN_LABEL,
};
