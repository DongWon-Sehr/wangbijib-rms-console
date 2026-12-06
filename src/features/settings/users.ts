export type Role = 'ADMIN' | 'MANAGER' | 'VIEWER';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISABLED';

export interface AdminUser {
  id: string;
  email: string | null;
  name: string;
  role: Role;
  isSuperAdmin?: boolean;
  approvalStatus: ApprovalStatus;
  branchIds: string[];
  approvedAt?: string | null;
  rejectedReason?: string | null;
  rejectedAt?: string | null;
  createdAt?: string;
}

export interface Access {
  role: Role;
  /** Sent only when the actor may change it (super admin editing an account); undefined = leave as is. */
  superAdmin?: boolean;
  allBranches: boolean;
  branchIds: string[];
}

export type AccessBody =
  | { role: 'ADMIN'; isSuperAdmin?: boolean }
  | { role: Role; allBranches: true }
  | { role: Role; branchIds: string[] };

/** Request body for approve / PATCH (API 8.3). ADMIN implies every branch, so no branch fields. */
export function accessBody(a: Access): { body: AccessBody } | { error: string } {
  if (a.role === 'ADMIN') return { body: { role: 'ADMIN', ...(a.superAdmin !== undefined ? { isSuperAdmin: a.superAdmin } : {}) } };
  if (a.allBranches) return { body: { role: a.role, allBranches: true } };
  if (a.branchIds.length === 0) return { error: '접근 가능한 지점을 1개 이상 선택하거나 전체 지점을 선택해 주세요.' };
  return { body: { role: a.role, branchIds: a.branchIds } };
}

/** Current access of an existing user, for the edit dialog. */
export function accessOf(user: AdminUser, allBranchIds: string[], canSetSuper = false): Access {
  const has = new Set(user.branchIds);
  const all = allBranchIds.length > 0 && allBranchIds.every((id) => has.has(id));
  return {
    role: user.role,
    ...(canSetSuper ? { superAdmin: !!user.isSuperAdmin } : {}),
    allBranches: all,
    branchIds: all ? [] : user.branchIds,
  };
}

export const SUPER_ADMIN_ONLY_MESSAGE = '슈퍼관리자 계정은 슈퍼관리자만 변경할 수 있습니다.';

/** The only APPROVED ADMIN cannot be demoted or disabled (API 409 LAST_ADMIN_PROTECTED). */
export function isLastActiveAdmin(users: AdminUser[], userId: string): boolean {
  const admins = users.filter((u) => u.role === 'ADMIN' && u.approvalStatus === 'APPROVED');
  return admins.length === 1 && admins[0]!.id === userId;
}

export const LAST_ADMIN_MESSAGE = '최소 1명의 활성 ADMIN 계정이 유지되어야 합니다.';
