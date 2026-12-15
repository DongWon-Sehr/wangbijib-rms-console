import { expect, test, type Page, type Request } from '@playwright/test';
import { BRANCH_1, mockConsoleApi, RES_1 } from './mock-api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const authorizedPayment = {
  id: '44444444-4444-4444-8444-444444444402',
  provider: 'paypal',
  paymentKind: 'INCREMENTAL',
  currency: 'USD',
  orderId: 'ORDER-2',
  authorizationId: 'AUTH-2',
  captureId: null,
  refundId: null,
  authorizedAmountUsd: 200,
  capturedAmountUsd: null,
  refundedAmountUsd: null,
  paypalFeeUsd: null,
  netAmountUsd: null,
  penaltyRate: null,
  captureReason: null,
  status: 'AUTHORIZED',
  authorizedAt: '2026-12-05T00:00:00.000Z',
  expiresAt: '2027-01-03T11:20:00.000Z',
};
const voidedPayment = {
  ...authorizedPayment,
  id: '44444444-4444-4444-8444-444444444401',
  paymentKind: 'INITIAL',
  orderId: 'ORDER-1',
  authorizationId: 'AUTH-1',
  authorizedAmountUsd: 100,
  status: 'VOIDED',
  voidedAt: '2026-12-05T00:00:00.000Z',
};

const AUTHORIZED = {
  pax: 22,
  depositStatus: 'AUTHORIZED',
  totalAuthorizedAmountUsd: 200,
  depositExpiresAt: '2027-01-03T11:20:00.000Z',
  payments: [authorizedPayment, voidedPayment],
  emailLogs: [
    {
      id: '55555555-5555-4555-8555-555555555501',
      templateId: null,
      systemTemplateCode: 'BOOKING_CONFIRMED',
      recipientEmail: 'jane@example.com',
      subject: 'Reservation Confirmed',
      provider: 'brevo',
      status: 'DELIVERED',
      errorMessage: null,
      sentAt: '2026-12-05T00:00:00.000Z',
      bouncedAt: null,
    },
  ],
};

const CAPTURED = {
  pax: 22,
  status: 'NO_SHOW',
  depositStatus: 'CAPTURED',
  totalAuthorizedAmountUsd: 0,
  depositExpiresAt: null,
  payments: [
    {
      ...authorizedPayment,
      status: 'CAPTURED',
      captureId: 'CAP-9',
      capturedAmountUsd: 200,
      paypalFeeUsd: 7.48,
      netAmountUsd: 192.52,
      penaltyRate: 100,
      captureReason: 'NO_SHOW',
      capturedAt: '2026-12-24T10:00:00.000Z',
    },
  ],
};

// 2026-12-23 12:00 KST = D-1 of the 2026-12-24 18:00 fixture visit
const D_MINUS_1 = new Date('2026-12-23T03:00:00.000Z');
// 2026-12-24 18:30 KST: inside the NO_SHOW window
const VISIT_PLUS_30 = new Date('2026-12-24T09:30:00.000Z');

async function openDrawer(page: Page, now: Date) {
  await page.clock.setFixedTime(now);
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
}

function detail(extra: Record<string, unknown>) {
  return {
    id: RES_1,
    reservationCode: 'WBJ-8K3P2M',
    branchId: BRANCH_1,
    branchNameKo: '왕비집 명동중앙점',
    reservedDate: '2026-12-24',
    slotTime: '18:00',
    guestName: 'Jane Doe',
    guestEmail: 'jane@example.com',
    guestPhone: '+14155550199',
    guestCountryCode: 'US',
    status: 'CONFIRMED',
    isRead: true,
    emailBounceStatus: 'NONE',
    telegramStatus: 'SENT',
    telegramLastSentAt: null,
    version: 3,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    notes: null,
    internalNotes: null,
    privateNotes: null,
    transferredFrom: null,
    transferredTo: null,
    telegramLogs: [],
    ...AUTHORIZED,
    ...extra,
  };
}

