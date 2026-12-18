import { CreditCard } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { formatApiError, isNetworkError } from '../../api/client';
import { createIdempotencyKeys } from '../../api/idempotency';
import {
  useCaptureDeposit,
  useRefundDeposit,
  useVoidDeposit,
  type AdminReservationDetail,
} from '../../api/queries';
import { CopyButton } from '../../components/ui/CopyButton';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { getTodayKst, toKstDateTime } from '../../utils/kst';
import {
  CAPTURE_REASON_LABELS,
  DEPOSIT_BADGE_CLASSES,
  DEPOSIT_HELP,
  depositLabel,
  dDayLabel,
  formatUsd,
  PAYMENT_STATUS_LABELS,
  providerName,
} from './deposit';
import { legacyCapturedPayment } from './legacyTransition';

type Payment = AdminReservationDetail['payments'][number];
export type DepositProcessing = 'COMPLETED' | 'RETRYING';

const num = (p: Payment, k: string) => (typeof p[k] === 'number' ? (p[k] as number) : null);
const str = (p: Payment, k: string) => (typeof p[k] === 'string' && p[k] ? (p[k] as string) : null);

/** Ends a money action: COMPLETED/RETRYING notice text shared by the panel and the status dialog. */
export function depositResultNotice(label: string, processing: DepositProcessing): string {
  return processing === 'COMPLETED'
    ? `${label} 처리가 완료되었습니다.`
    : `${label} 요청이 접수되었습니다. 결제 처리는 서버가 자동 재시도 중입니다(버튼을 다시 누르지 마세요).`;
}

export const UNCERTAIN_PAYMENT_MESSAGE = '결제 처리 결과를 확인할 수 없습니다. 중복 클릭하지 말고 상태를 새로고침하세요.';

/** Error line inside a money dialog; a lost response offers a status refetch instead of a blind retry. */
export function DialogError({ message, onRefresh }: { message: string | null; onRefresh: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" data-testid="deposit-dialog-error" className="space-y-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
      <p>{message}</p>
      {message === UNCERTAIN_PAYMENT_MESSAGE && (
        <button type="button" onClick={onRefresh} className="font-semibold underline">
          상태 재조회
        </button>
      )}
    </div>
  );
}

export function dialogErrorMessage(err: unknown): string {
  return isNetworkError(err) ? UNCERTAIN_PAYMENT_MESSAGE : formatApiError(err);
}

const JOB_TYPE_LABELS: Record<string, string> = {
  PAYMENT_VOID: '예약금 해제',
  PAYMENT_CAPTURE: '예약금 승인',
  PAYMENT_REFUND: '예약금 환불',
};

/** Provider errors can be ~8KB: clamp to 3 lines, full text on hover. */
function JobError({ text }: { text: string }) {
  return (
    <span data-testid="deposit-job-error" title={text} className="mt-0.5 line-clamp-3 break-all font-mono text-[11px]">
      오류: {text}
    </span>
  );
}

/** Deposit state shared by the read-only panel and the Danger Zone actions. */
function depositFlags(d: AdminReservationDetail, canAct: boolean, retrying: boolean) {
  const payments = d.payments;
  const captured = payments.find((p) => num(p, 'capturedAmountUsd') != null);
  // Server outbox state, latest activity first: the first job is the current one. DEAD there = retries exhausted,
  // fixed by pressing the original button again; PENDING/RUNNING = auto retry in progress, buttons wait.
  const jobs = d.depositJobs ?? [];
  const failedJob = jobs[0]?.status === 'DEAD' ? jobs[0] : undefined;
  const activeJob = jobs.find((j) => j.status === 'PENDING' || j.status === 'RUNNING');
  const pending = !!activeJob || (retrying && !failedJob);
  // Still held at the provider: a CANCELLED / NO_SHOW one means its void or capture failed.
  const held = canAct && !pending && d.depositStatus === 'AUTHORIZED';
  // shortcut: 전환기 전용, 레거시 환불 완료 후 삭제. Squarespace deposits are refunded by hand, never through a PG.
  const legacyCaptured = !!legacyCapturedPayment(payments);
  return {
    captured,
    failedJob,
    activeJob,
    pending,
    legacyCaptured,
    canVoid: held,
    canCapture: held && d.status === 'NO_SHOW',
    canRefund: canAct && !pending && !legacyCaptured && d.depositStatus === 'CAPTURED' && captured != null,
  };
}

