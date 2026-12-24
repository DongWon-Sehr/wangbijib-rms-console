import { describe, expect, it } from 'vitest';
import { ApiError, formatApiError, isNetworkError } from '../../src/api/client';
import { createIdempotencyKeys } from '../../src/api/idempotency';
import {
  captureAmountUsd,
  depositUsdForPax,
  depositLabel,
  PAYMENT_STATUS_LABELS,
  providerName,
  dDayLabel,
  daysUntilVisit,
  depositRequestTooLate,
  isNoShowWindowOpen,
  policyDepositAction,
  requiresReauthorization,
} from '../../src/features/reservations/deposit';

// 2026-12-20 12:00 KST
const NOW = new Date('2026-12-20T03:00:00.000Z');

describe('deposit policy helpers', () => {
  it('counts KST calendar days and picks the 4-tier default', () => {
    expect(daysUntilVisit('2026-12-23', NOW)).toBe(3);
    expect(daysUntilVisit('2026-12-20', NOW)).toBe(0);
    // 23:30 KST on the 20th is still the 20th in KST although UTC is the same day
    expect(daysUntilVisit('2026-12-21', new Date('2026-12-20T14:30:00.000Z'))).toBe(1);
    // 00:30 KST on the 21st (UTC still the 20th)
    expect(daysUntilVisit('2026-12-21', new Date('2026-12-20T15:30:00.000Z'))).toBe(0);
    expect(policyDepositAction(5)).toBe('VOID');
    expect(policyDepositAction(3)).toBe('VOID');
    expect(policyDepositAction(2)).toBe('CAPTURE_50');
    expect(policyDepositAction(1)).toBe('CAPTURE_100');
    expect(policyDepositAction(0)).toBe('CAPTURE_100');
    expect(policyDepositAction(-1)).toBe('CAPTURE_100');
  });

  it('computes capture amounts from the single authorized amount', () => {
    expect(captureAmountUsd(200, 'VOID')).toBe(0);
    expect(captureAmountUsd(200, 'CAPTURE_50')).toBe(100);
    expect(captureAmountUsd(150, 'CAPTURE_50')).toBe(75);
    expect(captureAmountUsd(333.33, 'CAPTURE_50')).toBe(166.67);
    expect(captureAmountUsd(200, 'CAPTURE_100')).toBe(200);
  });

  it('requires re-authorization when (new date + 2d) 04:00 KST passes the hold expiry', () => {
    // margin for 2026-12-29 is 2026-12-31 04:00 KST = 2026-12-30T19:00Z
    expect(requiresReauthorization('2026-12-29', '2026-12-30T19:00:00.000Z')).toBe(false);
    expect(requiresReauthorization('2026-12-29', '2026-12-30T18:59:59.000Z')).toBe(true);
    expect(requiresReauthorization('2026-12-30', '2026-12-30T19:00:00.000Z')).toBe(true);
    expect(requiresReauthorization('2026-12-29', null)).toBe(false);
    expect(requiresReauthorization('', '2026-12-30T19:00:00.000Z')).toBe(false);
  });

  it('opens the NO_SHOW window from visit + 10 min through D+1 (KST)', () => {
    const at = (iso: string) => new Date(iso);
    // visit 2026-12-20 18:00 KST = 09:00Z
    expect(isNoShowWindowOpen('2026-12-20', '18:00', at('2026-12-20T09:09:59.000Z'))).toBe(false);
    expect(isNoShowWindowOpen('2026-12-20', '18:00', at('2026-12-20T09:10:00.000Z'))).toBe(true);
    // 2026-12-21 23:59 KST still open, 2026-12-22 00:00 KST closed
    expect(isNoShowWindowOpen('2026-12-20', '18:00', at('2026-12-21T14:59:00.000Z'))).toBe(true);
    expect(isNoShowWindowOpen('2026-12-20', '18:00', at('2026-12-21T15:00:00.000Z'))).toBe(false);
  });

  it('depositRequestTooLate: 9+ staff reservations need the visit 2 hours or more away (KST)', () => {
    // 18:00 KST = 09:00Z
    expect(depositRequestTooLate('2026-12-20', '18:00', new Date('2026-12-20T07:00:00.000Z'))).toBe(false);
    expect(depositRequestTooLate('2026-12-20', '18:00', new Date('2026-12-20T07:00:01.000Z'))).toBe(true);
    expect(depositRequestTooLate('', '18:00', new Date('2026-12-20T08:00:00.000Z'))).toBe(false);
  });

  it('labels expiry as D-n / D-day / D+n in KST', () => {
    expect(dDayLabel('2027-01-01T00:00:00.000Z', NOW)).toBe('D-12');
    expect(dDayLabel('2026-12-20T14:00:00.000Z', NOW)).toBe('D-day');
    expect(dDayLabel('2026-12-18T00:00:00.000Z', NOW)).toBe('D+2');
  });
});