const job = (status: string, attempts: number, lastError: string | null) => ({
  id: '66666666-6666-4666-8666-666666666601',
  paymentId: authorizedPayment.id,
  jobType: 'PAYPAL_CAPTURE',
  status,
  attempts,
  nextAttemptAt: '2026-12-23T03:04:00.000Z',
  lastError,
  createdAt: '2026-12-23T03:00:00.000Z',
  updatedAt: '2026-12-23T03:00:00.000Z',
});

test('cancel with deposit: D-1 defaults to CAPTURE_100, exception CAPTURE_50 needs reason, RETRYING shows next attempt', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
  let statusBody: Record<string, unknown> | undefined;
  await page.route('**/api/v1/admin/reservations/*/status', (route) => {
    statusBody = route.request().postDataJSON();
    return route.fulfill({
      json: {
        data: {
          ...detail({ status: 'CANCELLED', version: 2, depositJobs: [job('PENDING', 1, 'PAYPAL 503 Service Unavailable')] }),
          depositProcessing: 'RETRYING',
        },
      },
    });
  });

  await openDrawer(page, D_MINUS_1);
  const panel = page.getByTestId('deposit-panel');
  await expect(panel.getByTestId('deposit-status-badge')).toHaveText('가승인');
  await expect(panel).toContainText('$200.00');
  await expect(panel).toContainText('2027-01-03 20:20 (D-11)');
  await expect(page.getByTestId('deposit-retry-btn')).toBeHidden();
  // Short labels; the deposit consequence is spelled out in the dialog.
  await expect(page.getByTestId('mark-cancelled-btn')).toHaveText('예약 취소');
  await expect(page.getByTestId('mark-noshow-btn')).toHaveText('노쇼 확정');

  await page.getByTestId('mark-cancelled-btn').click();
  const dialog = page.getByTestId('deposit-status-dialog');
  await expect(dialog).toContainText('정책 기본값(D-1)');
  await expect(page.getByTestId('deposit-action-CAPTURE_100')).toBeChecked();
  await expect(page.getByTestId('deposit-exception-warning')).toBeHidden();
  await page.getByTestId('deposit-action-CAPTURE_50').check();
  await expect(page.getByTestId('deposit-exception-warning')).toBeVisible();
  await expect(page.getByTestId('deposit-status-next')).toBeDisabled();
  await page.getByTestId('deposit-status-reason').fill('고객 항공편 결항 증빙 확인');
  await page.screenshot({ path: test.info().outputPath('deposit-cancel-dialog.png') });
  await page.getByTestId('deposit-status-next').click();
  await expect(page.getByTestId('deposit-status-summary')).toContainText('보증금 $100.00을 승인');
  await page.getByTestId('deposit-status-confirm').click();

  await expect(dialog).toBeHidden();
  expect(statusBody).toEqual({
    version: 1,
    status: 'CANCELLED',
    depositAction: 'CAPTURE_50',
    reason: '고객 항공편 결항 증빙 확인',
  });
  await expect(page.getByTestId('drawer-notice')).toContainText('자동 재시도 중');
  await expect(page.getByTestId('deposit-retrying-badge')).toBeVisible();
  await expect(page.getByTestId('deposit-retrying-notice')).toContainText('보증금 승인 1회 시도 · 다음 시도 2026-12-23 12:04');
  await expect(page.getByTestId('deposit-job-error')).toContainText('PAYPAL 503');
  await expect(page.getByTestId('deposit-void-btn')).toBeHidden();
  // Auto retry still running: no manual [재시도] (spec: DEAD jobs only).
  await expect(page.getByTestId('deposit-retry-btn')).toBeHidden();
});

