import { X } from 'lucide-react';
import { useState } from 'react';
import { formatApiError } from '../../api/client';
import { useBookingPolicy, useCreateAdminReservation, type PublicBranch } from '../../api/queries';
import { RequiredMark } from '../../components/ui/RequiredMark';
import { Select } from '../../components/ui/Select';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { EMAIL_DROPDOWN_DOMAINS, suggestEmailCorrection } from '../../utils/emailTypo';
import { COUNTRY_DIAL_CODES, DEFAULT_COUNTRY_ISO, dialCodeOf, isValidE164, toE164 } from '../../utils/phone';
import { isCreateFormComplete, normalizeEmail } from './createReservationForm';
import { depositRequestTooLate, depositStartPax, depositTooLateMessage, depositUsdForPax } from './deposit';
import { guestNameError, normalizeGuestName } from './guestName';
import { SlotSelect } from './SlotSelect';
import { exitMotion } from '../../components/ui/motion';
import { DateInput } from '../../components/ui/DateInput';

const CUSTOM_DOMAIN = '__custom__';
const DOMAIN_OPTIONS = [
  ...EMAIL_DROPDOWN_DOMAINS.map((d) => ({ value: d, label: d })),
  { value: CUSTOM_DOMAIN, label: '직접 입력' },
];
const COUNTRY_OPTIONS = COUNTRY_DIAL_CODES.map((c) => ({ value: c.iso, label: `${c.name} ${c.dial}` })); // Korean name first, e.g. 대한민국 +82
const FLAGS = new Map(COUNTRY_DIAL_CODES.map((c) => [c.iso, c.flag]));

