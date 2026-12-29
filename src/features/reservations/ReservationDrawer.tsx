import { ArrowRightLeft, Mail, X } from 'lucide-react';
import { useIsMutating } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { confirmDialog } from '../../components/ui/ConfirmDialog';
import { confirmDiscard, useUnsavedChangesGuard } from '../../components/ui/useUnsavedChangesGuard';
import { ApiError, formatApiError, isNetworkError } from '../../api/client';
import { CopyButton } from '../../components/ui/CopyButton';
import {
  DEPOSIT_MUTATION_KEY,
  useAdminReservationDetail,
  useBookingPolicy,
  useChangeReservationStatus,
  useCorrectEmailAndResend,
  useMarkReservationRead,
  useSendTemplateEmail,
  useTransferReservation,
  useClearTransferRequest,
  useUpdateAdminReservation,
  type AdminMe,
  type PublicBranch,
} from '../../api/queries';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { Select } from '../../components/ui/Select';
import { RequiredMark } from '../../components/ui/RequiredMark';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TransferRequestBadge } from '../../components/ui/TransferRequestBadge';
import { PendingPaxBadge, pendingPaxDue } from '../../components/ui/PendingPaxBadge';
import { toKstDateTime } from '../../utils/kst';
import { COUNTRY_DIAL_CODES, countryName, DEFAULT_COUNTRY_ISO, dialCodeOf, isValidE164, splitE164, toE164 } from '../../utils/phone';

const COUNTRY_OPTIONS = COUNTRY_DIAL_CODES.map((c) => ({ value: c.iso, label: `${c.name} ${c.dial}` })); // Korean name first, e.g. 대한민국 +82
const FLAGS = new Map(COUNTRY_DIAL_CODES.map((c) => [c.iso, c.flag]));
import { useCan } from '../auth/useCan';
import {
  depositRequestTooLate,
  depositTooLateMessage,
  depositUsdForPax,
  formatUsd,
  isNoShowWindowOpen,
  requiresReauthorization,
  type DepositAction,
} from './deposit';
import {
  DANGER_BTN,
  DangerGroupHeading,
  DepositActions,
  DepositPanel,
  depositResultNotice,
  DialogError,
  dialogErrorMessage,
  UNCERTAIN_PAYMENT_MESSAGE,
  type DepositProcessing,
} from './DepositPanel';
import { ConfirmStatusDialog, type StatusAction } from './ConfirmStatusDialog';
import { DepositStatusDialog } from './DepositStatusDialog';
import { isValidPax } from './createReservationForm';
import { guestNameError, normalizeGuestName } from './guestName';
import { SendTemplateDialog } from './SendTemplateDialog';
import { SlotSelect } from './SlotSelect';
import { NotificationLogTimeline } from './NotificationLogTimeline';
import { LegacyTransitionBox } from './LegacyTransitionBox';
import { DeleteReservationAction } from './DeleteReservationDialog';
import { Spinner } from '../../components/ui/Spinner';
import { exitMotion, rejectSave } from '../../components/ui/motion';
import { DateInput } from '../../components/ui/DateInput';


interface ReservationDrawerProps {
  reservationId: string | null;
  me: AdminMe;
  branches: PublicBranch[];
  /** `toast`: message shown after the drawer closed (e.g. the reservation was deleted). */
  onClose: (toast?: string) => void;
  onSelectReservation: (id: string) => void;
}

const STATUS_DONE_NOTICE: Record<'CONFIRMED' | 'NO_SHOW' | 'CANCELLED', string> = {
  CANCELLED: '예약을 취소했습니다.',
  NO_SHOW: '노쇼로 확정했습니다.',
  CONFIRMED: '예약을 확정으로 복구했습니다.',
};