test('deposit retry: [재시도] only for a DEAD job, long error clamped', async ({ page }) => {
  const longError = `PAYPAL 422 UNPROCESSABLE_ENTITY ${'x'.repeat(8000)}`;
  await mockConsoleApi(page, {
    authed: true,
    reservationExtra: { ...AUTHORIZED, status: 'CANCELLED', depositJobs: [job('DEAD', 8, longError)] },
  });
  const retryReqs: Request[] = [];
  await page.route('**/api/v1/admin/reservations/*/deposit/retry', (route) => {
    retryReqs.push(route.request());
    return route.fulfill({ json: { data: { reservationId: RES_1, retriedCount: 1 } } });
  });
  await openDrawer(page, D_MINUS_1);
  await expect(page.getByTestId('deposit-dead-badge')).toHaveText('결제 처리 실패');
  await expect(page.getByTestId('deposit-retrying-badge')).toBeHidden();
  await expect(page.getByTestId('deposit-dead-notice')).toContainText('재시도 한도(8회)');
  const err = page.getByTestId('deposit-job-error');
  await expect(err).toHaveAttribute('title', longError);
  expect((await err.boundingBox())!.height).toBeLessThan(60);
  await page.screenshot({ path: test.info().outputPath('deposit-dead-retry.png') });
  await page.getByTestId('deposit-retry-btn').click();
  await expect(page.getByTestId('drawer-notice')).toContainText('1건을 다시 대기열');
  expect(retryReqs[0]!.headers()['idempotency-key']).toMatch(UUID);
});

test('cancel dialog maps VERSION_CONFLICT and CONFLICT inside the dialog', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
  const codes = [
    { status: 409, json: { error: { code: 'VERSION_CONFLICT', message: 'v' } } },
    { status: 409, json: { error: { code: 'CONFLICT', message: 'c', details: { reason: 'INVALID_DEPOSIT_STATE' } } } },
  ];
  await page.route('**/api/v1/admin/reservations/*/status', (route) => route.fulfill(codes.shift()!));

  await openDrawer(page, new Date('2026-12-15T03:00:00.000Z'));
  await page.getByTestId('mark-cancelled-btn').click();
  await expect(page.getByTestId('deposit-action-VOID')).toBeChecked();
  await page.getByTestId('deposit-status-reason').fill('고객 요청 취소 (D-9)');
  await page.getByTestId('deposit-status-next').click();
  await expect(page.getByTestId('deposit-status-summary')).toContainText('가승인 $200.00을 청구 없이 취소');
  await page.getByTestId('deposit-status-confirm').click();
  await expect(page.getByTestId('deposit-dialog-error')).toContainText('다른 직원이 먼저 예약을 수정했습니다');
  await page.getByTestId('deposit-status-confirm').click();
  await expect(page.getByTestId('deposit-dialog-error')).toContainText('현재 보증금 상태에서는 처리할 수 없습니다');
});

test('no-show with deposit: window gating, grace checkbox, CAPTURE_100, COMPLETED', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
  let statusBody: Record<string, unknown> | undefined;
  await page.route('**/api/v1/admin/reservations/*/status', (route) => {
    statusBody = route.request().postDataJSON();
    return route.fulfill({ json: { data: { ...detail(CAPTURED), depositProcessing: 'COMPLETED' } } });
  });

  // Before visit + 10 min the button is disabled
  await openDrawer(page, D_MINUS_1);
  await expect(page.getByTestId('mark-noshow-btn')).toBeDisabled();

  await openDrawer(page, VISIT_PLUS_30);
  await page.getByTestId('mark-noshow-btn').click();
  const dialog = page.getByTestId('deposit-status-dialog');
  await expect(page.getByTestId('noshow-capture-amount')).toContainText('$200.00 100% 전액');
  await page.getByTestId('deposit-status-reason').fill('30분 경과 연락 두절');
  await expect(page.getByTestId('deposit-status-next')).toBeDisabled();
  await page.getByTestId('noshow-grace-checkbox').check();
  await page.getByTestId('deposit-status-next').click();
  await page.getByTestId('deposit-status-confirm').click();
  await expect(dialog).toBeHidden();
  expect(statusBody).toMatchObject({ status: 'NO_SHOW', depositAction: 'CAPTURE_100', reason: '30분 경과 연락 두절' });
  await expect(page.getByTestId('drawer-notice')).toContainText('노쇼 확정·보증금 승인 처리가 완료');
  await expect(page.getByTestId('deposit-status-badge')).toHaveText('승인');
});

