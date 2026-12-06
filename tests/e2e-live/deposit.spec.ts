import type { Page } from '@playwright/test';
import { ADMIN, BOOKING, BR, branchId, detail, drawer, expect, loginContext, manageToken, managerOf, needDb, seedPublic, sql, test } from './live';

// 9+ bookings go through the real public flow; the local API uses the fake PayPal adapter (no real card).
test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

async function cancelWithDialog(page: Page, expectedDefault: string, pick?: string) {
  await page.getByTestId('mark-cancelled-btn').click();
  const dialog = page.getByTestId('deposit-status-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId(`deposit-action-${expectedDefault}`)).toBeChecked();
  if (pick) await page.getByTestId(`deposit-action-${pick}`).check();
  await page.getByTestId('deposit-status-reason').fill('라이브 QA 취소 처리 사유');
  await page.getByTestId('deposit-status-next').click();
  await page.getByTestId('deposit-status-confirm').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
}

const activePayment = (d: any) => d.payments[0];

test('D-3+ cancel defaults to VOID; hold released; customer manage page shows cancelled', async ({ page }) => {
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 5, pax: 10 });
  await page.goto(`/reservations/${r.id}`);
  await expect(page.getByTestId('deposit-status-badge')).toHaveText('가승인');
  // ESC closes the deposit dialog without changing anything
  await page.getByTestId('mark-cancelled-btn').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('deposit-status-dialog')).toBeHidden();
  await expect(drawer(page)).toBeVisible();

  await cancelWithDialog(page, 'VOID');
  const d = await detail(r.id);
  expect(d).toMatchObject({ status: 'CANCELLED', depositStatus: 'VOIDED' });
  expect(activePayment(d).status).toBe('VOIDED');
  await expect.poll(async () => (await detail(r.id)).emailLogs.map((l: any) => l.systemTemplateCode)).toContain('BOOKING_CANCELLED');

  // Cross-app: the guest sees the cancellation on /r/:token
  const token = await manageToken(r.code, r.email);
  await page.goto(`${BOOKING}/r/${token}`);
  await expect(page.locator('body')).toContainText(r.code);
  await expect(page.locator('body')).toContainText(/취소|cancel/i);
});

test('D-2 cancel defaults to CAPTURE_50; then 100% refund of the captured amount', async ({ page }) => {
  const r = await seedPublic({ branch: BR.jongno, daysAhead: 2, pax: 10 });
  await page.goto(`/reservations/${r.id}`);
  await cancelWithDialog(page, 'CAPTURE_50');
  await expect.poll(async () => (await detail(r.id)).depositStatus).toBe('CAPTURED');
  const d = await detail(r.id);
  expect(activePayment(d)).toMatchObject({ status: 'CAPTURED', penaltyRate: 50, capturedAmountUsd: d.payments[0].authorizedAmountUsd / 2 });
  await expect.poll(async () => (await detail(r.id)).emailLogs.map((l: any) => l.systemTemplateCode)).toContain('DEPOSIT_CAPTURED');

  await page.reload();
  await page.getByTestId('deposit-refund-btn').click();
  await page.getByTestId('refund-rate-100').check();
  await page.getByTestId('refund-reason-input').fill('라이브 QA 전액 환불 확인');
  await page.getByTestId('deposit-refund-next').click();
  await page.getByTestId('deposit-refund-confirm').click();
  await expect(page.getByTestId('deposit-refund-dialog')).toBeHidden();
  await expect.poll(async () => (await detail(r.id)).depositStatus).toBe('REFUNDED');
});

test('D-1 cancel defaults to CAPTURE_100; MANAGER exception VOID with reason', async ({ page, context }) => {
  const r = await seedPublic({ branch: BR.jongno, daysAhead: 1, pax: 12 });
  await context.clearCookies();
  await loginContext(context, await managerOf(BR.jongno));
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('mark-cancelled-btn').click();
  await expect(page.getByTestId('deposit-action-CAPTURE_100')).toBeChecked();
  await page.getByTestId('deposit-action-VOID').check();
  await expect(page.getByTestId('deposit-exception-warning')).toBeVisible();
  await page.getByTestId('deposit-status-reason').fill('항공편 결항 증빙 확인 — 예외 면제');
  await page.getByTestId('deposit-status-next').click();
  await page.getByTestId('deposit-status-confirm').click();
  await expect(page.getByTestId('deposit-status-dialog')).toBeHidden();
  await expect.poll(async () => (await detail(r.id)).depositStatus).toBe('VOIDED');
});

