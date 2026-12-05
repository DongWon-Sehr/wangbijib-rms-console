import { describe, expect, it } from 'vitest';
import { ApiError, unwrap } from '../../src/api/client';
import { guestNameError, normalizeGuestName } from '../../src/features/reservations/guestName';

describe('guest name rule (API 1.2)', () => {
  it.each(['Jane Doe', 'John Smith Jr.', "Mary-Jane O'Brien", 'Al'])('accepts %s', (n) => {
    expect(guestNameError(n)).toBeNull();
  });
  it.each(['홍길동', 'J', '-Jane', 'Jöhn', 'Jane1', 'A'.repeat(51)])('rejects %s', (n) => {
    expect(guestNameError(n)).toContain('영문');
  });
  it('normalizes spaces before checking', () => {
    expect(normalizeGuestName('  Jane   Doe ')).toBe('Jane Doe');
    expect(guestNameError(`  ${'A'.repeat(50)}  `)).toBeNull();
  });
});

describe('unwrap', () => {
  it('exposes Retry-After as details.retryAfterSec on 429', () => {
    const response = new Response(null, { status: 429, headers: { 'Retry-After': '42' } });
    try {
      unwrap({ error: { error: { code: 'RATE_LIMITED', message: 'slow down' } }, response });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).details).toEqual({ retryAfterSec: 42 });
    }
  });
});