test('void: lost response reuses the Idempotency-Key, success rotates it', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
  const keys: string[] = [];
  let calls = 0;
  await page.route('**/api/v1/admin/reservations/*/deposit/void', (route) => {
    keys.push(route.request().headers()['idempotency-key']!);
    calls += 1;
    if (calls === 1) return route.abort('timedout');
    return route.fulfill({ json: { data: { reservationId: RES_1, paymentId: authorizedPayment.id, depositProcessing: 'COMPLETED' } } });
  });

  await openDrawer(page, new Date('2026-12-24T12:00:00.000Z'));
  await page.getByTestId('deposit-void-btn').click();
  const dialog = page.getByTestId('deposit-void-dialog');
  await expect(dialog).toContainText('가승인액 $200.00 전액을 해제');
  await expect(dialog).toContainText('수수료는 $0');
  await page.getByTestId('deposit-void-confirm').click();
  await expect(page.getByTestId('deposit-dialog-error')).toContainText('결제 처리 결과를 확인할 수 없습니다');
  await expect(dialog.getByRole('button', { name: '상태 재조회' })).toBeVisible();

  await page.getByTestId('deposit-void-confirm').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('drawer-notice')).toContainText('보증금 해제(Void) 처리가 완료');
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);

  await page.getByTestId('deposit-void-btn').click();
  await page.getByTestId('deposit-void-confirm').click();
  await expect(page.getByTestId('deposit-void-dialog')).toBeHidden();
  expect(keys[2]).not.toBe(keys[0]);
});

test('visit passed: D+2 auto-void notice; payment history collapsed with copyable ids (super admin)', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true, reservationExtra: AUTHORIZED });
  await openDrawer(page, new Date('2026-12-25T03:00:00.000Z'));
  await expect(page.getByTestId('deposit-auto-void-notice')).toHaveText('D+2 자동 해제 예정(노쇼는 D+1까지 마킹)');
  const active = page.getByTestId('payment-active');
  await expect(active).toContainText('추가 가승인(증원');
  await expect(active).toContainText('authorizationId: AUTH-2');
  await expect(page.getByTestId('payment-history')).toContainText('이전 가승인 이력 (1)');
});

test('payment provider ids are hidden from a non-super ADMIN; the rest of the card stays', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
  await openDrawer(page, new Date('2026-12-25T03:00:00.000Z'));
  const active = page.getByTestId('payment-active');
  await expect(active).toContainText('추가 가승인(증원');
  await expect(page.getByTestId('deposit-panel')).not.toContainText('orderId');
  await expect(page.getByTestId('deposit-panel')).not.toContainText('AUTH-2');
});

