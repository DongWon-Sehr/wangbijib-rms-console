import { X } from 'lucide-react';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { useCreateAdminReservation, type PublicBranch } from '../../api/queries';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { addDaysYmd, getTodayKst } from '../../utils/kst';
import { guestNameError, normalizeGuestName } from './guestName';
import { SlotSelect } from './SlotSelect';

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
  const [slotTime, setSlotTime] = useState('');
  const [locale, setLocale] = useState<'en' | 'ko' | 'ja' | 'zh'>('en');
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
  const nameError = guestName ? guestNameError(guestName) : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const chosenBranchId = branchId || branches[0]?.id;
    if (!chosenBranchId || nameError) return;

    try {
      const created = await createMut.mutateAsync({
        idempotencyKey: crypto.randomUUID(),
        body: {
          branchId: chosenBranchId,
          reservedDate,
          slotTime,
          pax,
          guestName: normalizeGuestName(guestName),
          guestEmail,
          guestPhone,
          locale,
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
      <div ref={panelRef} tabIndex={-1} className="flex max-h-full w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl outline-none">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id="create-reservation-title" className="text-base font-bold text-stone-900">수동 예약 등록</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-5 text-xs">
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
              <span className="font-semibold text-stone-700">시간 (잔여)</span>
              <SlotSelect
                branchId={branchId || branches[0]?.id || ''}
                date={reservedDate}
                value={slotTime}
                onChange={setSlotTime}
                allowFull={allowOverbooking}
                testId="create-slot-select"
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
              aria-invalid={Boolean(nameError)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2"
              required
            />
            {nameError && (
              <span role="alert" data-testid="create-guest-name-error" className="block text-red-700">
                {nameError}
              </span>
            )}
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
            <span className="font-semibold text-stone-700">고객 언어 (메일 발송 언어)</span>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as typeof locale)}
              data-testid="create-locale-select"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2"
            >
              <option value="en">English (en)</option>
              <option value="ko">한국어 (ko)</option>
              <option value="ja">日本語 (ja)</option>
              <option value="zh">中文 (zh)</option>
            </select>
          </label>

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

          <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-600">
            관리자 생성 예약은 즉시 확정되며 보증금(PayPal)이 적용되지 않습니다. 고객 이메일로 확정 메일과 관리 링크가 발송됩니다.
          </p>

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
              disabled={createMut.isPending || Boolean(nameError)}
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
