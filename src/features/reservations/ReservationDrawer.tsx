import { ArrowRightLeft, CreditCard, Mail, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatApiError } from '../../api/client';
import {
  useAdminReservationDetail,
  useChangeReservationStatus,
  useCorrectEmailAndResend,
  useMarkReservationRead,
  useRefundDeposit,
  useResendTelegram,
  useRetryDeposit,
  useSendTemplateEmail,
  useTransferReservation,
  useUpdateAdminReservation,
  useVoidDeposit,
  type AdminMe,
  type PublicBranch,
} from '../../api/queries';
import { useDialogLayer } from '../../components/ui/useDialogLayer';
import { STATUS_BADGE_CLASSES, STATUS_LABELS } from '../../utils/kst';
import { useCan } from '../auth/useCan';

interface ReservationDrawerProps {
  reservationId: string | null;
  me: AdminMe;
  branches: PublicBranch[];
  onClose: () => void;
  onSelectReservation: (id: string) => void;
}

export function ReservationDrawer({
  reservationId,
  me,
  branches,
  onClose,
  onSelectReservation,
}: ReservationDrawerProps) {
  const can = useCan(me);
  const detailQuery = useAdminReservationDetail(reservationId);
  const markRead = useMarkReservationRead();
  const updateMut = useUpdateAdminReservation();
  const statusMut = useChangeReservationStatus();
  const transferMut = useTransferReservation();
  const resendTgMut = useResendTelegram();
  const correctEmailMut = useCorrectEmailAndResend();
  const sendTplMut = useSendTemplateEmail();
  const voidDepositMut = useVoidDeposit();
  const refundDepositMut = useRefundDeposit();
  const retryDepositMut = useRetryDeposit();

  const markedRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correctEmailInput, setCorrectEmailInput] = useState('');
  const [depositReason, setDepositReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [transferring, setTransferring] = useState(false);

  // Edit form state
  const [reservedDate, setReservedDate] = useState('');
  const [slotTime, setSlotTime] = useState('');
  const [pax, setPax] = useState(2);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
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

  // Auto mark-read when opening an unread reservation
  useEffect(() => {
    if (!d || d.isRead || markedRef.current === d.id) return;
    markedRef.current = d.id;
    markRead.mutate(d.id);
  }, [d, markRead]);

  // Sync edit form whenever detail loads
  useEffect(() => {
    if (!d) return;
    setReservedDate(d.reservedDate);
    setSlotTime(d.slotTime);
    setPax(d.pax);
    setGuestName(d.guestName);
    setGuestPhone(d.guestPhone);
    setInternalNotes(d.internalNotes ?? '');
    setPrivateNotes(d.privateNotes ?? '');
    setAllowOverbooking(false);
    setEditReason('');
    setTransferDate(d.reservedDate);
    setTransferTime(d.slotTime);
    setTransferReason('');
    setTransferOverbooking(false);
    setStatusReason('');
    setError(null);
  }, [d]);

  const busy = [
    updateMut,
    statusMut,
    transferMut,
    resendTgMut,
    correctEmailMut,
    sendTplMut,
    voidDepositMut,
    refundDepositMut,
    retryDepositMut,
  ].some((m) => m.isPending);
  const dirty =
    editing &&
    !!d &&
    (reservedDate !== d.reservedDate ||
      slotTime !== d.slotTime ||
      pax !== d.pax ||
      guestName !== d.guestName ||
      guestPhone !== d.guestPhone ||
      internalNotes !== (d.internalNotes ?? '') ||
      privateNotes !== (d.privateNotes ?? '') ||
      allowOverbooking ||
      editReason !== '');

  function requestClose() {
    if (dirty && !window.confirm('저장하지 않은 변경 사항이 있습니다. 닫으시겠습니까?')) return;
    setEditing(false);
    setTransferring(false);
    onClose();
  }

  // ESC: ignored while a request is in flight, then the transfer sub-form, then the drawer itself.
  const panelRef = useDialogLayer(Boolean(reservationId), () => {
    if (busy) return;
    if (transferring) setTransferring(false);
    else requestClose();
  });

  if (!reservationId) return null;

  const canEdit = d ? can.canEditReservation(d.branchId) : false;
  const transferableBranches = d
    ? branches.filter((b) => can.canTransferToBranch(d.branchId, b.id))
    : [];

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!d) return;
    setError(null);
    try {
      await updateMut.mutateAsync({
        id: d.id,
        body: {
          version: d.version,
          reservedDate,
          slotTime,
          pax,
          guestName,
          guestPhone,
          internalNotes: internalNotes || null,
          privateNotes: privateNotes || null,
          allowOverbooking,
          reason: editReason.trim() || null,
        },
      });
      setEditing(false);
    } catch (err) {
      setError(formatApiError(err));
    }
  }

  async function handleStatusChange(nextStatus: 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED') {
    if (!d) return;
    setError(null);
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
    } catch (err) {
      setError(formatApiError(err));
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
      setError(formatApiError(err));
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reservation-drawer-title"
      data-testid="reservation-drawer"
    >
      <div ref={panelRef} tabIndex={-1} className="flex h-full w-full max-w-xl flex-col bg-white shadow-xl outline-none">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <p className="font-mono text-xs font-semibold text-stone-500">
              {d?.reservationCode ?? '불러오는 중...'}
            </p>
            <h2 id="reservation-drawer-title" className="text-base font-bold text-stone-900">
              {d ? `${d.guestName} · ${d.pax}명` : '예약 상세'}
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="닫기"
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {detailQuery.isLoading && (
            <p className="py-12 text-center text-sm text-stone-500">예약 정보를 불러오는 중...</p>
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

          {d && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="drawer-status-badge"
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    STATUS_BADGE_CLASSES[d.status] ?? 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {STATUS_LABELS[d.status] ?? d.status}
                </span>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                  {d.branchNameKo}
                </span>
                <span className="text-xs text-stone-500">v{d.version}</span>
              </div>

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
                <dl className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-4 text-xs">
                  <div>
                    <dt className="text-stone-500">방문 일시 (KST)</dt>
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
                    <dd className="mt-0.5 break-all font-medium text-stone-900">{d.guestEmail}</dd>
                  </div>
                  <div>
                    <dt className="text-stone-500">연락처 ({d.guestCountryCode})</dt>
                    <dd className="mt-0.5 font-mono font-medium text-stone-900">{d.guestPhone}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-stone-500">고객 요청사항 (읽기 전용)</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-stone-800">{d.notes || '-'}</dd>
                  </div>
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
              ) : (
                <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3 rounded-xl border border-stone-200 p-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">방문 날짜</span>
                      <input
                        type="date"
                        value={reservedDate}
                        onChange={(e) => setReservedDate(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">시간 (HH:MM)</span>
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
                    <label className="space-y-1">
                      <span className="font-semibold text-stone-700">전화번호 (E.164)</span>
                      <input
                        type="text"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono"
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
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                      required
                    />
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
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-700"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      disabled={updateMut.isPending}
                      data-testid="save-edit-btn"
                      className="rounded-lg bg-[#8B2635] px-4 py-2 font-semibold text-white disabled:opacity-50"
                    >
                      {updateMut.isPending ? '저장 중...' : '저장'}
                    </button>
                  </div>
                </form>
              )}

              {canEdit && (
                <div className="space-y-3 border-t border-stone-200 pt-4">
                  <div className="flex flex-wrap gap-2">
                    {!editing && (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        data-testid="open-edit-btn"
                        className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                      >
                        예약 수정
                      </button>
                    )}
                    {d.status === 'CONFIRMED' && transferableBranches.length > 0 && (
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
                    )}
                  </div>

                  {transferring && (
                    <form
                      onSubmit={(e) => void handleTransfer(e)}
                      className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs"
                    >
                      <p className="font-bold text-stone-900">지점 이동 (기존 예약 취소 + 새 예약 생성)</p>
                      <select
                        value={targetBranchId}
                        onChange={(e) => setTargetBranchId(e.target.value)}
                        data-testid="transfer-branch-select"
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                        required
                      >
                        {transferableBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nameI18n.ko}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={transferDate}
                          onChange={(e) => setTransferDate(e.target.value)}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-2"
                        />
                        <input
                          type="text"
                          value={transferTime}
                          onChange={(e) => setTransferTime(e.target.value)}
                          pattern="\d{2}:\d{2}"
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 font-mono"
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
                          disabled={transferMut.isPending}
                          data-testid="confirm-transfer-btn"
                          className="rounded-lg bg-[#8B2635] px-3.5 py-1.5 font-semibold text-white"
                        >
                          {transferMut.isPending ? '이동 중...' : '지점 이동 확정'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Deposit Management (Stage 4) */}
                  {d.depositStatus !== 'NA' && (
                    <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-stone-900">
                          <CreditCard className="h-3.5 w-3.5 text-amber-700" />
                          보증금 관리 ({d.depositStatus})
                        </span>
                        <span className="font-mono font-bold text-stone-900">
                          ${d.totalAuthorizedAmountUsd} USD
                        </span>
                      </div>
                      {d.depositExpiresAt && (
                        <div className="text-[11px] text-stone-600">
                          가승인 만료: {d.depositExpiresAt.slice(0, 10)}
                        </div>
                      )}
                      <input
                        type="text"
                        placeholder="보증금 처리 사유 (환불 시 필수)"
                        value={depositReason}
                        onChange={(e) => setDepositReason(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {d.depositStatus === 'AUTHORIZED' && (
                          <button
                            type="button"
                            disabled={voidDepositMut.isPending}
                            onClick={async () => {
                              setError(null);
                              setNotice(null);
                              try {
                                const res = await voidDepositMut.mutateAsync({
                                  id: d.id,
                                  ...(depositReason.trim() ? { reason: depositReason.trim() } : {}),
                                });
                                setDepositReason('');
                                setNotice(`보증금 해제(Void) 처리: ${res.depositProcessing}`);
                              } catch (e) {
                                setError(formatApiError(e));
                              }
                            }}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            보증금 해제 (Void)
                          </button>
                        )}
                        {d.depositStatus === 'CAPTURED' && (
                          <>
                            <button
                              type="button"
                              disabled={refundDepositMut.isPending || depositReason.trim().length < 3}
                              onClick={async () => {
                                setError(null);
                                setNotice(null);
                                try {
                                  const res = await refundDepositMut.mutateAsync({
                                    id: d.id,
                                    refundRate: 50,
                                    reason: depositReason.trim(),
                                  });
                                  setDepositReason('');
                                  setNotice(`50% 환불 ($${res.refundAmountUsd}) 처리: ${res.depositProcessing}`);
                                } catch (e) {
                                  setError(formatApiError(e));
                                }
                              }}
                              className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                            >
                              50% 부분 환불
                            </button>
                            <button
                              type="button"
                              disabled={refundDepositMut.isPending || depositReason.trim().length < 3}
                              onClick={async () => {
                                setError(null);
                                setNotice(null);
                                try {
                                  const res = await refundDepositMut.mutateAsync({
                                    id: d.id,
                                    refundRate: 100,
                                    reason: depositReason.trim(),
                                  });
                                  setDepositReason('');
                                  setNotice(`100% 전액 환불 ($${res.refundAmountUsd}) 처리: ${res.depositProcessing}`);
                                } catch (e) {
                                  setError(formatApiError(e));
                                }
                              }}
                              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                            >
                              100% 전액 환불
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={retryDepositMut.isPending}
                          onClick={async () => {
                            setError(null);
                            setNotice(null);
                            try {
                              await retryDepositMut.mutateAsync(d.id);
                              setNotice('실패한 보증금 작업을 재시도 큐에 등록했습니다.');
                            } catch (e) {
                              setError(formatApiError(e));
                            }
                          }}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          실패 작업 재시도
                        </button>
                      </div>
                      {d.payments.length > 0 && (
                        <div className="space-y-1 border-t border-amber-200/70 pt-2 text-[11px] text-stone-600">
                          {d.payments.map((p, i) => (
                            <div key={String(p.id ?? i)} className="flex justify-between gap-2">
                              <span className="font-mono">
                                {String(p.paymentKind ?? 'INITIAL')} · ${String(p.authorizedAmountUsd ?? 0)}
                              </span>
                              <span className="font-semibold">{String(p.status ?? '')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Notifications & Logs (Stage 3) */}
                  <div className="space-y-3 rounded-xl border border-stone-200 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-stone-800">이메일 · 텔레그램 알림</p>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                          TG: {d.telegramStatus}
                        </span>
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

                    {notice && (
                      <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-emerald-800">
                        {notice}
                      </div>
                    )}

                    {/* Email bounce / typo correction */}
                    {(d.emailBounceStatus === 'BOUNCED' || d.suggestedEmail) && (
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
                            onClick={async () => {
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
                                setError(formatApiError(e));
                              }
                            }}
                            className="rounded-lg bg-rose-700 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                          >
                            교정·재발송
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={sendTplMut.isPending}
                        onClick={async () => {
                          setError(null);
                          setNotice(null);
                          try {
                            await sendTplMut.mutateAsync({
                              id: d.id,
                              body: { systemTemplate: 'BOOKING_CONFIRMED' },
                            });
                            setNotice('확인 메일을 재발송했습니다.');
                          } catch (e) {
                            setError(formatApiError(e));
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        확인 메일 재발송
                      </button>
                      <button
                        type="button"
                        disabled={resendTgMut.isPending}
                        onClick={async () => {
                          setError(null);
                          setNotice(null);
                          try {
                            const res = await resendTgMut.mutateAsync({ id: d.id });
                            setNotice(`텔레그램 재발송 완료 (상태: ${res.telegramStatus})`);
                          } catch (e) {
                            setError(formatApiError(e));
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        텔레그램 재발송
                      </button>
                    </div>

                    {(d.emailLogs.length > 0 || d.telegramLogs.length > 0) && (
                      <div className="space-y-1 border-t border-stone-100 pt-2 text-[11px] text-stone-600">
                        {d.emailLogs.slice(0, 3).map((l, i) => (
                          <div key={String(l.id ?? i)} className="flex justify-between gap-2">
                            <span className="truncate">
                              [메일] {String(l.systemTemplateCode ?? 'MANUAL')} → {String(l.recipientEmail ?? '')}
                            </span>
                            <span className="shrink-0 font-semibold">{String(l.status ?? '')}</span>
                          </div>
                        ))}
                        {d.telegramLogs.slice(0, 3).map((l, i) => (
                          <div key={String(l.id ?? i)} className="flex justify-between gap-2">
                            <span className="truncate">
                              [TG:{String(l.targetType ?? '')}] {String(l.eventType ?? '')}
                            </span>
                            <span className="shrink-0 font-semibold">{String(l.status ?? '')}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Status actions */}
                  <div className="space-y-2 rounded-xl border border-stone-200 p-3.5 text-xs">
                    <p className="font-bold text-stone-800">상태 변경</p>
                    <input
                      type="text"
                      placeholder="사유 (노쇼 복구 시 필수, 취소/노쇼 시 권장)"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                      data-testid="status-reason-input"
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
                    />
                    <div className="flex flex-wrap gap-2">
                      {d.status === 'CONFIRMED' && (
                        <>
                          <button
                            type="button"
                            disabled={statusMut.isPending}
                            onClick={() => void handleStatusChange('NO_SHOW')}
                            data-testid="mark-noshow-btn"
                            className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            노쇼 처리
                          </button>
                          <button
                            type="button"
                            disabled={statusMut.isPending}
                            onClick={() => void handleStatusChange('CANCELLED')}
                            data-testid="mark-cancelled-btn"
                            className="rounded-lg border border-stone-300 bg-stone-100 px-3 py-1.5 font-semibold text-stone-800 hover:bg-stone-200"
                          >
                            예약 취소
                          </button>
                        </>
                      )}
                      {d.status === 'NO_SHOW' && can.canRestoreNoShow && (
                        <button
                          type="button"
                          disabled={statusMut.isPending}
                          onClick={() => void handleStatusChange('CONFIRMED')}
                          data-testid="restore-confirmed-btn"
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                        >
                          확정 복구 (ADMIN)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