test('refund (MANAGER): amounts, 50% two-step confirm with Idempotency-Key, CONFLICT reason mapping', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1], reservationExtra: withProvider(CAPTURED, null) });
  const reqs: Request[] = [];
  const responses = [
    { status: 409, json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'ALREADY_PROCESSED' } } } },
    { status: 200, json: { data: { reservationId: RES_1, paymentId: authorizedPayment.id, refundAmountUsd: 100, depositProcessing: 'COMPLETED' } } },
  ];
  await page.route('**/api/v1/admin/reservations/*/deposit/refund', (route) => {
    reqs.push(route.request());
    return route.fulfill(responses.shift()!);
  });

  await openDrawer(page, new Date('2026-12-26T03:00:00.000Z'));
  const summary = page.getByTestId('deposit-summary');
  await expect(summary).toContainText('$200.00');
  // MANAGER gets provider null from the API: no provider line, neutral wording.
  await expect(page.getByTestId('deposit-provider')).toHaveCount(0);
  await expect(summary).toContainText('결제사 수수료');
  await expect(page.getByTestId('danger-deposit')).toContainText('결제사에 즉시 반영되며 되돌릴 수 없습니다.');
  await expect(page.getByTestId('reservation-drawer')).not.toContainText('PayPal');
  await expect(summary).toContainText('$7.48');
  await expect(summary).toContainText('$192.52');
  await expect(page.getByTestId('payment-active')).toContainText('사유: 노쇼 · 위약금 100%');

  // Irreversible money actions live in the Danger Zone, the deposit panel is read-only.
  await expect(page.getByTestId('danger-zone').getByTestId('deposit-refund-btn')).toBeVisible();
  await expect(page.getByTestId('deposit-panel').getByTestId('deposit-refund-btn')).toHaveCount(0);
  await page.getByTestId('deposit-refund-btn').click();
  await expect(page.getByTestId('deposit-refund-next')).toBeDisabled();
  await page.getByTestId('refund-rate-50').check();
  await page.getByTestId('refund-reason-input').fill('고객 불가항력 사정 확인');
  await page.screenshot({ path: test.info().outputPath('deposit-refund-dialog.png') });
  await page.getByTestId('deposit-refund-next').click();
  await expect(page.getByTestId('deposit-refund-summary')).toContainText('$100.00 (50%)');
  await expect(page.getByTestId('deposit-refund-dialog')).toContainText('승인 때 낸 결제사 수수료는');
  await page.getByTestId('deposit-refund-confirm').click();
  await expect(page.getByTestId('deposit-dialog-error')).toHaveText('이미 처리된 보증금입니다. 최신 상태를 확인하세요.');
  await page.getByTestId('deposit-refund-confirm').click();
  await expect(page.getByTestId('deposit-refund-dialog')).toBeHidden();
  await expect(page.getByTestId('drawer-notice')).toContainText('50% 환불 ($100.00) 처리가 완료');
  expect(reqs[0]!.postDataJSON()).toEqual({ refundRate: 50, reason: '고객 불가항력 사정 확인' });
  expect(reqs[0]!.headers()['idempotency-key']).toMatch(UUID);
  // Same payload after a non-mismatch error keeps the key
  expect(reqs[1]!.headers()['idempotency-key']).toBe(reqs[0]!.headers()['idempotency-key']);
});

const withProvider = <T extends { payments: Record<string, unknown>[] }>(extra: T, provider: string | null) => ({
  ...extra,
  payments: extra.payments.map((p) => ({ ...p, provider })),
});

test('ADMIN sees the provider line and its real name in fee and danger texts', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: withProvider(CAPTURED, 'stripe') });
  await openDrawer(page, new Date('2026-12-26T03:00:00.000Z'));
  await expect(page.getByTestId('deposit-provider')).toHaveText('결제사Stripe');
  await expect(page.getByTestId('deposit-summary')).toContainText('Stripe 수수료');
  await expect(page.getByTestId('danger-deposit')).toContainText('Stripe에 즉시 반영되며 되돌릴 수 없습니다.');
  await page.getByTestId('deposit-refund-btn').click();
  await page.getByTestId('refund-rate-100').check();
  await page.getByTestId('refund-reason-input').fill('고객 불가항력 사정 확인');
  await page.getByTestId('deposit-refund-next').click();
  await expect(page.getByTestId('deposit-refund-dialog')).toContainText('승인 때 낸 Stripe 수수료는');
});

const savedCardPayment = {
  ...authorizedPayment,
  provider: 'stripe',
  cardBrand: 'VISA',
  cardLast4: '4206',
  paymentKind: 'INITIAL',
  authorizationId: null,
  status: 'CARD_SAVED',
  authorizedAt: null,
  expiresAt: null,
};
const CARD_SAVED = {
  pax: 22,
  depositStatus: 'CARD_SAVED',
  depositAmountUsd: 220,
  totalAuthorizedAmountUsd: 0,
  depositExpiresAt: null,
  payments: [savedCardPayment],
};

