import { toKstDateTime } from '../../utils/kst';

/** "변경 문의중" marker: a 지점 변경 요청 mail was sent and the guest has not answered yet. Nothing when absent. */
export function TransferRequestBadge({
  requestedAt,
  className = 'px-2 text-[11px]',
}: {
  requestedAt?: string | null;
  className?: string;
}) {
  if (!requestedAt) return null;
  const when = toKstDateTime(requestedAt).slice(0, 16);
  return (
    <span
      data-testid="transfer-requested-badge"
      title={`지점 변경 요청 메일 발송 ${when} — 손님 답변 대기`}
      className={`inline-block whitespace-nowrap rounded-full border border-dashed border-stone-400 bg-white py-0.5 leading-4 font-semibold text-stone-700 ${className}`}
    >
      변경 문의중
    </span>
  );
}
