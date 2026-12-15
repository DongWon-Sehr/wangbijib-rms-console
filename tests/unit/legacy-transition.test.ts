import { describe, expect, it } from 'vitest';
import { squarespaceOrderLink } from '../../src/features/reservations/legacyTransition';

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
