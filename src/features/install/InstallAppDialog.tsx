import { Ellipsis, EllipsisVertical, Share, SquarePlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ModalFrame } from '../../components/ui/ModalFrame';
import type { InstallPlatform } from './installApp';
import { copyText } from '../../utils/clipboard';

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

/** Safari's page-menu button as the owner's iPhone shows it (iOS 26 bottom address bar): a puzzle tile over two lines. */
function SafariPageMenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className={`${icon} h-[18px] w-[18px]`} role="img" aria-label="페이지 메뉴 아이콘" fill="currentColor">
      {/* Square tile with a notch on the left and a knob on the right. */}
      <path d="M4.5 2h5a1.5 1.5 0 0 1 1.5 1.5v1.2a1.3 1.3 0 1 1 0 2.6v1.2A1.5 1.5 0 0 1 9.5 10h-5A1.5 1.5 0 0 1 3 8.5V7.3a1.3 1.3 0 1 0 0-2.6V3.5A1.5 1.5 0 0 1 4.5 2Z" />
      <rect x="3" y="13" width="15.5" height="2.2" rx="1.1" />
      <rect x="3" y="18.3" width="10.5" height="2.2" rx="1.1" />
    </svg>
  );
}

const iosSteps = [
  <>
    {/* iOS 26 Safari: Share sits in the page menu (left end of the bottom address bar), not next to the address
        bar (owner's iPhone screenshots, 2026-12-24). */}
    주소창 <b>왼쪽 끝 버튼</b>
    <SafariPageMenuIcon />을 누르고 메뉴에서 <b>공유</b>
    <Share className={icon} aria-label="공유 아이콘" />를 누릅니다. 주소창 옆에 공유 버튼이나 <b>더 보기</b>
    <Ellipsis className={icon} aria-label="더 보기 아이콘" />가 보이면 거기서 <b>공유</b>를 눌러도 됩니다.
  </>,
  <>
    {/* Icon first, as Safari's share sheet lists it. */}
    목록을 아래로 내려 <SquarePlus className={icon} aria-label="홈 화면에 추가 아이콘" />
    <b>홈 화면에 추가</b>를 누릅니다. 없으면 맨 아래 <b>작업 편집</b>에서 추가합니다.
  </>,
  <>
    <b>웹 앱으로 열기</b>가 켜져 있는지, 이름을 확인한 뒤 <b>추가</b>를 누릅니다.
  </>,
  <>홈 화면의 아이콘으로 열고 로그인합니다.</>,
];

const pushNote = (
  <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-600" data-testid="install-push-note">
    푸시 알림을 받으려면 설치한 앱으로 들어가 <b>My → 푸시 알림</b>을 켜세요.
  </p>
);

/** Install steps for browsers without an install prompt (iOS has no install API; Android when Chrome did not offer one). */
export function InstallAppDialog({ platform, onClose }: { platform: InstallPlatform; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/`;
  const copyRow = (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg border border-stone-200 px-2 py-1.5 text-stone-700">{url}</code>
      <button
        type="button"
        data-testid="install-copy-url-btn"
        onClick={() => void copyText(url).then(setCopied)}
        className="shrink-0 rounded-lg bg-[#8B2635] px-3 py-1.5 font-semibold text-white hover:bg-[#7a2030]"
      >
        {copied ? '복사됨' : '주소 복사'}
      </button>
    </div>
  );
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
            이 브라우저의 공유 메뉴에 <b>홈 화면에 추가</b>가 있으면 아래 순서대로 추가하세요(iOS 16.4 이상). 없으면 주소를 복사해 Safari에 붙여 넣어 연 뒤 다시{' '}
            <b>앱 설치</b>를 누르세요.
          </p>
          {copyRow}
          <Steps items={iosSteps} />
          {pushNote}
        </>
      )}
      {platform === 'in-app' && (
        <>
          <p className="text-stone-600">
            카카오톡 등 앱 안에서는 앱 설치가 되지 않습니다. Safari·삼성 인터넷·Chrome 등 브라우저로 다시 들어가 <b>앱 설치</b> 메뉴를 누르세요.
          </p>
          {copyRow}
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
          <p className="text-stone-600">이미 설치했다면 홈 화면이나 앱 목록의 왕비집 아이콘으로 여세요.</p>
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
          <p className="text-stone-600">이미 설치했다면 바탕화면·Dock의 왕비집 아이콘으로 여세요.</p>
        </>
      )}
    </ModalFrame>
  );
}
