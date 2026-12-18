import { ModalFrame } from '../../components/ui/ModalFrame';

export type StatusAction = 'CANCEL' | 'NO_SHOW' | 'RESTORE_NO_SHOW' | 'RESTORE_CANCELLED';

// What goes out the moment the change is saved (API notifyReservation per status).
const ACTIONS: Record<StatusAction, { title: string; label: string; effect: string; reasonRequired: boolean }> = {
  CANCEL: {
    title: '예약 취소',
    label: '예약 취소',
    effect: '고객에게 취소 메일, 지점·통합 예약알림 텔레그램이 즉시 발송됩니다. 슬롯은 다시 예약 가능해집니다.',
    reasonRequired: false,
  },
  NO_SHOW: {
    title: '노쇼 확정',
    label: '노쇼 확정',
    effect: '지점·통합 예약알림 텔레그램이 즉시 발송됩니다. 고객 메일은 나가지 않습니다.',
    reasonRequired: false,
  },
  RESTORE_NO_SHOW: {
    title: '노쇼 → 확정 복구',
    label: '확정 복구',
    effect: '알림은 발송되지 않습니다.',
    reasonRequired: true,
  },
  RESTORE_CANCELLED: {
    title: '취소 → 확정 복구',
    label: '취소 복구',
    effect:
      '고객에게 예약 확정 메일, 지점·통합 예약알림 텔레그램이 즉시 발송됩니다. 슬롯 정원이 차 있으면 복구되지 않습니다. 이미 처리된 예약금(가승인 해제·승인)은 되돌려지지 않습니다. 승인(청구)된 예약금은 Danger Zone의 [환불]로 따로 처리하세요.',
    reasonRequired: true,
  },
};

export function ConfirmStatusDialog({
  action,
  reservationCode,
  guestName,
  reason,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  action: StatusAction;
  reservationCode: string;
  guestName: string;
  reason: string;
  busy: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const a = ACTIONS[action];
  const missingReason = a.reasonRequired && !reason.trim();
  return (
    <ModalFrame title={a.title} onClose={onClose} busy={busy} testId="confirm-status-dialog">
      <p className="text-stone-800">
        <span className="font-semibold">{reservationCode}</span> · {guestName}
      </p>
      <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="confirm-status-effect">
        {a.effect}
      </p>
      <p className="text-stone-600">
        사유: <span data-testid="confirm-status-reason">{reason.trim() || '(없음)'}</span>
      </p>
      {missingReason && (
        <p role="alert" className="text-red-700">
          사유를 입력해야 합니다. 창을 닫고 사유 입력란을 채워 주세요.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
        >
          닫기
        </button>
        <button
          type="button"
          disabled={busy || missingReason}
          onClick={onConfirm}
          data-testid="confirm-status-submit"
          className="rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
        >
          {busy ? '처리 중...' : `${a.label} 확인`}
        </button>
      </div>
    </ModalFrame>
  );
}