describe('createIdempotencyKeys', () => {
  it('reuses the key for the same payload until success, rotates on payload change', async () => {
    let n = 0;
    const keys = createIdempotencyKeys(() => `k${++n}`);
    expect(keys.keyFor('void', { id: 'a' })).toBe('k1');
    expect(keys.keyFor('void', { id: 'a' })).toBe('k1');
    expect(keys.keyFor('refund', { id: 'a' })).toBe('k2');
    expect(keys.keyFor('void', { id: 'a', reason: 'x' })).toBe('k3');

    const seen: string[] = [];
    const timeout = new TypeError('Failed to fetch');
    await expect(keys.run('refund', { r: 50 }, async (k) => (seen.push(k), Promise.reject(timeout)))).rejects.toBe(timeout);
    await keys.run('refund', { r: 50 }, async (k) => seen.push(k));
    await keys.run('refund', { r: 50 }, async (k) => seen.push(k));
    // timeout retry reused the key; success rotated it
    expect(seen).toEqual(['k4', 'k4', 'k5']);
  });

  it('rotates after IDEMPOTENCY_MISMATCH but keeps it after IN_PROGRESS', async () => {
    let n = 0;
    const keys = createIdempotencyKeys(() => `k${++n}`);
    const seen: string[] = [];
    const fail = (code: string) => async (k: string) => {
      seen.push(k);
      throw new ApiError(409, code, code);
    };
    await expect(keys.run('void', {}, fail('IDEMPOTENCY_IN_PROGRESS'))).rejects.toThrow();
    await expect(keys.run('void', {}, fail('IDEMPOTENCY_MISMATCH'))).rejects.toThrow();
    await expect(keys.run('void', {}, fail('CONFLICT'))).rejects.toThrow();
    expect(seen).toEqual(['k1', 'k1', 'k2']);
  });
});

describe('deposit error messages', () => {
  it('maps REAUTHORIZATION_REQUIRED, idempotency and CONFLICT reasons', () => {
    expect(formatApiError(new ApiError(409, 'REAUTHORIZATION_REQUIRED', 'x'))).toContain('관리 링크');
    expect(formatApiError(new ApiError(409, 'IDEMPOTENCY_MISMATCH', 'x'))).toContain('처리 중이거나');
    expect(formatApiError(new ApiError(409, 'IDEMPOTENCY_IN_PROGRESS', 'x'))).toContain('처리 중이거나');
    expect(formatApiError(new ApiError(422, 'DEPOSIT_REQUEST_TOO_LATE', 'x'))).toContain('방문 2시간 전부터는 9인 이상 예약');
    expect(formatApiError(new ApiError(409, 'CONFLICT', 'x', { reason: 'ALREADY_PROCESSED' }))).toBe(
      '이미 처리된 예약금입니다. 최신 상태를 확인하세요.',
    );
    expect(formatApiError(new ApiError(409, 'CONFLICT', 'x', { reason: 'INVALID_DEPOSIT_STATE' }))).toContain('예약금 상태');
    expect(formatApiError(new ApiError(409, 'CONFLICT', 'x'))).toBe('현재 상태에서는 처리할 수 없는 요청입니다.');
  });

  it('treats only missing responses as network errors', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError(new ApiError(504, 'TIMEOUT', 'timeout'))).toBe(false);
    expect(isNetworkError(new Error('boom'))).toBe(false);
  });
});

describe('depositLabel (staff-visible deposit states)', () => {
  it('shows 가승인 / 부분 승인 / 승인 with amounts, every no-charge end as 가승인 취소', () => {
    expect(depositLabel('AUTHORIZED', 100)).toBe('가승인 $100.00');
    expect(depositLabel('CAPTURED', 100, 50)).toBe('부분 승인 ($100.00 중 $50.00)');
    expect(depositLabel('CAPTURED', 100, 100)).toBe('승인 $100.00');
    expect(depositLabel('CAPTURED')).toBe('승인');
    for (const s of ['VOIDED', 'EXPIRED', 'TRANSFERRED']) expect(depositLabel(s, 100)).toBe('가승인 취소');
    expect(depositLabel('CAPTURE_DECLINED', 100)).toBe('승인 거절');
  });

  it('labels the saved-card states and names the provider only when the API sends one', () => {
    expect(depositLabel('CARD_SAVED', 100)).toBe('카드 등록');
    expect(depositLabel('AUTH_FAILED', 100)).toBe('가승인 실패');
    expect(depositLabel('DEPOSIT_PENDING', 100)).toBe('결제 대기');
    expect(PAYMENT_STATUS_LABELS.CARD_SAVED).toBe('카드 등록');
    expect(providerName('paypal')).toBe('PayPal');
    expect(providerName('stripe')).toBe('Stripe');
    expect(providerName(null)).toBeNull();
    expect(providerName(undefined)).toBeNull();
  });
});

describe('depositUsdForPax', () => {
  it('matches the server tiers: 9–19 $100, then +$100 per 10 guests', () => {
    expect([8, 9, 19, 20, 21, 29, 30].map(depositUsdForPax)).toEqual([0, 100, 100, 200, 200, 200, 300]);
  });
});
