import { useState, type ReactNode } from 'react';
import type { AdminReservationDetail } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { DialogButtons } from './DepositPanel';
import {
  captureAmountUsd,
  daysUntilVisit,
  formatUsd,
  policyDepositAction,
  type DepositAction,
} from './deposit';

const MIN_REASON = 5;

const ACTION_COPY: Record<DepositAction, { label: string; detail: string }> = {
  VOID: { label: '전체 해제 (VOID)', detail: '100% 환불 · 수수료 $0' },
  CAPTURE_50: { label: '50% 매입 (CAPTURE_50)', detail: '50% 환불 · 잔여 자동 해제' },
  CAPTURE_100: { label: '100% 매입 (CAPTURE_100)', detail: '환불 불가' },
};

/** NO_SHOW / CANCELLED on a reservation holding an AUTHORIZED deposit: pick depositAction, reason, then confirm twice. */
export function DepositStatusDialog({
  d,
  kind,
  error,
  busy,
  onClose,
  onConfirm,
}: {
  d: AdminReservationDetail;
  kind: 'NO_SHOW' | 'CANCELLED';
  error: ReactNode;
  busy: boolean;
  onClose: () => void;
  onConfirm: (depositAction: DepositAction, reason: string) => void;
}) {
  const days = daysUntilVisit(d.reservedDate);
  const policy: DepositAction = kind === 'NO_SHOW' ? 'CAPTURE_100' : policyDepositAction(days);
  const [action, setAction] = useState<DepositAction>(policy);
  const [reason, setReason] = useState('');
  const [graceChecked, setGraceChecked] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const authorized = d.totalAuthorizedAmountUsd;
  const amount = captureAmountUsd(authorized, action);
  const reasonLen = reason.trim().length;
  const reasonOk = reasonLen >= MIN_REASON;
  const graceOk = kind === 'CANCELLED' || graceChecked;
  const valid = reasonOk && graceOk;
  const title = kind === 'NO_SHOW' ? '노쇼 확정 + 보증금 매입' : '예약 취소 + 보증금 처리';
  const dayLabel = days > 0 ? `D-${days}` : days === 0 ? '당일' : `D+${-days}`;

  return (
    <ModalFrame title={title} onClose={onClose} busy={busy} testId="deposit-status-dialog">
      {error}
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-stone-50 p-2.5">
        <div>
          <dt className="text-stone-500">예약자</dt>
          <dd className="font-semibold text-stone-900">
            {d.guestName} · {d.reservationCode}
          </dd>
        </div>
        <div>
          <dt className="text-stone-500">방문 일시 (KST)</dt>
          <dd className="font-semibold text-stone-900">
            {d.reservedDate} {d.slotTime} ({dayLabel})
          </dd>
        </div>
        <div>
          <dt className="text-stone-500">가승인액</dt>
          <dd className="font-mono font-semibold text-stone-900">{formatUsd(authorized)}</dd>
        </div>
      </dl>

      {step === 1 ? (
        <>
          {kind === 'NO_SHOW' ? (
            <>
              <p data-testid="noshow-capture-amount" className="rounded-lg bg-rose-50 px-3 py-2 font-semibold text-rose-900">
                가승인액 {formatUsd(authorized)} 100% 전액을 매입합니다(환불 불가).
              </p>
              <label className="flex items-center gap-2 text-stone-700">
                <input
                  type="checkbox"
                  checked={graceChecked}
                  onChange={(e) => setGraceChecked(e.target.checked)}
                  data-testid="noshow-grace-checkbox"
                />
                방문 시각 10분 지각 유예가 지났고 고객과 연락되지 않음을 확인했습니다
              </label>
            </>
          ) : (
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-stone-600">
                정책 기본값({dayLabel}): <strong className="text-stone-900">{ACTION_COPY[policy].label}</strong>
              </legend>
              {(Object.keys(ACTION_COPY) as DepositAction[]).map((a) => (
                <label key={a} className="flex items-center gap-2 rounded-lg border border-stone-200 px-2.5 py-2">
                  <input
                    type="radio"
                    name="deposit-action"
                    checked={action === a}
                    onChange={() => setAction(a)}
                    data-testid={`deposit-action-${a}`}
                  />
                  <span>
                    <span className="font-semibold">{ACTION_COPY[a].label}</span>
                    <span className="ml-1 text-stone-500">{ACTION_COPY[a].detail}</span>
                  </span>
                  <span className="ml-auto font-mono">매입 {formatUsd(captureAmountUsd(authorized, a))}</span>
                </label>
              ))}
              {action !== policy && (
                <p data-testid="deposit-exception-warning" role="alert" className="rounded-lg bg-amber-100 px-2.5 py-1.5 font-semibold text-amber-900">
                  정책 기본값과 다른 예외 처리입니다. 예외 사유를 명확히 기록하세요.
                </p>
              )}
            </fieldset>
          )}
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={kind === 'NO_SHOW' ? '노쇼 사유 (5자 이상 필수)' : '취소 사유 (5자 이상 필수)'}
            data-testid="deposit-status-reason"
            aria-describedby="deposit-status-hint"
            className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
          />
          {/* Say why "다음" is disabled instead of leaving a silent grey button. */}
          <ul id="deposit-status-hint" data-testid="deposit-status-hint" className="space-y-0.5">
            <li className={reasonOk ? 'text-emerald-700' : 'text-rose-700'}>
              {reasonOk ? '✓' : '•'} 사유 {reasonLen}/{MIN_REASON}자 이상
            </li>
            {kind === 'NO_SHOW' && (
              <li className={graceOk ? 'text-emerald-700' : 'text-rose-700'}>
                {graceOk ? '✓' : '•'} 지각 유예·연락 두절 확인 체크
              </li>
            )}
          </ul>
          <DialogButtons busy={busy} disabled={!valid} onClose={onClose} confirmLabel="다음" testId="deposit-status-next" onConfirm={() => setStep(2)} />
        </>
      ) : (
        <>
          <p data-testid="deposit-status-summary" className="rounded-lg bg-rose-50 px-3 py-2 font-semibold text-rose-900">
            {kind === 'NO_SHOW' ? '노쇼로 확정하고' : '예약을 취소하고'}{' '}
            {action === 'VOID' ? `가승인 ${formatUsd(authorized)}을 전액 해제합니다.` : `보증금 ${formatUsd(amount)}을 매입합니다.`} 이 작업은
            되돌릴 수 없습니다.
          </p>
          <p className="text-stone-600">사유: {reason.trim()}</p>
          <DialogButtons
            busy={busy}
            onClose={() => setStep(1)}
            closeLabel="뒤로"
            confirmLabel="실행"
            testId="deposit-status-confirm"
            onConfirm={() => onConfirm(action, reason.trim())}
          />
        </>
      )}
    </ModalFrame>
  );
}
