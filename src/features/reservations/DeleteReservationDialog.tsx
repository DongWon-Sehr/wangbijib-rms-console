import { useState } from 'react';
import { useDeleteReservation, type AdminReservationDetail } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { DANGER_BTN, DangerGroupHeading, DialogButtons, DialogError, dialogErrorMessage } from './DepositPanel';

/** Danger Zone group (ADMIN only, caller gates): permanent delete, confirmed by typing the reservation code. */
export function DeleteReservationAction({ d, onDeleted }: { d: AdminReservationDetail; onDeleted: () => void }) {
  const mut = useDeleteReservation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toUpperCase() === d.reservationCode.toUpperCase();

  async function run() {
    setError(null);
    try {
      await mut.mutateAsync(d.id);
      setOpen(false);
      onDeleted();
    } catch (err) {
      setError(dialogErrorMessage(err));
    }
  }

  return (
    <div data-testid="danger-delete" className="space-y-2 border-t border-red-200 pt-3">
      <DangerGroupHeading title="예약 삭제" note="테스트 예약 등을 영구 삭제합니다. 되돌릴 수 없습니다." />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setTyped('');
            setError(null);
            setOpen(true);
          }}
          data-testid="delete-reservation-btn"
          className={DANGER_BTN}
        >
          예약 삭제
        </button>
      </div>

      {open && (
        <ModalFrame title="예약 삭제" onClose={() => setOpen(false)} busy={mut.isPending} testId="delete-reservation-dialog">
          <DialogError message={error} onRefresh={() => setOpen(false)} />
          <p className="font-semibold text-stone-900">
            {d.reservationCode} · {d.guestName} · {d.pax}명 예약을 영구 삭제합니다.
          </p>
          <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="delete-reservation-effect">
            예약과 결제 기록·메일/텔레그램 기록이 함께 지워지고 목록·캘린더·통계에서 빠집니다. 되돌릴 수 없습니다. 고객 메일과
            텔레그램은 보내지 않습니다. 예약금이 잡혀 있거나 받은 예약금이 남아 있으면 먼저
            취소·환불하세요. 환불한 뒤에도 정산할 금액이 있으면 정산에서 해당 월을 확정해야 삭제할 수 있습니다.
          </p>
          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">확인을 위해 예약번호 {d.reservationCode} 를 입력하세요</span>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              data-testid="delete-reservation-code-input"
              className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
            />
          </label>
          <DialogButtons
            busy={mut.isPending}
            disabled={!matches}
            onClose={() => setOpen(false)}
            confirmLabel="영구 삭제"
            testId="delete-reservation-confirm"
            onConfirm={() => void run()}
          />
        </ModalFrame>
      )}
    </div>
  );
}
