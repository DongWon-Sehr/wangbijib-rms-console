import { describe, expect, it } from 'vitest';
import { buildKakaoShareText, squarespaceOrderLink } from '../../src/features/reservations/legacyTransition';

const base = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'CONFIRMED',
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
        `- 예약ID: ${base.id}`,
      ].join('\n'),
    );
  });

  it('uses the cancel title and omits empty memo lines', () => {
    const text = buildKakaoShareText({ ...base, status: 'CANCELLED', notes: null, internalNotes: '' });
    expect(text.startsWith('🔴 [취소] 명동중앙점 예약알림\n\n- 방문일: 01/05 09:30\n')).toBe(true);
    expect(text).not.toContain('메모');
    expect(text.endsWith(`- 이메일: jane@example.com\n\n- 예약ID: ${base.id}`)).toBe(true);
  });
});

describe('squarespaceOrderLink', () => {
  it('desktop opens the order admin in a new tab', () => {
    expect(squarespaceOrderLink('Mozilla/5.0 (Windows NT 10.0)', 0)).toEqual({
      href: 'https://piccolo-algae-tkjr.squarespace.com/config/commerce/orders',
      target: '_blank',
    });
  });
  it('iPhone and iPadOS (Macintosh + touch) use the app scheme with no target', () => {
    expect(squarespaceOrderLink('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 5)).toEqual({ href: 'squarespace-app://' });
    expect(squarespaceOrderLink('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toEqual({ href: 'squarespace-app://' });
  });
  it('Android uses the launcher intent', () => {
    expect(squarespaceOrderLink('Mozilla/5.0 (Linux; Android 14)', 5).href).toMatch(/^intent:#Intent;.*squarespaceapp;end$/);
  });
});
