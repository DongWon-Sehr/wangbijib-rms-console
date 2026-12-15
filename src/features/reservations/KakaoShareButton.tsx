import { useState } from 'react';
import type { AdminReservationDetail } from '../../api/queries';
import { buildKakaoShareText } from './kakaoShare';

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

/** ADMIN only (caller gates): staff KakaoTalk room message for any reservation. */
export function KakaoShareButton({
  d,
  dirty,
  onError,
}: {
  d: AdminReservationDetail;
  /** Unsaved edit form: the message must match the saved reservation. */
  dirty: boolean;
  onError: (message: string) => void;
}) {
  const [sharing, setSharing] = useState(false);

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
    <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 p-3.5 text-xs">
      <p className="font-bold text-stone-800">카카오톡 공유</p>
      <button
        type="button"
        disabled={sharing}
        onClick={() => void shareKakao()}
        data-testid="kakao-share-btn"
        className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
      >
        카톡 전송
      </button>
    </div>
  );
}
