import { describe, expect, it } from 'vitest';
import { buildKakaoShareText } from '../../src/features/reservations/kakaoShare';

const base = {
  reservationCode: 'WBJ-8K3P2M',
  status: 'CONFIRMED',
  version: 2,
  branchNameKo: '왕비집 명동중앙점',
  reservedDate: '2026-01-05',
  slotTime: '09:30',
  guestName: 'Jane Doe',
  pax: 12,
  guestEmail: 'jane@example.com',
};

describe('buildKakaoShareText (AS-IS format)', () => {
  it('formats a change notice with both memos', () => {
    expect(buildKakaoShareText({ ...base, notes: 'window seat', internalNotes: '케이크 보관' })).toBe(
      [
        '🟡 [변경] 명동중앙점 예약알림',
        '',
        '- 방문일: 01/05 09:30',
        '- 이름: Jane Doe',
        '- 인원: 12',
        '- 고객메모:',
        'window seat',
        '- 관리자메모:',
        '케이크 보관',
        '- 이메일: jane@example.com',
        '',
        `- 예약번호: ${base.reservationCode}`,
      ].join('\n'),
    );
  });

  it('uses the cancel title and omits empty memo lines', () => {
    const text = buildKakaoShareText({ ...base, status: 'CANCELLED', notes: null, internalNotes: '' });
    expect(text.startsWith('🔴 [취소] 명동중앙점 예약알림\n\n- 방문일: 01/05 09:30\n')).toBe(true);
    expect(text).not.toContain('메모');
    expect(text.endsWith(`- 이메일: jane@example.com\n\n- 예약번호: ${base.reservationCode}`)).toBe(true);
  });
});

describe('buildKakaoShareText title', () => {
  const title = (extra: Record<string, unknown>) => buildKakaoShareText({ ...base, ...extra }).split('\n')[0];
  it('CONFIRMED and never changed (version 1) is new', () => {
    expect(title({ version: 1 })).toBe('🟢 [신규] 명동중앙점 예약알림');
  });
  it('changed, transferred-in or no-show is a change', () => {
    expect(title({ version: 2 })).toBe('🟡 [변경] 명동중앙점 예약알림');
    expect(title({ version: 1, transferredFrom: { id: 'x' } })).toBe('🟡 [변경] 명동중앙점 예약알림');
    expect(title({ version: 2, status: 'NO_SHOW' })).toBe('🟡 [변경] 명동중앙점 예약알림');
  });
  it('an imported legacy reservation (private-note marker) is a change, not new', () => {
    expect(title({ version: 1, privateNotes: '[이관] 레거시 예약\n기존 메모' })).toBe('🟡 [변경] 명동중앙점 예약알림');
    expect(title({ version: 1, privateNotes: '메모\n[이관] 레거시 예약' })).toBe('🟢 [신규] 명동중앙점 예약알림');
    expect(title({ version: 1, status: 'CANCELLED', privateNotes: '[이관] 레거시 예약' })).toBe('🔴 [취소] 명동중앙점 예약알림');
  });
  it('CANCELLED is a cancel even at version 1', () => {
    expect(title({ version: 1, status: 'CANCELLED' })).toBe('🔴 [취소] 명동중앙점 예약알림');
  });
});
