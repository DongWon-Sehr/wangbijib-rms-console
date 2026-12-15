// shortcut: 전환기 전용, 레거시 환불 완료 후 삭제
import { ExternalLink } from 'lucide-react';
import { useRef, useState } from 'react';
import { createIdempotencyKeys } from '../../api/idempotency';
import { useMarkLegacyRefunded, type AdminReservationDetail } from '../../api/queries';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { DANGER_BTN, DialogButtons, DialogError, dialogErrorMessage } from './DepositPanel';
import { buildKakaoShareText, legacyCapturedPayment, squarespaceOrderLink } from './legacyTransition';

const KAKAO_SDK_URL = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.7/kakao.min.js';

type KakaoSdk = {
  isInitialized(): boolean;
  init(key: string): void;
  Share: { sendDefault(args: Record<string, unknown>): Promise<unknown> | void };
};

let kakaoSdk: Promise<KakaoSdk> | null = null;

/** Loads the Kakao JS SDK on first use only (no script on normal page loads). */
function loadKakao(key: string): Promise<KakaoSdk> {
  kakaoSdk ??= new Promise<KakaoSdk>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = KAKAO_SDK_URL;
    s.async = true;
    s.onload = () => resolve((window as unknown as { Kakao: KakaoSdk }).Kakao);
    s.onerror = () => {
      kakaoSdk = null;
      s.remove();
      reject(new Error('Kakao SDK load failed'));
    };
    document.head.appendChild(s);
  }).then((k) => {
    if (!k.isInitialized()) k.init(key);
    return k;
  });
  return kakaoSdk;
}

const ACTION_BTN =
  'inline-flex items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50';

/** Old-site (Squarespace) reservations only, ADMIN only: manual refund link, mark-refunded, staff KakaoTalk share. */
export function LegacyTransitionBox({
  d,
  dirty,
  onNotice,
  onError,
}: {
  d: AdminReservationDetail;
  /** Unsaved edit form: the message must match the saved reservation. */
  dirty: boolean;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const mut = useMarkLegacyRefunded();
  const keys = useRef(createIdempotencyKeys()).current;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const link = squarespaceOrderLink(navigator.userAgent, navigator.maxTouchPoints);
  const needsRefund = !!legacyCapturedPayment(d.payments);

  async function markRefunded() {
    setDialogError(null);
    try {
      await keys.run('legacy-refunded', { id: d.id }, (idempotencyKey) => mut.mutateAsync({ id: d.id, idempotencyKey }));
      setConfirmOpen(false);
      onNotice('보증금 환불 완료로 처리했습니다. 고객에게 환불 안내 메일을 이메일 알림의 [메일 발송](템플릿 메일)으로 보내세요.');
    } catch (err) {
      setDialogError(dialogErrorMessage(err));
    }
  }

  async function shareKakao() {
    if (dirty) return onError('변경된 내용이 있습니다. 먼저 저장한 뒤 전송하세요.');
    const key = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
    if (!key) return onError('카카오 JavaScript 키(VITE_KAKAO_JS_KEY)가 설정되지 않아 카톡 전송을 할 수 없습니다. 관리자에게 문의하세요.');
    const text = buildKakaoShareText(d);
    const url = `${window.location.origin}/reservations/${d.id}`;
    setSharing(true);
    try {
      if (window.innerWidth < 768 && navigator.share) {
        await navigator.share({ text });
      } else {
        const kakao = await loadKakao(key);
        await kakao.Share.sendDefault({
          objectType: 'text',
          text,
          link: { webUrl: url, mobileWebUrl: url },
          buttons: [{ title: '예약 확인', link: { webUrl: url, mobileWebUrl: url } }],
        });
      }
    } catch (err) {
      // The user closing the OS share sheet is not an error.
      if (!(err instanceof DOMException && err.name === 'AbortError')) onError('카카오톡 실행에 실패했습니다.');
    } finally {
      setSharing(false);
    }
  }

  return (
    <section data-testid="legacy-transition-box" className="space-y-2.5 rounded-xl border border-stone-300 bg-stone-50 p-3.5 text-xs">
      <div>
        <h3 className="font-bold text-stone-900">전환기 임시 작업</h3>
        <p className="text-stone-500">이전 사이트(Squarespace)에서 결제된 예약입니다. 레거시 환불이 끝나면 없어질 기능입니다.</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <a href={link.href} target={link.target} rel="noopener" data-testid="legacy-squarespace-link" className={ACTION_BTN}>
          Squarespace 환불처리 <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <button type="button" disabled={sharing} onClick={() => void shareKakao()} data-testid="legacy-kakao-btn" className={ACTION_BTN}>
          카톡 전송
        </button>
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
      </div>

      {confirmOpen && (
        <ModalFrame title="환불 완료 처리" onClose={() => setConfirmOpen(false)} busy={mut.isPending} testId="legacy-refunded-dialog">
          <DialogError message={dialogError} onRefresh={() => setConfirmOpen(false)} />
          <p className="font-semibold text-stone-900">Squarespace에서 환불을 먼저 마친 뒤 실행하세요.</p>
          <p className="text-stone-600">
            보증금과 결제 상태를 환불 완료로 바꿉니다. 결제사 요청은 보내지 않으며 되돌릴 수 없습니다.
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