test('visit void keeps CONFIRMED; transfer of a held booking moves the authorization', async ({ page }) => {
  const a = await seedPublic({ branch: BR.cityHall, daysAhead: 6, pax: 9 });
  await page.goto(`/reservations/${a.id}`);
  await page.getByTestId('deposit-void-btn').click();
  await page.getByTestId('deposit-void-confirm').click();
  await expect(page.getByTestId('deposit-void-dialog')).toBeHidden();
  await expect.poll(async () => (await detail(a.id)).depositStatus).toBe('VOIDED');
  expect((await detail(a.id)).status).toBe('CONFIRMED');

  const b = await seedPublic({ branch: BR.cityHall, daysAhead: 7, pax: 10 });
  const authId = activePayment(await detail(b.id)).authorizationId;
  await page.goto(`/reservations/${b.id}`);
  await page.getByTestId('open-transfer-btn').click();
  await page.getByTestId('transfer-branch-select').selectOption(await branchId(BR.euljiro));
  const slot = page.getByTestId('transfer-slot-select');
  await expect(slot.locator('option', { hasText: '잔여' }).first()).toBeAttached();
  const free = await slot.locator('option:not([disabled])', { hasText: '잔여' }).evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  await slot.selectOption(free[Math.floor(Math.random() * free.length)]!);
  await page.getByTestId('transfer-reason-input').fill('고객 요청 지점 이동 (라이브 QA)');
  await page.getByTestId('confirm-transfer-btn').click();
  await expect(page).not.toHaveURL(new RegExp(b.id));
  const newId = page.url().match(/reservations\/([0-9a-f-]{36})/)![1]!;
  const moved = await detail(newId);
  expect(moved).toMatchObject({ status: 'CONFIRMED', depositStatus: 'AUTHORIZED', branchId: await branchId(BR.euljiro) });
  expect(activePayment(moved).authorizationId).toBe(authId);
  const old = await detail(b.id);
  expect(old).toMatchObject({ status: 'CANCELLED', depositStatus: 'TRANSFERRED' });
  await expect.poll(async () => (await detail(newId)).emailLogs.map((l: any) => l.systemTemplateCode)).toContain('BOOKING_TRANSFERRED');
});

test('no-show (visit time moved into the past via DB) captures 100%; 50% refund afterwards', async ({ page }) => {
  needDb();
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 1, pax: 10 });
  sql(`update reservations set reserved_date = reserved_date - 2, reserved_at = reserved_at - interval '2 days' where id = '${r.id}'`);
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('mark-noshow-btn').click();
  await expect(page.getByTestId('noshow-capture-amount')).toContainText('100%');
  await page.getByTestId('deposit-status-reason').fill('30분 경과 연락 두절 (라이브 QA)');
  await page.getByTestId('noshow-grace-checkbox').check();
  await page.getByTestId('deposit-status-next').click();
  await page.getByTestId('deposit-status-confirm').click();
  await expect(page.getByTestId('deposit-status-dialog')).toBeHidden();
  await expect.poll(async () => (await detail(r.id)).depositStatus).toBe('CAPTURED');
  expect((await detail(r.id)).status).toBe('NO_SHOW');

  await page.reload();
  await page.getByTestId('deposit-refund-btn').click();
  await page.getByTestId('refund-rate-50').check();
  await page.getByTestId('refund-reason-input').fill('고객 불가항력 사정 확인');
  await page.getByTestId('deposit-refund-next').click();
  await page.getByTestId('deposit-refund-confirm').click();
  await expect.poll(async () => (await detail(r.id)).depositStatus).toBe('PARTIALLY_REFUNDED');
});

test('no-show without deposit then ADMIN restore to CONFIRMED (reason required)', async ({ page }) => {
  needDb();
  const r = await seedPublic({ branch: BR.cityHall, daysAhead: 1, pax: 2 });
  sql(`update reservations set reserved_date = reserved_date - 2, reserved_at = reserved_at - interval '2 days' where id = '${r.id}'`);
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('mark-noshow-btn').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('노쇼');
  await page.getByTestId('status-reason-input').fill('고객 방문 확인 — 오처리 복구');
  await page.getByTestId('restore-confirmed-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('확정');
});