test('CARD_SAVED (ADMIN): 카드 등록 badge, planned hold amount, provider line, no deposit actions', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: CARD_SAVED });
  await openDrawer(page, D_MINUS_1);
  await expect(page.getByTestId('deposit-status-badge')).toHaveText('카드 등록');
  await expect(page.getByTestId('deposit-status-help')).toHaveText('아직 카드에 잡힌 금액이 없습니다. 방문 3일 전에 자동으로 가승인됩니다.');
  await expect(page.getByTestId('deposit-hold-planned')).toHaveText('가승인 예정액$220.00');
  await expect(page.getByTestId('deposit-provider')).toHaveText('결제사Stripe');
  // The masked card (brand + last digits) is all the console ever has.
  await expect(page.getByTestId('deposit-card')).toHaveText('카드VISA •••• 4206');
  await expect(page.getByTestId('payment-active')).toContainText('카드 등록');
  // Nothing is held: no void/refund, and cancel/no-show are the plain (no capture) actions.
  for (const id of ['danger-deposit', 'deposit-void-btn', 'deposit-refund-btn', 'deposit-retry-btn']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByTestId('mark-cancelled-btn')).toHaveText('예약 취소');
  await expect(page.getByTestId('mark-noshow-btn')).toHaveText('노쇼 확정');
});

test('AUTH_FAILED (MANAGER): 가승인 실패 badge and notice, provider hidden, no deposit actions', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    role: 'MANAGER',
    branchIds: [BRANCH_1],
    reservationExtra: { ...CARD_SAVED, depositStatus: 'AUTH_FAILED', payments: [{ ...savedCardPayment, provider: null, status: 'FAILED' }] },
  });
  await openDrawer(page, D_MINUS_1);
  await expect(page.getByTestId('deposit-status-badge')).toHaveText('가승인 실패');
  await expect(page.getByTestId('deposit-status-help')).toHaveText('저장된 카드로 가승인하지 못했습니다. 고객에게 다시 결제해 달라는 메일을 보냈습니다. 방문 3일 전 23:59까지 재결제가 없으면 예약이 자동 취소됩니다.');
  await expect(page.getByTestId('deposit-provider')).toHaveCount(0);
  await expect(page.getByTestId('payment-active')).toContainText('실패');
  for (const id of ['danger-deposit', 'deposit-void-btn', 'deposit-refund-btn']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
});

test('refunded deposit shows the fee PayPal returned, the fee borne and the settlement after refund', async ({ page }) => {
  const refunded = {
    ...CAPTURED,
    depositStatus: 'PARTIALLY_REFUNDED',
    payments: [{ ...CAPTURED.payments[0], status: 'PARTIALLY_REFUNDED', refundedAmountUsd: 100, refundedFeeUsd: 3.44 }],
  };
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1], reservationExtra: refunded });
  await openDrawer(page, new Date('2026-12-26T03:00:00.000Z'));
  await expect(page.getByTestId('deposit-refund-fee-returned')).toContainText('$3.44');
  await expect(page.getByTestId('deposit-fee-borne')).toContainText('$4.04'); // 7.48 - 3.44
  await expect(page.getByTestId('deposit-settled-after-refund')).toContainText('$95.96'); // 192.52 - 100 + 3.44
  await expect(page.getByTestId('payment-active')).toContainText('반환 수수료 $3.44');
  await expect(page.getByTestId('danger-deposit')).toHaveCount(0);
});

