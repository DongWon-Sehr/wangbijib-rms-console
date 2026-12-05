import { X } from 'lucide-react';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { useCreateAdminReservation, type PublicBranch } from '../../api/queries';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { addDaysYmd, getTodayKst } from '../../utils/kst';

interface CreateReservationModalProps {
  open: boolean;
  branches: PublicBranch[];
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function CreateReservationModal({
  open,
  branches,
  onClose,
  onCreated,
}: CreateReservationModalProps) {
  const createMut = useCreateAdminReservation();
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [reservedDate, setReservedDate] = useState(() => addDaysYmd(getTodayKst(), 1));
  const [slotTime, setSlotTime] = useState('18:00');
  const [pax, setPax] = useState(4);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('+821012345678');
  const [internalNotes, setInternalNotes] = useState('');
  const [allowOverbooking, setAllowOverbooking] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const panelRef = useDialogLayer(open, () => {
    if (!createMut.isPending) onClose();
  });

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const chosenBranchId = branchId || branches[0]?.id;
    if (!chosenBranchId) return;

    try {
      const created = await createMut.mutateAsync({
        idempotencyKey: crypto.randomUUID(),
        body: {
          branchId: chosenBranchId,
          reservedDate,
          slotTime,
          pax,
          guestName,
          guestEmail,
          guestPhone,
          locale: 'en',
          internalNotes: internalNotes.trim() || null,
          allowOverbooking,
          reason: reason.trim() || null,
        },
      });
      onCreated(created.id);
      onClose();
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-reservation-title"
      data-testid="create-reservation-modal"
    >
      <div ref={panelRef} tabIndex={-1} className="w-full max-w-lg rounded-2xl bg-white shadow-xl outline-none">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id="create-reservation-title" className="text-base font-bold text-stone-900">수동 예약 등록</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 p-5 text-xs">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
              {error}
            </div>
          )}

          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">지점</span>
            <select
              value={branchId || branches[0]?.id || ''}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2"
              required
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nameI18n.ko}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">날짜</span>
              <input
                type="date"
                value={reservedDate}
                onChange={(e) => setReservedDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">시간</span>
              <input
                type="text"
                value={slotTime}
                onChange={(e) => setSlotTime(e.target.value)}
                pattern="\d{2}:\d{2}"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">인원</span>
              <input
                type="number"
                min={1}
                max={100}
                value={pax}
                onChange={(e) => setPax(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                required
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">고객명</span>
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="예: Jane Doe"
              data-testid="create-guest-name"
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">이메일</span>
              <input
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                placeholder="guest@example.com"
                data-testid="create-guest-email"
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">전화번호 (E.164)</span>
              <input
                type="text"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                data-testid="create-guest-phone"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono"
                required
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">내부 메모</span>
            <textarea
              rows={2}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          </label>

          <label className="flex items-center gap-2 text-stone-700">
            <input
              type="checkbox"
              checked={allowOverbooking}
              onChange={(e) => setAllowOverbooking(e.target.checked)}
            />
            정원 초과 허용 (사유 필수)
          </label>
          {allowOverbooking && (
            <input
              type="text"
              placeholder="정원 초과 허용 사유 입력"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
            />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 px-4 py-2 font-semibold text-stone-700"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={createMut.isPending}
              data-testid="submit-create-btn"
              className="rounded-xl bg-[#8B2635] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {createMut.isPending ? '등록 중...' : '예약 등록'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