export function ReservationDrawer({
  reservationId,
  me,
  branches,
  onClose,
  onSelectReservation,
}: ReservationDrawerProps) {
  const can = useCan(me);
  const detailQuery = useAdminReservationDetail(reservationId);
  const policy = useBookingPolicy().data;
  const markRead = useMarkReservationRead();
  const updateMut = useUpdateAdminReservation();
  const statusMut = useChangeReservationStatus();
  const transferMut = useTransferReservation();
  const clearTransferReqMut = useClearTransferRequest();
  const correctEmailMut = useCorrectEmailAndResend();
  const sendTplMut = useSendTemplateEmail();
  const depositMutating = useIsMutating({ mutationKey: DEPOSIT_MUTATION_KEY }) > 0;

  const markedRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correctEmailInput, setCorrectEmailInput] = useState('');
  // Money actions: RETRYING response for this reservation id, lost response, NO_SHOW/CANCELLED deposit dialog.
  const [depositRetryingId, setDepositRetryingId] = useState<string | null>(null);
  const [paymentUncertain, setPaymentUncertain] = useState(false);
  const [statusDialog, setStatusDialog] = useState<'NO_SHOW' | 'CANCELLED' | null>(null);
  const [statusDialogError, setStatusDialogError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // Every non-deposit status change goes through a confirm dialog (it notifies immediately).
  const [confirmAction, setConfirmAction] = useState<StatusAction | null>(null);
  const [editing, setEditing] = useState(false);
  // Optimistic lock: PATCH with the version the edit form was opened on, not a newer refetched one.
  const [editVersion, setEditVersion] = useState<number | null>(null);
  // 409 VERSION_CONFLICT: show the reload banner instead of a generic error.
  const [versionConflict, setVersionConflict] = useState(false);
  // Messages sit at the top of the scrolling body; on a phone the Danger Zone is far below, so bring them into view.
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice || error || versionConflict) bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [notice, error, versionConflict]);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [transferring, setTransferring] = useState(false);

  // Edit form state
  const [reservedDate, setReservedDate] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [pax, setPax] = useState(2);
  const [guestName, setGuestName] = useState('');
  // Phone: country + local number, recombined to the E.164 the API stores (same split as the create form).
  const [phoneIso, setPhoneIso] = useState(DEFAULT_COUNTRY_ISO);
  const [localPhone, setLocalPhone] = useState('');
  const guestPhone = toE164(dialCodeOf(phoneIso), localPhone);
  const [internalNotes, setInternalNotes] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [allowOverbooking, setAllowOverbooking] = useState(false);
  const [editReason, setEditReason] = useState('');

  // Status / transfer state
  const [statusReason, setStatusReason] = useState('');
  const [targetBranchId, setTargetBranchId] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const [transferTime, setTransferTime] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferOverbooking, setTransferOverbooking] = useState(false);

  const d = detailQuery.data;

  // Mark read on every open and on every change seen while open (read already or not): read_at moves forward,
  // which clears the newer header 예약 알림 items for this reservation.
  useEffect(() => {
    if (!reservationId) markedRef.current = null;
    if (!d || markedRef.current === `${d.id}:${d.version}`) return;
    markedRef.current = `${d.id}:${d.version}`;
    markRead.mutate(d.id);
  }, [reservationId, d, markRead]);

  function syncEditForm(src: NonNullable<typeof d>) {
    setReservedDate(src.reservedDate);
    setSlotTime(src.slotTime);
    setPax(src.pax);
    setGuestName(src.guestName);
    const phone = splitE164(src.guestPhone, src.guestCountryCode);
    setPhoneIso(phone.iso);
    setLocalPhone(phone.local);
    setInternalNotes(src.internalNotes ?? '');
    setPrivateNotes(src.privateNotes ?? '');
    setAllowOverbooking(false);
    setEditReason('');
  }

  // Background refetches (SSE, focus) must not overwrite an open edit form; it re-syncs when editing ends.
  useEffect(() => {
    if (d && !editing) syncEditForm(d);
  }, [d, editing]);

  // Sync the other forms whenever detail loads
  useEffect(() => {
    if (!d) return;
    setTransferDate(d.reservedDate);
    setTransferTime(d.slotTime);
    setTransferReason('');
    setTransferOverbooking(false);
    setStatusReason('');
    setError(null);
  }, [d]);

  // The RETRYING marker lasts until the deposit status moves (SSE PAYMENT_CHANGED refetch) or another reservation opens.
  useEffect(() => {
    setDepositRetryingId(null);
    setPaymentUncertain(false);
  }, [d?.id, d?.depositStatus]);

  useEffect(() => {
    setVersionConflict(false);
  }, [d?.id]);

  const busy = [
    updateMut,
    statusMut,
    transferMut,
    correctEmailMut,
    sendTplMut,
  ].some((m) => m.isPending) || depositMutating;
  // A changed reservation value; the overbooking tick and its reason alone are not a change to save.
  const editChanged =
    editing &&
    !!d &&
    (reservedDate !== d.reservedDate ||
      slotTime !== d.slotTime ||
      pax !== d.pax ||
      guestName !== d.guestName ||
      guestPhone !== d.guestPhone ||
      internalNotes !== (d.internalNotes ?? '') ||
      privateNotes !== (d.privateNotes ?? ''));
  const dirty = editChanged || (editing && (allowOverbooking || editReason !== ''));

  // Unsaved edit: in-app navigation (menu, back, links) and tab close/reload ask first (UnsavedChangesBlocker).
  const releaseGuard = useUnsavedChangesGuard(dirty);
  // The drawer stays mounted on the list route, so a new/closed reservation drops any discarded edit.
  useEffect(() => {
    setEditing(false);
    setTransferring(false);
  }, [reservationId]);

  async function requestClose() {
    if (!(await confirmDiscard(dirty))) return;
    // Already asked: the close navigation must not be blocked again.
    releaseGuard();
    setEditing(false);
    setTransferring(false);
    onClose();
  }

  // ESC: ignored while a request is in flight, then the transfer sub-form, then the drawer itself.
  const panelRef = useDialogLayer(Boolean(reservationId), () => {
    if (busy) return;
    if (transferring) setTransferring(false);
    else void requestClose();
  });

  if (!reservationId) return null;

  const canEdit = d ? can.canEditReservation(d.branchId) : false;
  const depositHeld = d?.depositStatus === 'AUTHORIZED';
  // Admin date changes cannot re-authorize the card (payment-and-deposit-policy.md 5.2): warn and block before the server's 409.
  const editNeedsReauth =
    !!d && depositHeld && reservedDate !== d.reservedDate && requiresReauthorization(reservedDate, d.depositExpiresAt);
  const transferNeedsReauth =
    !!d && depositHeld && transferDate !== d.reservedDate && requiresReauthorization(transferDate, d.depositExpiresAt);
  const noShowOpen = d ? isNoShowWindowOpen(d.reservedDate, d.slotTime) : false;
  // Raising into a higher deposit tier (none → deposit, or past a held deposit; tiers from the booking policy) asks the guest to pay before the new party applies.
  const editStartsDeposit =
    !!d &&
    (d.depositStatus === 'NA' || d.depositStatus === 'AUTHORIZED') &&
    pax > d.pax &&
    depositUsdForPax(pax, policy) > (d.depositStatus === 'NA' ? 0 : d.depositAmountUsd);
  // Unpaid deposit (결제 대기·가승인 실패) raised by more guests: the new party waits for payment by the original deadline;
  // unpaid, the whole reservation is auto-cancelled (payment-and-deposit-policy.md 3.4.1).
  const owedDeposit = d?.depositStatus === 'DEPOSIT_PENDING' || d?.depositStatus === 'AUTH_FAILED';
  const editRaisesOwed = !!d && owedDeposit && pax > d.pax && depositUsdForPax(pax, policy) > d.depositAmountUsd;
  const editDepositTooLate = (editStartsDeposit || editRaisesOwed) && depositRequestTooLate(reservedDate, slotTime);
  const hasStatusActions =
    !!d &&
    (d.status === 'CONFIRMED' ||
      (can.canRestoreNoShow && (d.status === 'NO_SHOW' || (d.status === 'CANCELLED' && !d.transferredTo))));
  const transferableBranches = d
    ? branches.filter((b) => can.canTransferToBranch(d.branchId, b.id))
    : [];

  function fail(err: unknown) {
    if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') setVersionConflict(true);
    else setError(formatApiError(err));
  }

  const nameChanged = !!d && guestName !== d.guestName;
  const nameError = nameChanged ? guestNameError(guestName) : null;
  const phoneInvalid = !!d && guestPhone !== d.guestPhone && !isValidE164(guestPhone);
  // Required fields (날짜·시간·인원·고객명·전화번호): a cleared one keeps 저장 off, like the create form.
  const editIncomplete =
    !reservedDate ||
    !slotTime ||
    !isValidPax(String(pax)) ||
    !normalizeGuestName(guestName) ||
    !localPhone.trim() ||
    (allowOverbooking && !editReason.trim());
  // Legacy names are kept as-is; the BRANCH channel counts as unset when its latest log was SKIPPED.

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!d || nameError) return;
    if (phoneInvalid) {
      rejectSave(e.currentTarget, [e.currentTarget.querySelector('[data-testid="edit-phone"]')]);
      return;
    }
    setError(null);
    try {
      const saved = await updateMut.mutateAsync({
        id: d.id,
        body: {
          version: editVersion ?? d.version,
          reservedDate,
          slotTime,
          pax,
          ...(nameChanged ? { guestName: normalizeGuestName(guestName) } : {}),
          guestPhone,
          internalNotes: internalNotes || null,
          privateNotes: privateNotes || null,
          allowOverbooking,
          reason: editReason.trim() || null,
        },
      });
      setEditing(false);
      // A raise into a higher deposit tier waits for the guest's payment: the old party stays until then.
      if (saved.pendingPaxChange)
        setNotice(
          `저장했습니다. 고객이 ${pendingPaxDue(saved.pendingPaxChange)}까지 예약금을 결제하면 ${saved.pendingPaxChange.pax}명으로 바뀝니다.${saved.pendingPaxChange.cancelsIfUnpaid ? ' 기한까지 결제하지 않으면 예약이 자동 취소됩니다.' : ''}`,
        );
    } catch (err) {
      fail(err);
    }
  }

  async function handleStatusChange(nextStatus: 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED') {
    if (!d) return;
    setError(null);
    setNotice(null);
    setConfirmError(null);
    try {
      await statusMut.mutateAsync({
        id: d.id,
        body: {
          version: d.version,
          status: nextStatus,
          reason: statusReason.trim() || null,
        },
      });
      setStatusReason('');
      setConfirmAction(null);
      setNotice(STATUS_DONE_NOTICE[nextStatus]);
    } catch (err) {
      // Stays open with the error inside the dialog (the drawer top is off-screen on a phone).
      setConfirmError(formatApiError(err));
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') setVersionConflict(true);
    }
  }

  function handleDepositResult(message: string, processing?: DepositProcessing) {
    setError(null);
    setPaymentUncertain(false);
    setNotice(message);
    if (processing === 'RETRYING' && d) setDepositRetryingId(d.id);
  }

  function handleDepositFailure(err: unknown, message?: string) {
    if (isNetworkError(err)) setPaymentUncertain(true);
    else if (message) setError(message);
    else fail(err);
  }

  async function handleDepositStatus(kind: 'NO_SHOW' | 'CANCELLED', depositAction: DepositAction, reason: string) {
    if (!d) return;
    setStatusDialogError(null);
    try {
      const res = await statusMut.mutateAsync({
        id: d.id,
        body: { version: d.version, status: kind, depositAction, reason },
      });
      setStatusDialog(null);
      const processing = res.depositProcessing ?? 'COMPLETED';
      handleDepositResult(
        depositResultNotice(kind === 'NO_SHOW' ? '노쇼 확정·예약금 승인' : '예약 취소·예약금 처리', processing),
        processing,
      );
    } catch (err) {
      setStatusDialogError(dialogErrorMessage(err));
      if (isNetworkError(err)) setPaymentUncertain(true);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!d || !targetBranchId) return;
    setError(null);
    try {
      const moved = await transferMut.mutateAsync({
        id: d.id,
        idempotencyKey: crypto.randomUUID(),
        body: {
          version: d.version,
          targetBranchId,
          reservedDate: transferDate,
          slotTime: transferTime,
          allowOverbooking: transferOverbooking,
          reason: transferReason.trim(),
        },
      });
      setTransferring(false);
      onSelectReservation(moved.id);
    } catch (err) {
      fail(err);
    }
  }

  return (
    <div
      ref={exitMotion}
      className="motion-backdrop fixed inset-0 z-50 flex justify-end bg-black/30 [-webkit-backdrop-filter:none] [backdrop-filter:none]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reservation-drawer-title"
      data-testid="reservation-drawer"
    >
      <div ref={panelRef} tabIndex={-1} className="motion-drawer flex h-full w-full max-w-xl flex-col bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-xl outline-none sm:rounded-l-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <p className="flex items-center gap-1.5 font-mono text-xs font-semibold text-stone-500">
              {d?.reservationCode ?? '불러오는 중...'}
              {d && <CopyButton value={d.reservationCode} testId="copy-code" />}
            </p>
            <h2 id="reservation-drawer-title" className="text-base font-bold text-stone-900">
              {d ? `${d.guestName} · ${d.pax}명` : '예약 상세'}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="닫기"
            className="rounded-full p-2.5 text-stone-500 hover:bg-black/5 sm:p-2"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={bodyRef} className="flex-1 space-y-5 overflow-y-auto p-5">
          {detailQuery.isLoading && (
            <Spinner label="예약 정보를 불러오는 중..." />
          )}
          {detailQuery.error && (
            <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
              {formatApiError(detailQuery.error)}
            </div>
          )}
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {versionConflict && (
            <div role="alert" data-testid="version-conflict-banner" className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <span>다른 담당자 또는 고객이 예약을 먼저 수정했습니다. 최신 데이터를 불러온 뒤 다시 적용하세요.</span>
              <button
                type="button"
                onClick={async () => {
                  setVersionConflict(false);
                  const fresh = (await detailQuery.refetch()).data;
                  // console-spec 3.3: refill the open form with the latest values and lock to the new version.
                  if (fresh && editing) {
                    syncEditForm(fresh);
                    setEditVersion(fresh.version);
                  }
                }}
                data-testid="version-conflict-reload"
                className="shrink-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-semibold"
              >
                최신 데이터 불러오기
              </button>
            </div>
          )}
          {paymentUncertain && (
            <div role="alert" data-testid="payment-uncertain-banner" className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <span>{UNCERTAIN_PAYMENT_MESSAGE}</span>
              <button
                type="button"
                onClick={() => {
                  setPaymentUncertain(false);
                  void detailQuery.refetch();
                }}
                data-testid="payment-refetch-btn"
                className="shrink-0 rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-semibold"
              >
                상태 재조회
              </button>
            </div>
          )}
          {notice && (
            <div data-testid="drawer-notice" className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          {d && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={d.displayStatus ?? d.status} testId="drawer-status-badge" className="px-2.5 text-xs" />
                <TransferRequestBadge
                  requestedAt={d.transferRequestedAt}
                  branchNameKo={d.transferRequestedBranchNameKo}
                  className="max-w-full px-2.5 text-xs"
                />
                <PendingPaxBadge pax={d.pax} pending={d.pendingPaxChange} className="px-2.5 text-xs" />
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                  {d.branchNameKo}
                </span>
                <span className="text-xs text-stone-500">
                  생성 {toKstDateTime(d.createdAt).slice(0, 16)}
                </span>
              </div>

              {d.pendingPaxChange && (
                <div
                  data-testid="pending-pax-box"
                  className="rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                >
                  <b className="font-semibold">인원 변경 결제 대기</b> · 고객이 {formatUsd(d.pendingPaxChange.depositAmountUsd)} 예약금을 결제하면{' '}
                  {d.pendingPaxChange.pax}명으로 바뀝니다. {pendingPaxDue(d.pendingPaxChange)}까지 결제하지 않으면{' '}
                  {d.pendingPaxChange.cancelsIfUnpaid ? '예약이 자동 취소됩니다(미납 예약금 규칙).' : `${d.pax}명 그대로 유지됩니다.`}
                </div>
              )}

              {d.transferRequestedAt && (
                <div
                  data-testid="transfer-request-box"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700"
                >
                  <span>
                    <b className="font-semibold text-stone-900">
                      {d.transferRequestedBranchNameKo && `${d.transferRequestedBranchNameKo} `}변경 문의중
                    </b>{' '}
                    · 지점 변경 요청 메일 발송{' '}
                    {toKstDateTime(d.transferRequestedAt).slice(0, 16)}. 손님이 옮기기로 하면 아래 지점 이동, 안 옮기면 해제하세요.
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={clearTransferReqMut.isPending}
                      data-testid="clear-transfer-request-btn"
                      onClick={async () => {
                        if (
                          !(await confirmDialog({
                            title: '변경 문의 해제',
                            message: '손님이 현재 지점에 그대로 방문하는 것으로 보고 `변경 문의중` 표시를 지웁니다. 메일은 발송되지 않습니다.',
                            confirmLabel: '해제',
                          }))
                        )
                          return;
                        setError(null);
                        setNotice(null);
                        try {
                          await clearTransferReqMut.mutateAsync(d.id);
                          setNotice('변경 문의 표시를 해제했습니다.');
                        } catch (e) {
                          fail(e);
                        }
                      }}
                      className="shrink-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                    >
                      해제
                    </button>
                  )}
                </div>
              )}

              {(d.transferredFrom || d.transferredTo) && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                  {d.transferredFrom && (
                    <button
                      type="button"
                      onClick={() => onSelectReservation(d.transferredFrom!.id)}
                      className="underline"
                    >
                      이전 예약: {d.transferredFrom.reservationCode} ({d.transferredFrom.branchNameKo})
                    </button>
                  )}
                  {d.transferredTo && (
                    <button
                      type="button"
                      onClick={() => onSelectReservation(d.transferredTo!.id)}
                      className="underline"
                    >
                      이동된 예약: {d.transferredTo.reservationCode} ({d.transferredTo.branchNameKo})
                    </button>
                  )}
                </div>
              )}

              {!editing ? (
                <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-4 text-xs">
                {/* Header row: 예약 수정 sits where the edit form's 취소/저장 sit, so the card top stays put. */}
                <div className="flex min-h-9 items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold text-stone-900">예약 정보</h3>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditVersion(d.version);
                        setEditing(true);
                      }}
                      data-testid="open-edit-btn"
                      className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-700"
                    >
                      예약 수정
                    </button>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-stone-500">방문 일시</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">
                      {d.reservedDate} {d.slotTime}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">인원</dt>
                    <dd className="mt-0.5 font-semibold text-stone-900">{d.pax}명</dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">이메일</dt>
                    <dd className="mt-0.5 flex items-center gap-1 break-all font-medium text-stone-900">
                      {d.guestEmail} <CopyButton value={d.guestEmail} testId="copy-email" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">연락처</dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 font-mono font-medium text-stone-900">
                      <span className="whitespace-nowrap">{d.guestPhone}</span> <CopyButton value={d.guestPhone} testId="copy-phone" />
                      {countryName(d.guestCountryCode) && (
                        <span data-testid="guest-country" className="font-sans font-normal whitespace-nowrap text-stone-500">
                          {FLAGS.get(d.guestCountryCode ?? '')} {countryName(d.guestCountryCode)}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-stone-500">고객 요청사항 (읽기 전용)</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-stone-800">{d.notes || '-'}</dd>
                  </div>
                  {d.promoText && (
                    <div className="col-span-2" data-testid="drawer-promo">
                      <dt className="text-stone-500">프로모션 (예약 시 적용)</dt>
                      <dd className="mt-0.5 font-medium text-[#B03A0A]">{d.promoText}</dd>
                    </div>
                  )}
                  <div className="col-span-2">
                    <dt className="text-stone-500">내부 메모 (지점 공유)</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-stone-800">
                      {d.internalNotes || '-'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-stone-500">비공개 메모 (콘솔 전용)</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-stone-800">
                      {d.privateNotes || '-'}
                    </dd>
                  </div>
                </dl>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 rounded-xl border border-stone-200 p-4 text-xs">
                  <div className="flex min-h-9 items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-stone-900">예약 수정</h3>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-700"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={
                          updateMut.isPending ||
                          !editChanged ||
                          editIncomplete ||
                          editNeedsReauth ||
                          Boolean(nameError) ||
                          editDepositTooLate
                        }
                        data-testid="save-edit-btn"
                        className="rounded-lg bg-[#8B2635] px-4 py-2 font-semibold text-white disabled:opacity-50"
                      >
                        {updateMut.isPending ? '저장 중...' : '저장'}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">방문 날짜<RequiredMark /></span>
                      <DateInput
                        value={reservedDate}
                        onChange={(e) => setReservedDate(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">시간 (잔여)<RequiredMark /></span>
                      <SlotSelect
                        branchId={d.branchId}
                        date={reservedDate}
                        value={slotTime}
                        onChange={setSlotTime}
                        allowFull={allowOverbooking}
                        testId="edit-slot-select"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">인원<RequiredMark /></span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={pax}
                        onChange={(e) => setPax(Number(e.target.value))}
                        data-testid="edit-pax"
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                        required
                      />
                    </label>
                    <div className="col-span-2 space-y-1">
                      <label htmlFor="edit-phone" className="block font-semibold text-stone-700">
                        전화번호<RequiredMark />
                      </label>
                      <div className="flex gap-1.5">
                        <Select
                          value={phoneIso}
                          onChange={setPhoneIso}
                          options={COUNTRY_OPTIONS}
                          searchable
                          searchPlaceholder="국가명·국가번호 검색"
                          renderOption={(o) => `${FLAGS.get(o.value) ?? ''} ${o.label}`}
                          aria-label="국가 번호"
                          data-testid="edit-phone-country"
                          className="w-40 shrink-0 truncate rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                        />
                        <input
                          id="edit-phone"
                          type="tel"
                          value={localPhone}
                          onChange={(e) => setLocalPhone(e.target.value)}
                          aria-invalid={phoneInvalid}
                          aria-describedby={phoneInvalid ? 'edit-phone-error' : undefined}
                          data-testid="edit-phone"
                          className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2.5 py-2"
                          required
                        />
                      </div>
                      {phoneInvalid && (
                        <span id="edit-phone-error" role="alert" className="block text-red-700">
                          국가 번호를 고르고 번호를 입력하세요(앞자리 0은 빼도 됩니다).
                        </span>
                      )}
                    </div>
                  </div>
                  {editDepositTooLate ? (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="edit-deposit-too-late">
                      {depositTooLateMessage(policy)}
                    </p>
                  ) : (
                    editStartsDeposit && (
                      <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="edit-deposit-request-note">
                        {pax}명은 예약금 {formatUsd(depositUsdForPax(pax, policy))}이 필요해 저장해도 인원은 바로 바뀌지 않습니다. 고객에게 예약금 결제 요청 메일이 바로 발송되고, 1시간 안에 결제하면 {pax}명으로 바뀌며, 결제하지 않으면 지금 인원({d?.pax}명) 그대로 유지됩니다(예약은 취소되지 않습니다). 고객 이메일이 없으면 메일 대신 지점·통합 예약알림 텔레그램으로 '예약금 미결제 — 직원 연락 필요' 알림이 가니 결제 기한(1시간) 안에 예약 관리 링크를 직접 전달해 주세요.
                      </p>
                    )
                  )}
                  {!editDepositTooLate && editRaisesOwed && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" data-testid="edit-deposit-request-note">
                      {pax}명은 예약금 {formatUsd(depositUsdForPax(pax, policy))}이 필요해 저장해도 인원은 바로 바뀌지 않습니다. 고객에게 예약금 변경 안내 메일이 바로 발송되고, 원래 결제 기한까지 새 금액을 결제하면 {pax}명으로 바뀝니다. 기한까지 결제하지 않으면 예약이 자동 취소됩니다. 고객 이메일이 없으면 메일 대신 지점·통합 예약알림 텔레그램으로 '직원 연락 필요' 알림이 가니 기한 안에 예약 관리 링크를 직접 전달해 주세요.
                    </p>
                  )}
                  <label className="block space-y-1">
                    <span className="font-semibold text-stone-700">고객명<RequiredMark /></span>
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      aria-invalid={Boolean(nameError)}
                      data-testid="edit-guest-name"
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                      required
                    />
                    {nameError && (
                      <span role="alert" data-testid="edit-guest-name-error" className="block text-red-700">
                        {nameError}
                      </span>
                    )}
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-stone-700">내부 메모</span>
                    <textarea
                      rows={2}
                      value={internalNotes}
                      onChange={(e) => setInternalNotes(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-stone-700">비공개 메모</span>
                    <textarea
                      rows={2}
                      value={privateNotes}
                      onChange={(e) => setPrivateNotes(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                    />
                  </label>
                  {editNeedsReauth && <ReauthWarning />}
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
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      required
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                    />
                  )}
                </form>
              )}

              {canEdit && d.status === 'CONFIRMED' && transferableBranches.length > 0 && (
                <div className="space-y-3 border-t border-stone-200 pt-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetBranchId(transferableBranches[0]?.id ?? '');
                        setTransferring((v) => !v);
                      }}
                      data-testid="open-transfer-btn"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      지점 이동
                    </button>
                  </div>

                  {transferring && (
                    <form
                      onSubmit={(e) => void handleTransfer(e)}
                      className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs"
                    >
                      <p className="font-bold text-stone-900">지점 이동 (기존 예약 취소 + 새 예약 생성)</p>
                      <Select
                        value={targetBranchId}
                        onChange={setTargetBranchId}
                        aria-label="이동할 지점"
                        data-testid="transfer-branch-select"
                        options={transferableBranches.map((b) => ({ value: b.id, label: b.nameI18n.ko }))}
                        placeholder="지점 선택"
                        className="w-full rounded-lg border-stone-300 bg-white px-2.5 py-2"
                        required
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <DateInput
                          value={transferDate}
                          onChange={(e) => setTransferDate(e.target.value)}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                        />
                        <SlotSelect
                          branchId={targetBranchId}
                          date={transferDate}
                          value={transferTime}
                          onChange={setTransferTime}
                          allowFull={transferOverbooking}
                          testId="transfer-slot-select"
                          className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 font-mono"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="이동 사유 (5자 이상 필수)"
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                        minLength={5}
                        required
                        data-testid="transfer-reason-input"
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                      />
                      {transferNeedsReauth && <ReauthWarning />}
                      {depositHeld && (
                        <p className="text-stone-600">가승인은 새 예약으로 이전됩니다 (해제·재승인·위약금 없음)</p>
                      )}
                      <label className="flex items-center gap-2 text-stone-700">
                        <input
                          type="checkbox"
                          checked={transferOverbooking}
                          onChange={(e) => setTransferOverbooking(e.target.checked)}
                        />
                        대상 지점 정원 초과 허용
                      </label>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setTransferring(false)}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold"
                        >
                          닫기
                        </button>
                        <button
                          type="submit"
                          disabled={transferMut.isPending || transferNeedsReauth}
                          data-testid="confirm-transfer-btn"
                          className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white"
                        >
                          {transferMut.isPending ? '이동 중...' : '지점 이동 확정'}
                        </button>
                      </div>
                    </form>
                  )}

                </div>
              )}

              <DepositPanel
                d={d}
                canAct={canEdit}
                showPaymentIds={me.isSuperAdmin}
                retrying={depositRetryingId === d.id}
                onSelectReservation={onSelectReservation}
              />

              {/* shortcut: 전환기 전용, 레거시 환불 완료 후 삭제 */}
              {can.isAdmin && (
                <LegacyTransitionBox
                  d={d}
                  onNotice={(m) => {
                    setError(null);
                    setNotice(m);
                  }}
                />
              )}

                  {/* Notifications & Logs (Stage 3) */}
                  <div className="space-y-3 rounded-xl border border-stone-200 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-stone-800">이메일 알림</p>
                      <div className="flex items-center gap-1.5">
                        {d.emailBounceStatus !== 'NONE' && (
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              d.emailBounceStatus === 'BOUNCED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            메일: {d.emailBounceStatus}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Email bounce / typo correction */}
                    {canEdit && (d.emailBounceStatus === 'BOUNCED' || d.suggestedEmail) && (
                      <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/70 p-2.5">
                        <div className="font-semibold text-rose-800">
                          {d.emailBounceStatus === 'BOUNCED'
                            ? '이메일 반송이 감지되었습니다.'
                            : '이메일 도메인 오타가 의심됩니다.'}
                          {d.suggestedEmail && (
                            <button
                              type="button"
                              onClick={() => setCorrectEmailInput(d.suggestedEmail!)}
                              className="ml-1.5 underline"
                            >
                              추천: {d.suggestedEmail}
                            </button>
                          )}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="email"
                            placeholder={d.suggestedEmail ?? '교정할 이메일 주소'}
                            value={correctEmailInput}
                            onChange={(e) => setCorrectEmailInput(e.target.value)}
                            className="flex-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={correctEmailMut.isPending || !correctEmailInput.trim()}
                            data-testid="correct-email-btn"
                            onClick={async () => {
                              if (
                                !(await confirmDialog({
                                  title: '이메일 교정',
                                  message:
                                    '기존 예약 관리 링크는 보안상 즉시 무효화되며 새 링크가 발송됩니다. 주소를 변경하고 확정 메일을 재발송할까요?',
                                  confirmLabel: '변경 후 재발송',
                                }))
                              )
                                return;
                              setError(null);
                              setNotice(null);
                              try {
                                await correctEmailMut.mutateAsync({
                                  id: d.id,
                                  newEmail: correctEmailInput.trim(),
                                });
                                setCorrectEmailInput('');
                                setNotice('이메일 교정 및 확인 메일 재발송 완료 (기존 관리 링크 무효화됨)');
                              } catch (e) {
                                fail(e);
                              }
                            }}
                            className="rounded-lg bg-rose-700 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                          >
                            교정·재발송
                          </button>
                        </div>
                      </div>
                    )}

                    {canEdit && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTemplateError(null);
                              setTemplateOpen(true);
                            }}
                            data-testid="open-template-btn"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            메일 발송
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Mail log list for every role; detail modal and Telegram rows are super-admin only. */}
                    {me.isSuperAdmin ? (
                      <NotificationLogTimeline emailLogs={d.emailLogs} telegramLogs={d.telegramLogs} branches={branches} />
                    ) : (
                      <>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-testid="last-sent-summary">
                          <dt className="text-stone-500">최근 메일 발송</dt>
                          <dd data-testid="last-email-sent-at" className={d.lastEmailSentAt ? '' : 'text-stone-400'}>
                            {d.lastEmailSentAt ? toKstDateTime(d.lastEmailSentAt) : '발송 내역 없음'}
                          </dd>
                        </dl>
                        <NotificationLogTimeline emailLogs={d.emailLogs} telegramLogs={[]} branches={branches} detail={false} />
                      </>
                    )}
                  </div>

              {canEdit && (
                <div className="space-y-3">
                  <section
                    aria-labelledby="danger-zone-title"
                    className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs"
                    data-testid="danger-zone"
                  >
                    <h3 id="danger-zone-title" className="text-sm font-bold text-red-800">
                      Danger Zone
                    </h3>
                    {/* Which notifications each action sends is stated in its confirmation dialog. */}
                    <div className="space-y-2" data-testid="danger-status">
                      <DangerGroupHeading title="예약 상태" note="변경 즉시 저장되고 알림이 발송됩니다." />
                      {hasStatusActions ? (
                        <>
                          {!(depositHeld && d.status === 'CONFIRMED') && (
                            <label className="block space-y-1">
                              <span className="font-semibold text-stone-700">사유</span>
                              <input
                                type="text"
                                placeholder="노쇼 복구 시 필수, 취소·노쇼 시 권장"
                                value={statusReason}
                                onChange={(e) => setStatusReason(e.target.value)}
                                data-testid="status-reason-input"
                                className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2"
                              />
                            </label>
                          )}
                          <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-2">
                            {d.status === 'CONFIRMED' && (
                              <>
                                <div>
                                  <button
                                    type="button"
                                    disabled={statusMut.isPending || !noShowOpen}
                                    title={noShowOpen ? undefined : '노쇼 처리는 방문 시각 10분 후부터 방문일+1일까지만 가능합니다'}
                                    aria-describedby={noShowOpen ? undefined : 'noshow-window-hint'}
                                    onClick={() => {
                                      if (!depositHeld) return setConfirmAction('NO_SHOW');
                                      setStatusDialogError(null);
                                      setStatusDialog('NO_SHOW');
                                    }}
                                    data-testid="mark-noshow-btn"
                                    className={DANGER_BTN}
                                  >
                                    노쇼 확정
                                  </button>
                                  {!noShowOpen && (
                                    <p id="noshow-window-hint" data-testid="noshow-window-hint" className="mt-1 text-[11px] text-stone-500">
                                      방문 시각 10분 후 ~ 방문일+1일에만 가능
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={statusMut.isPending}
                                  onClick={() => {
                                    if (!depositHeld) return setConfirmAction('CANCEL');
                                    setStatusDialogError(null);
                                    setStatusDialog('CANCELLED');
                                  }}
                                  data-testid="mark-cancelled-btn"
                                  className={DANGER_BTN}
                                >
                                  예약 취소
                                </button>
                              </>
                            )}
                            {d.status === 'NO_SHOW' && can.canRestoreNoShow && (
                              <button
                                type="button"
                                disabled={statusMut.isPending}
                                onClick={() => setConfirmAction('RESTORE_NO_SHOW')}
                                data-testid="restore-confirmed-btn"
                                className={DANGER_BTN}
                              >
                                확정 복구 (ADMIN)
                              </button>
                            )}
                            {d.status === 'CANCELLED' && can.canRestoreNoShow && !d.transferredTo && (
                              <button
                                type="button"
                                disabled={statusMut.isPending}
                                onClick={() => setConfirmAction('RESTORE_CANCELLED')}
                                data-testid="restore-cancelled-btn"
                                className={DANGER_BTN}
                              >
                                취소 복구 (ADMIN)
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <p className="text-stone-500">지금 상태에서 바꿀 수 있는 작업이 없습니다.</p>
                      )}
                    </div>
                    <DepositActions
                      d={d}
                      canAct={canEdit}
                      retrying={depositRetryingId === d.id}
                      onResult={handleDepositResult}
                      onFailure={handleDepositFailure}
                      onRefresh={() => void detailQuery.refetch()}
                    />
                    {can.isAdmin && (
                      <DeleteReservationAction
                        d={d}
                        onDeleted={() => {
                          releaseGuard();
                          setEditing(false);
                          setTransferring(false);
                          onClose(`예약 ${d.reservationCode} 을(를) 삭제했습니다.`);
                        }}
                      />
                    )}
                  </section>
                </div>
              )}

              {templateOpen && (
                <SendTemplateDialog
                  d={d}
                  branches={branches}
                  busy={sendTplMut.isPending}
                  error={templateError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{templateError}</p>}
                  onClose={() => setTemplateOpen(false)}
                  onSend={async (body) => {
                    setTemplateError(null);
                    try {
                      const res = await sendTplMut.mutateAsync({ id: d.id, body });
                      setTemplateOpen(false);
                      setNotice(`메일을 발송했습니다 (${res.recipientEmail}).`);
                    } catch (e) {
                      setTemplateError(formatApiError(e));
                    }
                  }}
                />
              )}

              {confirmAction && (
                <ConfirmStatusDialog
                  action={confirmAction}
                  reservationCode={d.reservationCode}
                  guestName={d.guestName}
                  reason={statusReason}
                  busy={statusMut.isPending}
                  error={confirmError}
                  onClose={() => {
                    setConfirmAction(null);
                    setConfirmError(null);
                  }}
                  onConfirm={() =>
                    void handleStatusChange(
                      confirmAction === 'CANCEL' ? 'CANCELLED' : confirmAction === 'NO_SHOW' ? 'NO_SHOW' : 'CONFIRMED',
                    )
                  }
                />
              )}

              {statusDialog && (
                <DepositStatusDialog
                  d={d}
                  kind={statusDialog}
                  error={<DialogError message={statusDialogError} onRefresh={() => void detailQuery.refetch()} />}
                  busy={statusMut.isPending}
                  onClose={() => setStatusDialog(null)}
                  onConfirm={(action, reason) => void handleDepositStatus(statusDialog, action, reason)}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ReauthWarning() {
  return (
    <p role="alert" data-testid="reauth-warning" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-red-800">
      새 날짜가 예약금 승인 유효기간(새 방문일 + 2일)을 넘어 저장할 수 없습니다. 고객이 관리 링크에서 직접 날짜를 변경(카드
      재승인)하도록 안내하세요.
    </p>
  );
}
