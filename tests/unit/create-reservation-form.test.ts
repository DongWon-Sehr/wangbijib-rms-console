import { describe, expect, it } from 'vitest';
import { isCreateFormComplete, normalizeEmail, type CreateReservationFields } from '../../src/features/reservations/createReservationForm';
import { COUNTRY_DIAL_CODES, dialCodeOf, isValidE164, toE164 } from '../../src/utils/phone';

describe('phone normalisation (booking site rules)', () => {
  it('joins dial code and local number into E.164, dropping separators and leading zeros', () => {
    expect(toE164('+82', '010-1234-5678')).toBe('+821012345678');
    expect(toE164('+1', '(415) 555 0199')).toBe('+14155550199');
    expect(isValidE164(toE164('+82', '010-1234-5678'))).toBe(true);
    expect(isValidE164(toE164('+82', '12'))).toBe(false);
  });
  it('has the country list with priority countries first', () => {
    expect(COUNTRY_DIAL_CODES[0]!.iso).toBe('US');
    expect(dialCodeOf('KR')).toBe('+82');
    expect(dialCodeOf('JP')).toBe('+81');
    expect(COUNTRY_DIAL_CODES.length).toBe(245);
  });
});

describe('required-field gating', () => {
  const full: CreateReservationFields = {
    branchId: 'b1',
    reservedDate: '2026-12-24',
    slotTime: '18:00',
    pax: '4',
    guestName: 'Jane Doe',
    guestEmail: ' Jane@Gmail.com ',
    dialCode: '+82',
    localPhone: '010-1234-5678',
    allowOverbooking: false,
    reason: '',
  };
  it('is complete only when every required field is valid', () => {
    expect(isCreateFormComplete(full)).toBe(true);
    for (const [k, v] of [
      ['branchId', ''],
      ['reservedDate', ''],
      ['slotTime', ''],
      ['pax', ''],
      ['pax', '0'],
      ['pax', '101'],
      ['guestName', '김철수'],
      ['guestEmail', 'jane@'],
      ['localPhone', ''],
    ] as const) {
      expect(isCreateFormComplete({ ...full, [k]: v }), `${k}=${v}`).toBe(false);
    }
  });
  it('needs a reason when overbooking is allowed', () => {
    expect(isCreateFormComplete({ ...full, allowOverbooking: true })).toBe(false);
    expect(isCreateFormComplete({ ...full, allowOverbooking: true, reason: 'VIP' })).toBe(true);
  });
  it('trims and lowercases the email', () => {
    expect(normalizeEmail(' Jane@Gmail.COM ')).toBe('jane@gmail.com');
    expect(normalizeEmail('jane@gmail')).toBeNull();
  });
});