/** Split a full address into the local part and a dropdown/custom domain (booking site EmailInput rule). */
function splitEmail(full: string) {
  const at = full.indexOf('@');
  if (at === -1) return { local: full, choice: '', custom: '' };
  const domain = full.slice(at + 1).trim().toLowerCase();
  const known = (EMAIL_DROPDOWN_DOMAINS as readonly string[]).includes(domain);
  return { local: full.slice(0, at), choice: known ? domain : domain ? CUSTOM_DOMAIN : '', custom: known ? '' : domain };
}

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
  const policy = useBookingPolicy().data;
  // No defaults: staff pick every value (owner decision 2026.12.15).
  const [branchId, setBranchId] = useState('');
  const [reservedDate, setReservedDate] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [pax, setPax] = useState('');
  const [guestName, setGuestName] = useState('');
  const [emailLocal, setEmailLocal] = useState('');
  const [emailChoice, setEmailChoice] = useState('');
  const [emailCustom, setEmailCustom] = useState('');
  const [countryIso, setCountryIso] = useState(DEFAULT_COUNTRY_ISO);
  const [localPhone, setLocalPhone] = useState('');
  const [touched, setTouched] = useState({ email: false, phone: false });
  const [internalNotes, setInternalNotes] = useState('');
  const [allowOverbooking, setAllowOverbooking] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const panelRef = useDialogLayer(open, () => {
    if (!createMut.isPending) onClose();
  });

  if (!open) return null;
  const nameError = guestName ? guestNameError(guestName) : null;
  const emailDomain = (emailChoice === CUSTOM_DOMAIN ? emailCustom : emailChoice).trim().toLowerCase();
  const guestEmail = emailDomain ? `${emailLocal.trim()}@${emailDomain}` : emailLocal.trim();
  const normalizedEmail = normalizeEmail(guestEmail);
  const emailSuggestion = suggestEmailCorrection(guestEmail);
  const emailInvalid = touched.email && !normalizedEmail;
  const dialCode = dialCodeOf(countryIso);
  const guestPhone = toE164(dialCode, localPhone);
  const phoneInvalid = (touched.phone || localPhone.length > 0) && !isValidE164(guestPhone);
  const complete = isCreateFormComplete({
    branchId,
    reservedDate,
    slotTime,
    pax,
    guestName,
    guestEmail,
    dialCode,
    localPhone,
    allowOverbooking,
    reason,
  });
  const depositFrom = depositStartPax(policy);
  const depositTooLate = depositUsdForPax(Number(pax), policy) > 0 && depositRequestTooLate(reservedDate, slotTime);

  function setEmail(full: string) {
    const { local, choice, custom } = splitEmail(full);
    setEmailLocal(local);
    setEmailChoice(choice);
    setEmailCustom(custom);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!complete || !normalizedEmail || depositTooLate) return;

    try {
      const created = await createMut.mutateAsync({
        idempotencyKey: crypto.randomUUID(),
        body: {
          branchId,
          reservedDate,
          slotTime,
          pax: Number(pax),
          guestName: normalizeGuestName(guestName),
          guestEmail: normalizedEmail,
          guestPhone,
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
      ref={exitMotion}
      className="motion-backdrop sheet-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-reservation-title"
      data-testid="create-reservation-modal"
    >
      <div ref={panelRef} tabIndex={-1} className="motion-pop sheet flex max-h-full w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl outline-none">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 id="create-reservation-title" className="text-base font-bold text-stone-900">수동 예약 등록</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="rounded-full p-2.5 text-stone-500 hover:bg-black/5 sm:p-1.5">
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
            <span className="font-semibold text-stone-700">지점<RequiredMark /></span>
            <Select
              value={branchId}
              onChange={setBranchId}
              options={[{ value: '', label: '선택 없음' }, ...branches.map((b) => ({ value: b.id, label: b.nameI18n.ko }))]}
              data-testid="create-branch-select"
              className="w-full rounded-lg border-stone-300 bg-white px-3 py-2"
              required
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">날짜<RequiredMark /></span>
              <DateInput
                value={reservedDate}
                onChange={(e) => setReservedDate(e.target.value)}
                data-testid="create-date"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">시간 (잔여)<RequiredMark /></span>
              {branchId && reservedDate ? (
                <SlotSelect
                  branchId={branchId}
                  date={reservedDate}
                  value={slotTime}
                  onChange={setSlotTime}
                  allowFull={allowOverbooking}
                  testId="create-slot-select"
                />
              ) : (
                <Select
                  value=""
                  options={[]}
                  disabled
                  placeholder="시간 선택"
                  aria-label="시간 (지점·날짜를 먼저 고르세요)"
                  data-testid="create-slot-select"
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                />
              )}
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-stone-700">인원<RequiredMark /></span>
              <input
                type="number"
                min={1}
                max={100}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                data-testid="create-pax"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                required
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">고객명<RequiredMark /></span>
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

          <div className="space-y-1">
            <label htmlFor="create-guest-email" className="block font-semibold text-stone-700">
              이메일<RequiredMark />
            </label>
            <div
              className="grid grid-cols-[1fr_auto_1.2fr] items-center gap-1.5"
              onBlur={(e) => {
                // Moving between the local part and the domain is not leaving the field.
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTouched((t) => ({ ...t, email: true }));
              }}
            >
              <input
                id="create-guest-email"
                type="text"
                inputMode="email"
                autoComplete="off"
                value={emailLocal}
                onChange={(e) => (e.target.value.includes('@') ? setEmail(e.target.value) : setEmailLocal(e.target.value))}
                placeholder="jane.doe"
                aria-invalid={emailInvalid}
                aria-describedby={emailInvalid ? 'create-guest-email-error' : undefined}
                data-testid="create-guest-email"
                className="min-w-0 w-full rounded-lg border border-stone-300 px-3 py-2"
                required
              />
              <span className="font-mono font-bold text-stone-500">@</span>
              <Select
                value={emailChoice}
                onChange={setEmailChoice}
                options={DOMAIN_OPTIONS}
                placeholder="도메인 선택"
                aria-label="이메일 도메인"
                data-testid="create-email-domain"
                className="w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 py-2"
              />
            </div>
            {emailChoice === CUSTOM_DOMAIN && (
              <input
                type="text"
                inputMode="url"
                value={emailCustom}
                onChange={(e) => setEmailCustom(e.target.value.replace(/^@/, ''))}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                placeholder="example.com"
                aria-label="이메일 도메인 직접 입력"
                aria-invalid={emailInvalid}
                data-testid="create-email-custom-domain"
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            )}
            {emailInvalid && (
              <span id="create-guest-email-error" role="alert" className="block text-red-700">
                올바른 이메일 주소를 입력하세요.
              </span>
            )}
            {emailSuggestion && (
              <button
                type="button"
                onClick={() => setEmail(emailSuggestion)}
                data-testid="create-email-suggestion"
                className="block text-left text-amber-800 underline"
              >
                혹시 {emailSuggestion} 인가요?
              </button>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="create-guest-phone" className="block font-semibold text-stone-700">
              전화번호<RequiredMark />
            </label>
            <div
              className="flex gap-1.5"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTouched((t) => ({ ...t, phone: true }));
              }}
            >
              <Select
                value={countryIso}
                onChange={setCountryIso}
                options={COUNTRY_OPTIONS}
                searchable
                searchPlaceholder="국가명·국가번호 검색"
                renderOption={(o) => `${FLAGS.get(o.value) ?? ''} ${o.label}`}
                aria-label="국가 번호"
                data-testid="create-phone-country"
                className="w-40 shrink-0 truncate rounded-lg border border-stone-300 bg-white px-2.5 py-2"
              />
              <input
                id="create-guest-phone"
                type="tel"
                value={localPhone}
                onChange={(e) => setLocalPhone(e.target.value)}
                placeholder="4155550199"
                aria-invalid={phoneInvalid}
                aria-describedby={phoneInvalid ? 'create-guest-phone-error' : undefined}
                data-testid="create-guest-phone"
                className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2"
                required
              />
            </div>
            {phoneInvalid && (
              <span id="create-guest-phone-error" role="alert" className="block text-red-700">
                국가 번호를 고르고 번호를 입력하세요(앞자리 0은 빼도 됩니다).
              </span>
            )}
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

          <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-600">
            관리자 생성 예약은 즉시 확정되며 고객 이메일로 확정 메일과 관리 링크가 발송됩니다.
            {depositFrom == null ? (
              ' 예약금 구간이 없어 예약금이 적용되지 않습니다.'
            ) : (
              <>
                {depositFrom > 1 && ` ${depositFrom - 1}인 이하는 예약금이 적용되지 않습니다.`} {depositFrom}인 이상(예약금 구간에 해당하는 인원)은
                예약금 <b>결제 대기</b> 로 만들어지며, 고객에게 예약금 결제 요청 메일이 바로 발송되고, 1시간 안에 결제하지 않으면 예약이 자동
                취소됩니다. 예약금 대상 예약은 방문 2시간 전까지만 추가할 수 있습니다.
              </>
            )}
          </p>
          {depositTooLate && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="create-deposit-too-late">
              {depositTooLateMessage(policy)}
            </p>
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
              disabled={createMut.isPending || !complete || depositTooLate}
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