/** Which original button fixes a failed job, shown only when that button is on screen. */
function retryButtonLabel(jobType: string, f: ReturnType<typeof depositFlags>): string | null {
  if (jobType === 'PAYMENT_REFUND') return f.canRefund ? '환불 (Refund)' : null;
  if (jobType === 'PAYMENT_CAPTURE' && f.canCapture) return '노쇼 위약금 승인';
  return f.canVoid ? '예약금 환불' : null;
}

export function DepositPanel({
  d,
  canAct,
  showPaymentIds,
  retrying,
  onSelectReservation,
}: {
  d: AdminReservationDetail;
  canAct: boolean;
  /** Super admin only: payment provider ids (orderId · authorizationId · captureId · refundId). */
  showPaymentIds: boolean;
  /** Last money response for this reservation was RETRYING (cleared when the deposit status moves). */
  retrying: boolean;
  onSelectReservation: (id: string) => void;
}) {
  const payments = d.payments;
  if (d.depositStatus === 'NA' && payments.length === 0) {
    return (
      <p data-testid="deposit-na" className="rounded-xl border border-stone-200 px-3.5 py-2.5 text-xs text-stone-500">
        예약금 대상 아님 (1~8인)
      </p>
    );
  }

  // Payments arrive newest first; the first one is the active/latest record, the rest are replaced holds.
  const [active, ...history] = payments;
  const flags = depositFlags(d, canAct, retrying);
  const { captured, failedJob, activeJob, pending, legacyCaptured } = flags;
  const retryWith = failedJob ? retryButtonLabel(failedJob.paymentJobType, flags) : null;
  const visitPassed = d.reservedDate < getTodayKst();
  const refunded = captured ? (num(captured, 'refundedAmountUsd') ?? 0) : 0;
  // ADMIN only: the API sends provider null to MANAGER/VIEWER, who get the neutral word instead.
  const provider = providerName(active?.provider);
  const help = DEPOSIT_HELP[d.depositStatus];

  return (
    <section data-testid="deposit-panel" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold text-stone-900">
          <CreditCard className="h-3.5 w-3.5 text-amber-700" />
          예약금
          <span
            data-testid="deposit-status-badge"
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
              DEPOSIT_BADGE_CLASSES[d.depositStatus] ?? 'bg-stone-100 text-stone-700 border-stone-200'
            }`}
          >
            {legacyCaptured ? '환불 필요' : depositLabel(d.depositStatus, d.depositAmountUsd, d.depositCapturedAmountUsd)}
          </span>
          {pending && (
            <span data-testid="deposit-retrying-badge" className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              재시도 중
            </span>
          )}
          {failedJob && (
            <span data-testid="deposit-dead-badge" className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
              결제 처리 실패
            </span>
          )}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5" data-testid="deposit-summary">
        {d.depositStatus === 'CARD_SAVED' ? (
          <Field label="가승인 예정액" value={formatUsd(d.depositAmountUsd)} testId="deposit-hold-planned" />
        ) : (
          <Field label="가승인액" value={formatUsd(d.totalAuthorizedAmountUsd)} />
        )}
        {provider && <Field label="결제사" value={provider} testId="deposit-provider" />}
        {typeof active?.cardLast4 === 'string' && (
          <Field label="카드" value={`${typeof active.cardBrand === 'string' ? active.cardBrand : ''} •••• ${active.cardLast4}`.trim()} testId="deposit-card" />
        )}
        {d.depositExpiresAt && (
          <Field
            label="가승인 만료"
            value={`${toKstDateTime(d.depositExpiresAt).slice(0, 16)} (${dDayLabel(d.depositExpiresAt)})`}
          />
        )}
        {captured && (
          <>
            <Field label="승인액" value={money(captured, 'capturedAmountUsd')} />
            <Field label="환불액" value={money(captured, 'refundedAmountUsd')} />
            <Field label={`${providerName(captured.provider) ?? '결제사'} 수수료`} value={money(captured, 'providerFeeUsd')} />
            <Field label="지점 정산액" value={money(captured, 'netAmountUsd')} />
            {refunded > 0 && <RefundFeeFields p={captured} refunded={refunded} />}
          </>
        )}
      </dl>

      {pending && (
        <p data-testid="deposit-retrying-notice" className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-amber-900">
          결제 처리를 서버가 자동 재시도하고 있습니다. 완료되면 자동으로 갱신됩니다.
          {activeJob && activeJob.attempts > 0 && (
            <span className="mt-1 block break-words">
              {JOB_TYPE_LABELS[activeJob.paymentJobType]} {activeJob.attempts}회 시도 · 다음 시도{' '}
              {toKstDateTime(activeJob.nextAttemptAt).slice(0, 16)}
              {activeJob.lastError && <JobError text={activeJob.lastError} />}
            </span>
          )}
        </p>
      )}
      {failedJob && (
        <div data-testid="deposit-dead-notice" className="rounded-lg bg-red-50 px-2.5 py-1.5 text-red-800 break-words">
          <p className="font-semibold">
            {JOB_TYPE_LABELS[failedJob.paymentJobType]} 실패 · {toKstDateTime(failedJob.updatedAt).slice(0, 16)}
          </p>
          {failedJob.lastError && <JobError text={failedJob.lastError} />}
          {retryWith && <p data-testid="deposit-dead-guide" className="mt-1">아래 [{retryWith}] 버튼으로 다시 처리하세요.</p>}
        </div>
      )}
      {d.status === 'CONFIRMED' && d.depositStatus === 'AUTHORIZED' && visitPassed && (
        <p data-testid="deposit-auto-void-notice" className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-blue-900">
          방문일+1 밤 12시에 해제 예정 (방문일+1 까지 노쇼 처리 가능)
        </p>
      )}
      {help && (
        <p
          data-testid="deposit-status-help"
          className={`rounded-lg px-2.5 py-1.5 ${d.depositStatus === 'AUTH_FAILED' || d.depositStatus === 'DEPOSIT_PENDING' ? 'bg-red-50 text-red-800' : 'bg-stone-100 text-stone-700'}`}
        >
          {help}
        </p>
      )}
      {d.depositStatus === 'DEPOSIT_PENDING' && d.depositDueAt && (
        <p data-testid="deposit-due-at" className="font-semibold text-red-800">
          결제 기한: {toKstDateTime(d.depositDueAt).slice(5, 16).replace('-', '/')} (KST)
        </p>
      )}
      {d.depositStatus === 'EXPIRED' && (
        <p className="rounded-lg bg-red-50 px-2.5 py-1.5 font-semibold text-red-800">
          가승인이 만료되어 예약금 처리를 할 수 없습니다. 필요하면 재예약을 안내하세요.
        </p>
      )}
      {d.depositStatus === 'CAPTURE_DECLINED' && (
        <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-red-800">
          카드사가 승인을 거절했습니다(매장 손실). 재청구는 지원하지 않습니다.
        </p>
      )}
      {d.depositStatus === 'TRANSFERRED' && d.transferredTo && (
        <button type="button" onClick={() => onSelectReservation(d.transferredTo!.id)} className="text-blue-800 underline">
          가승인이 이동된 예약 {d.transferredTo.reservationCode}으로 이전되었습니다
        </button>
      )}

      {active && (
        <div className="space-y-2 border-t border-amber-200/70 pt-2">
          <PaymentCard p={active} showIds={showPaymentIds} testId="payment-active" />
          {history.length > 0 && (
            <details data-testid="payment-history">
              <summary className="cursor-pointer font-semibold text-stone-600">이전 가승인 이력 ({history.length})</summary>
              <div className="mt-2 space-y-2">
                {history.map((p, i) => (
                  <PaymentCard key={String(p.id ?? i)} p={p} showIds={showPaymentIds} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}

    </section>
  );
}

/** Shared look of every Danger Zone button (red outline; the theme colour is reserved for primary actions). */
export const DANGER_BTN =
  'w-full rounded-lg border border-red-300 bg-white px-3 py-2 font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50';

/** One Danger Zone group: small heading plus one muted line. */
export function DangerGroupHeading({ title, note }: { title: string; note: string }) {
  return (
    <div>
      <h4 className="text-[13px] font-semibold text-stone-900">{title}</h4>
      <p className="text-stone-500">{note}</p>
    </div>
  );
}

/** Void / refund buttons, rendered inside the drawer's Danger Zone (irreversible provider actions). */
export function DepositActions({
  d,
  canAct,
  retrying,
  onResult,
  onFailure,
  onRefresh,
}: {
  d: AdminReservationDetail;
  canAct: boolean;
  retrying: boolean;
  onResult: (message: string, processing?: DepositProcessing) => void;
  onFailure: (err: unknown, message?: string) => void;
  onRefresh: () => void;
}) {
  const voidMut = useVoidDeposit();
  const captureMut = useCaptureDeposit();
  const refundMut = useRefundDeposit();
  const keys = useRef(createIdempotencyKeys()).current;
  const [dialog, setDialog] = useState<'void' | 'capture' | 'refund' | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  function openDialog(next: 'void' | 'capture' | 'refund' | null) {
    setDialogError(null);
    setDialog(next);
  }

  function dialogFail(err: unknown) {
    setDialogError(dialogErrorMessage(err));
    if (isNetworkError(err)) onFailure(err);
  }

  const { captured, canVoid, canCapture, canRefund } = depositFlags(d, canAct, retrying);
  if (!canVoid && !canCapture && !canRefund && !dialog) return null;
  const busy = voidMut.isPending || captureMut.isPending || refundMut.isPending;
  const providerWord = providerName((captured ?? d.payments[0])?.provider) ?? '결제사';

  return (
    <div data-testid="danger-deposit" className="space-y-2 border-t border-red-200 pt-3">
      <DangerGroupHeading title="예약금" note={`${providerWord}에 즉시 반영되며 되돌릴 수 없습니다.`} />
      {(canVoid || canCapture || canRefund) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {canCapture && (
            <button type="button" disabled={busy} onClick={() => openDialog('capture')} data-testid="deposit-capture-btn" className={DANGER_BTN}>
              노쇼 위약금 승인
            </button>
          )}
          {canVoid && (
            <button type="button" disabled={busy} onClick={() => openDialog('void')} data-testid="deposit-void-btn" className={DANGER_BTN}>
              예약금 환불
            </button>
          )}
          {canRefund && (
            <button type="button" disabled={busy} onClick={() => openDialog('refund')} data-testid="deposit-refund-btn" className={DANGER_BTN}>
              환불 (Refund)
            </button>
          )}
        </div>
      )}

      {dialog === 'void' && (
        <VoidDialog
          d={d}
          error={<DialogError message={dialogError} onRefresh={onRefresh} />}
          busy={voidMut.isPending}
          onClose={() => openDialog(null)}
          onConfirm={async (reason) => {
            try {
              const payload = { id: d.id, ...(reason ? { reason } : {}) };
              const res = await keys.run('void', payload, (idempotencyKey) =>
                voidMut.mutateAsync({ ...payload, idempotencyKey }),
              );
              openDialog(null);
              onResult(depositResultNotice('예약금 환불', res.depositProcessing), res.depositProcessing);
            } catch (err) {
              dialogFail(err);
            }
          }}
        />
      )}
      {dialog === 'capture' && (
        <CaptureDialog
          d={d}
          error={<DialogError message={dialogError} onRefresh={onRefresh} />}
          busy={captureMut.isPending}
          onClose={() => openDialog(null)}
          onConfirm={async (reason) => {
            try {
              const payload = { id: d.id, ...(reason ? { reason } : {}) };
              const res = await keys.run('capture', payload, (idempotencyKey) =>
                captureMut.mutateAsync({ ...payload, idempotencyKey }),
              );
              openDialog(null);
              onResult(depositResultNotice(`노쇼 위약금 승인 (${formatUsd(res.captureAmountUsd)})`, res.depositProcessing), res.depositProcessing);
            } catch (err) {
              dialogFail(err);
            }
          }}
        />
      )}
      {dialog === 'refund' && captured && (
        <RefundDialog
          capturedUsd={num(captured, 'capturedAmountUsd') ?? 0}
          providerWord={providerWord}
          error={<DialogError message={dialogError} onRefresh={onRefresh} />}
          busy={refundMut.isPending}
          onClose={() => openDialog(null)}
          onConfirm={async (refundRate, reason) => {
            try {
              const payload = { id: d.id, refundRate, reason };
              const res = await keys.run('refund', payload, (idempotencyKey) =>
                refundMut.mutateAsync({ ...payload, idempotencyKey }),
              );
              openDialog(null);
              onResult(
                depositResultNotice(`${refundRate}% 환불 (${formatUsd(res.refundAmountUsd)})`, res.depositProcessing),
                res.depositProcessing,
              );
            } catch (err) {
              dialogFail(err);
            }
          }}
        />
      )}
    </div>
  );
}

/** Fee the provider returned on refund and what the store finally bears (capture fee - returned fee). */
function RefundFeeFields({ p, refunded }: { p: Payment; refunded: number }) {
  const fee = num(p, 'providerFeeUsd');
  const returned = num(p, 'refundedFeeUsd');
  const net = num(p, 'netAmountUsd');
  const borne = fee != null && returned != null ? Math.round((fee - returned) * 100) / 100 : null;
  const settled = net != null && returned != null ? Math.round((net - refunded + returned) * 100) / 100 : null;
  return (
    <>
      <Field label="환불 시 반환 수수료" value={returned == null ? '-' : formatUsd(returned)} testId="deposit-refund-fee-returned" />
      <Field label="최종 부담 수수료" value={borne == null ? '-' : formatUsd(borne)} testId="deposit-fee-borne" />
      <Field label="환불 후 정산액" value={settled == null ? '-' : formatUsd(settled)} testId="deposit-settled-after-refund" />
    </>
  );
}

function money(p: Payment, k: string) {
  const v = num(p, k);
  return v == null ? '-' : formatUsd(v);
}

function Field({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div data-testid={testId}>
      <dt className="text-[11px] text-stone-500">{label}</dt>
      <dd className="font-mono font-semibold text-stone-900">{value}</dd>
    </div>
  );
}

function PaymentCard({ p, showIds, testId }: { p: Payment; showIds: boolean; testId?: string }) {
  const status = String(p.status ?? '');
  const kind = p.paymentKind === 'INCREMENTAL' ? '추가 가승인(증원·날짜 연기)' : '최초 가승인';
  const reason = str(p, 'captureReason');
  const penalty = num(p, 'penaltyRate');
  const amounts: [string, string][] = (
    [
      ['승인액', 'capturedAmountUsd'],
      ['환불액', 'refundedAmountUsd'],
      ['수수료', 'providerFeeUsd'],
      ['반환 수수료', 'refundedFeeUsd'],
      ['정산액', 'netAmountUsd'],
    ] as const
  ).flatMap(([l, k]) => (num(p, k) == null ? [] : [[l, money(p, k)] as [string, string]]));
  const times = (
    [
      ['가승인', 'authorizedAt'],
      ['만료', 'expiresAt'],
      ['취소', 'voidedAt'],
      ['승인', 'capturedAt'],
      ['환불', 'refundedAt'],
    ] as const
  ).flatMap(([l, k]) => {
    const v = str(p, k);
    return v ? [`${l} ${toKstDateTime(v).slice(0, 16)}`] : [];
  });
  const ids = (showIds ? (['orderId', 'authorizationId', 'captureId', 'refundId'] as const) : []).flatMap((k) => {
    const v = str(p, k);
    return v ? [[k, v] as const] : [];
  });

  return (
    <div data-testid={testId} className="space-y-1 rounded-lg border border-stone-200 bg-white p-2.5 text-[11px] text-stone-700">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-semibold text-stone-900">
          {kind} · {money(p, 'authorizedAmountUsd')}
        </span>
        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-semibold">{PAYMENT_STATUS_LABELS[status] ?? status}</span>
      </div>
      {(reason || penalty != null) && (
        <p>
          {reason && <>사유: {CAPTURE_REASON_LABELS[reason] ?? reason} · </>}
          {penalty != null && <>위약금 {penalty}%</>}
        </p>
      )}
      {amounts.length > 0 && <p className="font-mono">{amounts.map(([l, v]) => `${l} ${v}`).join(' · ')}</p>}
      {times.length > 0 && <p className="text-stone-500">{times.join(' · ')}</p>}
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {ids.map(([k, v]) => (
            <CopyButton key={k} label={k} value={v} />
          ))}
        </div>
      )}
    </div>
  );
}

function VoidDialog({
  d,
  error,
  busy,
  onClose,
  onConfirm,
}: {
  d: AdminReservationDetail;
  error: ReactNode;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  return (
    <ModalFrame title="예약금 환불" onClose={onClose} busy={busy} testId="deposit-void-dialog">
      {error}
      <p className="font-semibold text-stone-900">
        가승인액 {formatUsd(d.totalAuthorizedAmountUsd)} 전액을 해제합니다.
      </p>
      <p className="text-stone-600">
        실제 청구가 일어나지 않아 수수료는 $0입니다. 예약 상태는 바뀌지 않습니다. 카드사 실제 해제는 3~7영업일이 걸릴 수
        있습니다.
      </p>
      <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="deposit-void-effect">
        해제가 끝나면 고객에게 예약금 해제 메일, 지점·통합 예약알림 텔레그램이 발송됩니다.
      </p>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="메모 (선택)"
        className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
      />
      <DialogButtons busy={busy} onClose={onClose} confirmLabel="예약금 환불" testId="deposit-void-confirm" onConfirm={() => void onConfirm(reason.trim())} />
    </ModalFrame>
  );
}

/** No-show 100% capture again, after the capture from 노쇼 확정 failed (reservation stays NO_SHOW). */
function CaptureDialog({
  d,
  error,
  busy,
  onClose,
  onConfirm,
}: {
  d: AdminReservationDetail;
  error: ReactNode;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  return (
    <ModalFrame title="노쇼 위약금 승인" onClose={onClose} busy={busy} testId="deposit-capture-dialog">
      {error}
      <p className="font-semibold text-stone-900">
        가승인액 {formatUsd(d.totalAuthorizedAmountUsd)} 전액(100%)을 노쇼 위약금으로 승인합니다.
      </p>
      <p className="text-stone-600">고객 카드에 실제로 청구되며 되돌릴 수 없습니다. 예약 상태(노쇼)는 바뀌지 않습니다.</p>
      <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="deposit-capture-effect">
        승인이 끝나면 고객에게 예약금 승인 메일, 지점·통합 예약알림 텔레그램이 발송됩니다.
      </p>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="메모 (선택)"
        className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
      />
      <DialogButtons busy={busy} onClose={onClose} confirmLabel="노쇼 위약금 승인" testId="deposit-capture-confirm" onConfirm={() => void onConfirm(reason.trim())} />
    </ModalFrame>
  );
}

function RefundDialog({
  capturedUsd,
  providerWord,
  error,
  busy,
  onClose,
  onConfirm,
}: {
  capturedUsd: number;
  providerWord: string;
  error: ReactNode;
  busy: boolean;
  onClose: () => void;
  onConfirm: (rate: 50 | 100, reason: string) => Promise<void>;
}) {
  const [rate, setRate] = useState<50 | 100 | null>(null);
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const amount = rate ? Math.round(capturedUsd * rate) / 100 : 0;
  const valid = rate != null && reason.trim().length >= 5;

  return (
    <ModalFrame title="예약금 환불 (Refund)" onClose={onClose} busy={busy} testId="deposit-refund-dialog">
      {error}
      {step === 1 ? (
        <>
          <p className="text-stone-700">승인액 {formatUsd(capturedUsd)} 기준으로 환불 비율을 선택하세요.</p>
          <fieldset className="space-y-1.5">
            {([100, 50] as const).map((r) => (
              <label key={r} className="flex items-center gap-2 rounded-lg border border-stone-200 px-2.5 py-2">
                <input type="radio" name="refund-rate" checked={rate === r} onChange={() => setRate(r)} data-testid={`refund-rate-${r}`} />
                <span className="font-semibold">{r === 100 ? '전체 환불 (100%)' : '부분 환불 (50%)'}</span>
                <span className="ml-auto font-mono">{formatUsd(Math.round(capturedUsd * r) / 100)}</span>
              </label>
            ))}
          </fieldset>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="환불 사유 (5자 이상 필수)"
            data-testid="refund-reason-input"
            className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
          />
          <DialogButtons busy={busy} onClose={onClose} confirmLabel="다음" disabled={!valid} testId="deposit-refund-next" onConfirm={() => setStep(2)} />
        </>
      ) : (
        <>
          <p data-testid="deposit-refund-summary" className="rounded-lg bg-rose-50 px-3 py-2 font-semibold text-rose-900">
            {formatUsd(amount)} ({rate}%)를 고객 카드로 환불합니다. 환불은 취소할 수 없습니다.
          </p>
          <p className="text-stone-600">
            승인 때 낸 {providerWord} 수수료는 전부 돌아오지 않을 수 있습니다(고정 수수료 등). 실제 반환액은 환불 후 예약금 패널에 표시됩니다.
          </p>
          <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="deposit-refund-effect">
            환불이 끝나면 고객에게 환불 완료 메일, 지점·통합 예약알림 텔레그램이 발송됩니다.
          </p>
          <p className="text-stone-600">사유: {reason.trim()}</p>
          <DialogButtons
            busy={busy}
            onClose={() => setStep(1)}
            closeLabel="뒤로"
            confirmLabel="환불 실행"
            testId="deposit-refund-confirm"
            onConfirm={() => void onConfirm(rate!, reason.trim())}
          />
        </>
      )}
    </ModalFrame>
  );
}

export function DialogButtons({
  busy,
  disabled = false,
  onClose,
  onConfirm,
  closeLabel = '닫기',
  confirmLabel,
  testId,
}: {
  busy: boolean;
  disabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  closeLabel?: string;
  confirmLabel: string;
  testId: string;
}) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-700">
        {closeLabel}
      </button>
      <button
        type="button"
        disabled={busy || disabled}
        onClick={onConfirm}
        data-testid={testId}
        className="rounded-lg bg-[#8B2635] px-4 py-2 font-semibold text-white disabled:opacity-50"
      >
        {busy ? '처리 중...' : confirmLabel}
      </button>
    </div>
  );
}
