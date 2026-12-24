import { toKstDateTime } from '../../utils/kst';

export type PendingPaxChange = { pax: number; depositAmountUsd: number; expiresAt: string } | null | undefined;

/** `HH:mm` (KST) payment deadline of a pending party-size change. */
export const pendingPaxDue = (p: NonNullable<PendingPaxChange>) => toKstDateTime(p.expiresAt).slice(11, 16);

/** "인원 변경 결제 대기" marker: a bigger party waits for the guest's deposit; unpaid by the deadline, the current party stays. */
export function PendingPaxBadge({
  pax,
  pending,
  className = 'px-2 text-[11px]',
}: {
  pax: number;
  pending: PendingPaxChange;
  className?: string;
}) {
  if (!pending) return null;
  return (
    <span
      data-testid="pending-pax-badge"
      title={`고객이 예약금을 결제하면 ${pending.pax}명으로 바뀝니다. 미결제 시 ${pax}명 유지`}
      className={`inline-block whitespace-nowrap rounded-full border border-dashed border-amber-400 bg-amber-50 py-0.5 leading-4 font-semibold text-amber-800 ${className}`}
    >
      인원 변경 결제 대기 {pax}→{pending.pax}명 · {pendingPaxDue(pending)}까지
    </span>
  );
}
