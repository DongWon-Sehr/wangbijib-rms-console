// Ported from the AS-IS admin (wangbijib-rms-admin javascript.html: generateKakaoMessageData).

export interface KakaoReservation {
  /** Guest-facing WBJ-… code, same label the Telegram notice uses. */
  reservationCode: string;
  status: string;
  /** Bumped by every guest/admin change (edit, status, cancel, pax, email correction); 1 = untouched since creation. */
  version: number;
  /** Set when the reservation was created by a branch transfer, which is a change, not a new booking. */
  transferredFrom?: unknown;
  /** Only read for the import marker; never put in the message. */
  privateNotes?: string | null;
  branchNameKo: string;
  reservedDate: string;
  slotTime: string;
  guestName: string;
  pax: number;
  notes?: string | null;
  internalNotes?: string | null;
  guestEmail: string;
}

/** First line the legacy import puts in private_notes; those were already shared in the old KakaoTalk room. */
export const LEGACY_IMPORT_MARKER = '[이관] 레거시 예약';

/** 🔴 cancelled, 🟢 confirmed and never changed (not imported), 🟡 everything else. Uses DB status, not displayStatus. */
function kakaoTitle(r: KakaoReservation, branch: string): string {
  if (r.status === 'CANCELLED') return `🔴 [취소] ${branch} 예약알림`;
  if (r.status === 'CONFIRMED' && r.version === 1 && !r.transferredFrom && r.privateNotes?.split('\n')[0] !== LEGACY_IMPORT_MARKER) return `🟢 [신규] ${branch} 예약알림`;
  return `🟡 [변경] ${branch} 예약알림`;
}

/** Staff KakaoTalk room message, same format as the AS-IS admin. privateNotes is never included. */
export function buildKakaoShareText(r: KakaoReservation): string {
  const branch = r.branchNameKo.replace('왕비집', '').trim();
  // AS-IS 'kakao' date format: MM/DD HH:mm
  const visit = `${r.reservedDate.slice(5, 7)}/${r.reservedDate.slice(8, 10)} ${r.slotTime.slice(0, 5)}`;
  let body = '';
  body += `- 방문일: ${visit}\n`;
  body += `- 이름: ${r.guestName}\n`;
  body += `- 인원: ${r.pax}\n`;
  if (r.notes) body += `- 고객메모:\n${r.notes}\n`;
  if (r.internalNotes) body += `- 관리자메모:\n${r.internalNotes}\n`;
  body += `- 이메일: ${r.guestEmail}\n`;
  body += `\n- 예약번호: ${r.reservationCode}\n`;
  return `${kakaoTitle(r, branch)}\n\n${body.trim()}`;
}
