import type { AdminMe } from '../../api/queries';

export function useCan(me: AdminMe | undefined) {
  const isAdmin = me?.role === 'ADMIN';
  const isManagerOrAbove = me?.role === 'ADMIN' || me?.role === 'MANAGER';
  const canAccessBranch = (branchId: string) =>
    Boolean(isAdmin || me?.branchIds.includes(branchId));

  return {
    isAdmin,
    isManagerOrAbove,
    canCreateReservation: isManagerOrAbove,
    canEditReservation: (branchId: string) => isManagerOrAbove && canAccessBranch(branchId),
    canRestoreNoShow: isAdmin,
    canTransferToBranch: (fromBranchId: string, toBranchId: string) =>
      isManagerOrAbove &&
      fromBranchId !== toBranchId &&
      canAccessBranch(fromBranchId) &&
      canAccessBranch(toBranchId),
    canAccessBranch,
  };
}
