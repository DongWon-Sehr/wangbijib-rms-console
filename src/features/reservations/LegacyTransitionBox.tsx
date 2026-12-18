// shortcut: 전환기 전용(카톡 전송 포함), 레거시 환불 완료 후 삭제
import { ExternalLink } from 'lucide-react';
import { useRef, useState } from 'react';
import { createIdempotencyKeys } from '../../api/idempotency';
import { useMarkLegacyPaid, useMarkLegacyRefunded, type AdminReservationDetail } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { DANGER_BTN, DialogButtons, DialogError, dialogErrorMessage } from './DepositPanel';
import { KakaoShareButton } from './KakaoShareButton';
import { LEGACY_IMPORT_MARKER } from './kakaoShare';
import { legacyCapturedPayment, legacyPayment, squarespaceOrderLink } from './legacyTransition';

const ACTION_BTN =
  'inline-flex items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50';

/** ADMIN only (caller gates), every reservation: KakaoTalk share; old-site (Squarespace) ones add the manual refund link and mark-refunded;
 *  imported DEPOSIT_PENDING ones paid on the old Squarespace link instead get mark-paid (staff-created ones pay on the new site). */
export function LegacyTransitionBox({
  d,
  dirty,
  onNotice,
  onError,
}: {
  d: AdminReservationDetail;
  dirty: boolean;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const mut = useMarkLegacyRefunded();
  const keys = useRef(createIdempotencyKeys()).current;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const link = squarespaceOrderLink(navigator.userAgent, navigator.maxTouchPoints);
  const isLegacy = !!legacyPayment(d.payments);
  const needsRefund = !!legacyCapturedPayment(d.payments);
  const legacyUnpaid = d.depositStatus === 'DEPOSIT_PENDING' && d.privateNotes?.split('\n')[0] === LEGACY_IMPORT_MARKER;
  const paidMut = useMarkLegacyPaid();
  const [paidOpen, setPaidOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const amountUsd = Number(amount);
  const amountValid = amount.trim() !== '' && amountUsd > 0 && amountUsd <= 10000;

  async function markPaid() {
    setDialogError(null);
    try {
      await keys.run('legacy-paid', { id: d.id, amountUsd }, (idempotencyKey) => paidMut.mutateAsync({ id: d.id, amountUsd, idempotencyKey }));
      setPaidOpen(false);
      onNotice('Squarespace 결제를 기록했습니다. 예약금이 \'환불 필요\' 상태로 바뀌었고 리마인더·자동 취소는 멈췄습니다.');
    } catch (err) {
      setDialogError(dialogErrorMessage(err));
    }
  }

  async function markRefunded() {
    setDialogError(null);
    try {
      await keys.run('legacy-refunded', { id: d.id }, (idempotencyKey) => mut.mutateAsync({ id: d.id, idempotencyKey }));
      setConfirmOpen(false);
      onNotice('예약금 환불 완료로 처리했습니다. 고객에게 환불 안내 메일을 이메일 알림의 [메일 발송](템플릿 메일)으로 보내세요.');
    } catch (err) {
      setDialogError(dialogErrorMessage(err));
    }
  }

  return (
    <section data-testid="legacy-transition-box" className="space-y-2.5 rounded-xl border border-stone-300 bg-stone-50 p-3.5 text-xs">
      <div>
        <h3 className="font-bold text-stone-900">전환기 임시 작업</h3>
        <p className="text-stone-500">
          {isLegacy ? '이전 사이트(Squarespace)에서 결제된 예약입니다. ' : ''}전환기가 끝나면 없어질 기능입니다.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <KakaoShareButton d={d} dirty={dirty} onError={onError} />
        {isLegacy && (
          <a href={link.href} target={link.target} rel="noopener" data-testid="legacy-squarespace-link" className={ACTION_BTN}>
            Squarespace 환불처리 <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {needsRefund && (
          <button
            type="button"
            disabled={mut.isPending}
            onClick={() => {
              setDialogError(null);
              setConfirmOpen(true);
            }}
            data-testid="legacy-refunded-btn"
            className={DANGER_BTN}
          >
            환불 완료 처리
          </button>
        )}
        {legacyUnpaid && (
          <button
            type="button"
            disabled={paidMut.isPending}
            onClick={() => {
              setDialogError(null);
              setAmount(String(d.depositAmountUsd));
              setPaidOpen(true);
            }}
            data-testid="legacy-paid-btn"
            className={ACTION_BTN}
          >
            Squarespace 결제 확인
          </button>
        )}
      </div>

      {paidOpen && (
        <ModalFrame title="Squarespace 결제 확인" onClose={() => setPaidOpen(false)} busy={paidMut.isPending} testId="legacy-paid-dialog">
          <DialogError message={dialogError} onRefresh={() => setPaidOpen(false)} />
          <p className="text-stone-600">
            이전 Squarespace 결제 링크로 예약금을 받은 경우. 결제 대기를 해제하고 '환불 필요' 상태로 바꿉니다. 리마인더·자동 취소가 멈춥니다.
          </p>
          <label className="block space-y-1">
            <span className="font-semibold text-stone-700">받은 금액 (USD)</span>
            <input
              type="number"
              min={0.01}
              max={10000}
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="legacy-paid-amount"
              className="w-full rounded-lg border border-stone-300 px-2.5 py-2"
            />
          </label>
          <DialogButtons
            busy={paidMut.isPending}
            disabled={!amountValid}
            onClose={() => setPaidOpen(false)}
            confirmLabel="결제 확인"
            testId="legacy-paid-confirm"
            onConfirm={() => void markPaid()}
          />
        </ModalFrame>
      )}

      {confirmOpen && (
        <ModalFrame title="환불 완료 처리" onClose={() => setConfirmOpen(false)} busy={mut.isPending} testId="legacy-refunded-dialog">
          <DialogError message={dialogError} onRefresh={() => setConfirmOpen(false)} />
          <p className="font-semibold text-stone-900">Squarespace에서 환불을 먼저 마친 뒤 실행하세요.</p>
          <p className="text-stone-600">
            예약금과 결제 상태를 환불 완료로 바꿉니다. 결제사 요청은 보내지 않으며 되돌릴 수 없습니다.
          </p>
          <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" data-testid="legacy-refunded-effect">
            고객 메일은 자동 발송되지 않습니다. 환불 안내 메일은 이메일 알림의 [메일 발송](템플릿 메일)으로 따로 보내세요.
          </p>
          <DialogButtons
            busy={mut.isPending}
            onClose={() => setConfirmOpen(false)}
            confirmLabel="환불 완료 처리"
            testId="legacy-refunded-confirm"
            onConfirm={() => void markRefunded()}
          />
        </ModalFrame>
      )}
    </section>
  );
}
