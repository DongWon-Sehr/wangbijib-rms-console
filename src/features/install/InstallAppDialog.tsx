import { Ellipsis, EllipsisVertical, Share, SquarePlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ModalFrame } from '../../components/ui/ModalFrame';
import type { InstallPlatform } from './installApp';

const APP_NAME = '왕비집 예약관리 콘솔';
const icon = 'mx-0.5 inline h-4 w-4 align-[-3px] text-stone-700';

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-stone-700">
      {items.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ol>
  );
}

const iosSteps = [
  <>
    주소창 옆 <b>공유</b> 버튼
    <Share className={icon} aria-label="공유 아이콘" />을 누릅니다. 안 보이면 <b>더 보기</b>
    <Ellipsis className={icon} aria-label="더 보기 아이콘" /> → <b>공유</b>.
  </>,
  <>
    목록을 아래로 내려 <b>홈 화면에 추가</b>
    <SquarePlus className={icon} aria-label="홈 화면에 추가 아이콘" />를 누릅니다. 없으면 맨 아래 <b>작업 편집</b>에서 추가합니다.
  </>,
  <>
    <b>웹 앱으로 열기</b>가 켜져 있고 이름이 <b>{APP_NAME}</b>인지 확인한 뒤 <b>추가</b>를 누릅니다.
  </>,
  <>홈 화면의 아이콘으로 열고 로그인합니다.</>,
];

const pushNote = (
  <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-600" data-testid="install-push-note">
    iPhone·iPad는 홈 화면에 추가한 앱에서만 푸시 알림을 받을 수 있습니다. 앱에서 <b>My → 푸시 알림 켜기</b>를 누르세요.
  </p>
);

/** Install steps for browsers without an install prompt (iOS has no install API; Android when Chrome did not offer one). */
export function InstallAppDialog({ platform, onClose }: { platform: InstallPlatform; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/`;
  return (
    <ModalFrame title="앱 설치" onClose={onClose} testId={`install-dialog-${platform}`}>
      {platform === 'ios-safari' && (
        <>
          <p className="text-stone-600">Safari에서 홈 화면에 추가하면 앱처럼 열립니다.</p>
          <Steps items={iosSteps} />
          {pushNote}
        </>
      )}
      {platform === 'ios-other' && (
        <>
          <p className="text-stone-600">
            이 브라우저의 공유 메뉴에 <b>홈 화면에 추가</b>가 있으면 아래 순서대로 추가하세요(iOS 16.4 이상, Chrome·Edge 등). 없으면(카카오톡 등 앱
            안 브라우저) 주소를 복사해 <b>Safari</b>에서 열고 추가하세요.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-stone-200 px-2 py-1.5 text-stone-700">{url}</code>
            <button
              type="button"
              data-testid="install-copy-url-btn"
              onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopied(true))}
              className="shrink-0 rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030]"
            >
              {copied ? '복사됨' : '주소 복사'}
            </button>
          </div>
          <Steps items={iosSteps} />
          {pushNote}
        </>
      )}
      {platform === 'android' && (
        <>
          <Steps
            items={[
              <>
                Chrome 오른쪽 위 <b>메뉴</b>
                <EllipsisVertical className={icon} aria-label="메뉴 아이콘" /> → <b>홈 화면에 추가</b>(또는 <b>앱 설치</b>)를 누릅니다.
              </>,
              <>
                <b>페이지를 앱으로 설치</b>를 고르고 <b>설치</b>를 누릅니다. 바로가기 만들기는 브라우저 탭으로 열리니 고르지 마세요.
              </>,
              <>
                삼성 인터넷은 아래 <b>≡</b> 메뉴 → <b>페이지 추가</b> → <b>홈 화면</b>.
              </>,
            ]}
          />
          <p className="text-stone-600">이미 설치했다면 홈 화면이나 앱 목록의 <b>{APP_NAME}</b> 아이콘으로 여세요.</p>
        </>
      )}
      {platform === 'desktop' && (
        <>
          <Steps
            items={[
              <>
                Chrome·Edge: 주소창 오른쪽 설치 아이콘, 또는 <b>⋮</b> 메뉴 → <b>전송, 저장, 공유</b> → <b>페이지를 앱으로 설치</b>.
              </>,
              <>
                Mac Safari: <b>파일</b> 메뉴 → <b>Dock에 추가</b>.
              </>,
            ]}
          />
          <p className="text-stone-600">이미 설치했다면 바탕화면·Dock의 <b>{APP_NAME}</b> 아이콘으로 여세요.</p>
        </>
      )}
    </ModalFrame>
  );
}