test('date change past the hold validity is blocked client-side; server 409 REAUTHORIZATION_REQUIRED is mapped', async ({ page }) => {
  // hold must cover 2026-12-26 + 2d 04:00 KST = 2026-12-28 04:00 KST = 2026-12-27T19:00Z
  const extra = { ...AUTHORIZED, depositExpiresAt: '2026-12-27T19:00:00.000Z' };
  await mockConsoleApi(page, { authed: true, reservationExtra: extra });
  await page.route('**/api/v1/admin/reservations/*', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 409, json: { error: { code: 'REAUTHORIZATION_REQUIRED', message: 'x' } } })
      : route.fallback(),
  );

  await openDrawer(page, new Date('2026-12-15T03:00:00.000Z'));
  const drawer = page.getByTestId('reservation-drawer');
  await page.getByTestId('open-edit-btn').click();
  await drawer.locator('input[type="date"]').fill('2026-12-27');
  await expect(page.getByTestId('reauth-warning')).toBeVisible();
  await expect(page.getByTestId('save-edit-btn')).toBeDisabled();
  await drawer.locator('input[type="date"]').fill('2026-12-26');
  await expect(page.getByTestId('reauth-warning')).toBeHidden();
  await page.getByTestId('save-edit-btn').click();
  await expect(drawer.getByRole('alert').first()).toContainText('고객이 관리 링크에서 직접 날짜를 변경');

  // Transfer form uses the same guard
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-transfer-btn').click();
  await expect(drawer).toContainText('가승인은 새 예약으로 이전됩니다');
  await drawer.locator('form input[type="date"]').fill('2026-12-30');
  await expect(page.getByTestId('reauth-warning')).toBeVisible();
  await expect(page.getByTestId('confirm-transfer-btn')).toBeDisabled();
});

test('VIEWER sees the deposit panel and send-log timeline read-only', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    role: 'VIEWER',
    branchIds: [BRANCH_1],
    reservationExtra: { ...AUTHORIZED, depositJobs: [job('DEAD', 8, 'PAYPAL 500')] },
  });
  await openDrawer(page, new Date('2026-12-25T03:00:00.000Z'));
  await expect(page.getByTestId('deposit-dead-badge')).toBeVisible();
  await expect(page.getByTestId('deposit-panel')).toBeVisible();
  await expect(page.getByTestId('payment-active')).toContainText('추가 가승인(증원');
  // Payment provider ids are super-admin only.
  await expect(page.getByTestId('deposit-panel')).not.toContainText('orderId');
  // A VIEWER sees the last-sent summary and the mail list, but rows open no detail.
  await expect(page.getByTestId('last-sent-summary')).toBeVisible();
  await expect(page.getByTestId('notification-log-item')).toHaveCount(1);
  await expect(page.getByTestId('notification-log-timeline').getByRole('button')).toHaveCount(0);
  for (const id of ['deposit-void-btn', 'deposit-refund-btn', 'deposit-retry-btn', 'mark-cancelled-btn', 'mark-noshow-btn', 'open-edit-btn']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await page.screenshot({ path: test.info().outputPath('deposit-viewer.png'), fullPage: true });
});

test('send-log timeline clamps an ~8KB provider error; the detail dialog shows it in full', async ({ page }) => {
  const longError = `Brevo 400 invalid_parameter ${'y'.repeat(8000)}`;
  await mockConsoleApi(page, {
    authed: true,
    isSuperAdmin: true,
    reservationExtra: {
      ...AUTHORIZED,
      emailLogs: [{ ...AUTHORIZED.emailLogs[0], status: 'FAILED', errorMessage: longError, providerMessageId: null }],
    },
  });
  await openDrawer(page, D_MINUS_1);
  const err = page.getByTestId('timeline-error');
  await expect(err).toHaveAttribute('title', longError);
  expect((await err.boundingBox())!.height).toBeLessThan(60);
  await page.getByTestId('notification-log-item').first().click();
  await expect(page.getByTestId('notification-log-detail')).toContainText(longError.slice(-40));
});

test('MANAGER without the branch is read-only; non-deposit reservation shows the N/A line', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: ['11111111-1111-4111-8111-111111111199'], reservationExtra: CAPTURED });
  await openDrawer(page, new Date('2026-12-26T03:00:00.000Z'));
  await expect(page.getByTestId('deposit-panel')).toBeVisible();
  await expect(page.getByTestId('deposit-refund-btn')).toHaveCount(0);

  await mockConsoleApi(page, { authed: true });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('deposit-na')).toHaveText('보증금 대상 아님 (1~8인)');
});
