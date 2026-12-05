import { beforeEach, describe, expect, it } from 'vitest';
import { consumeReturnTo, saveReturnTo } from '../../src/features/auth/returnTo';

describe('login return-to', () => {
  beforeEach(() => sessionStorage.clear());

  it('returns the saved deep link once, then falls back to /reservations', () => {
    saveReturnTo('/reservations/33333333-3333-4333-8333-333333333301');
    expect(consumeReturnTo()).toBe('/reservations/33333333-3333-4333-8333-333333333301');
    expect(consumeReturnTo()).toBe('/reservations');
  });

  it('keeps the query string', () => {
    saveReturnTo('/activity-logs?page=2');
    expect(consumeReturnTo()).toBe('/activity-logs?page=2');
  });

  it.each(['//evil.com', '/\\evil.com', 'https://evil.com', '/', '/login'])(
    'ignores unsafe or pointless target %s',
    (path) => {
      saveReturnTo(path);
      expect(consumeReturnTo()).toBe('/reservations');
    },
  );

  it('rejects a tampered storage value', () => {
    sessionStorage.setItem('wbj.returnTo', '//evil.com/x');
    expect(consumeReturnTo()).toBe('/reservations');
  });
});
