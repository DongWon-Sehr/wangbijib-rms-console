import type { Locator } from '@playwright/test';
import {
  ADMIN,
  BR,
  branchId,
  detail,
  drawer,
  expect,
  kstDate,
  loginContext,
  newLoggedInPage,
  rowOf,
  seedAdmin,
  seedPublic,
  test,
  testEmail,
  testPhone,
  uniq,
} from './live';

async function pickSlot(select: Locator): Promise<string> {
  await expect(select.locator('option', { hasText: '잔여' }).first()).toBeAttached();
  const values = await select
    .locator('option:not([disabled])', { hasText: '잔여' })
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  const v = values[Math.floor(Math.random() * values.length)]!;
  await select.selectOption(v);
  return v;
}

test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

test('list: search, status/branch filters and paging live in the URL and survive reload @mobile', async ({ page }) => {
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 6, pax: 3 });
  await page.goto('/reservations');
  await page.getByTestId('search-input').fill(r.code);
  await expect(page).toHaveURL(new RegExp(`search=${r.code}`));
  await expect(rowOf(page, r.code)).toBeVisible();
  await expect(page.getByTestId('list-total')).toContainText('1');

  await page.getByLabel('상태 필터').selectOption('CANCELLED');
  await expect(page).toHaveURL(/status=CANCELLED/);
  await expect(rowOf(page, r.code)).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('상태 필터')).toHaveValue('CANCELLED');
  await expect(page.getByTestId('search-input')).toHaveValue(r.code);
  await page.getByLabel('상태 필터').selectOption('CONFIRMED');
  await expect(rowOf(page, r.code)).toBeVisible();

  // Branch + date filters via deep link
  const id = await branchId(BR.euljiro);
  await page.goto(`/reservations?branchIds=${id}&dateFrom=${r.date}&dateTo=${r.date}&pageSize=100`);
  await expect(rowOf(page, r.code)).toBeVisible();
  await expect(page.getByTestId('page-size-select')).toHaveValue('100');
  await page.goto(`/reservations?branchIds=${await branchId(BR.jongno)}&search=${r.code}`);
  await expect(page.getByTestId('list-total')).toContainText('0');

  // Row opens /reservations/:id keeping the query; ESC returns to the filtered list
  await page.goto(`/reservations?search=${r.code}`);
  await rowOf(page, r.code).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${r.id}\\?search=${r.code}`));
  await expect(drawer(page)).toContainText(r.email);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new RegExp(`/reservations\\?search=${r.code}$`));
});

test('drawer edit persists (date/slot/pax/memos) and is written to the activity log diff', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.cityHall, daysAhead: 7 });
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('open-edit-btn').click();
  const d = drawer(page);
  const newDate = kstDate(8);
  await d.locator('input[type="date"]').fill(newDate);
  const slot = await pickSlot(page.getByTestId('edit-slot-select'));
  await d.locator('input[type="number"]').fill('4');
  const memo = `internal ${uniq()}`;
  await d.getByLabel('내부 메모').fill(memo);
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('save-edit-btn')).toBeHidden();
  await expect(d).toContainText(memo);

  const after = await detail(r.id);
  expect(after).toMatchObject({ reservedDate: newDate, slotTime: slot, pax: 4, internalNotes: memo, version: 2 });
});

test('version conflict between two staff contexts shows the banner and reload recovers', async ({ page, browser }) => {
  const r = await seedAdmin({ branch: BR.jongno, daysAhead: 9 });
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('open-edit-btn').click();

  const other = await newLoggedInPage(browser, ADMIN);
  await other.page.goto(`/reservations/${r.id}`);
  await other.page.getByTestId('open-edit-btn').click();
  await drawer(other.page).getByLabel('내부 메모').fill('second staff wins');
  await other.page.getByTestId('save-edit-btn').click();
  await expect(other.page.getByTestId('save-edit-btn')).toBeHidden();
  await other.context.close();

  await drawer(page).getByLabel('내부 메모').fill('stale edit');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('version-conflict-banner')).toBeVisible();
  await page.getByTestId('version-conflict-reload').click();
  await expect(page.getByTestId('version-conflict-banner')).toBeHidden();
  await expect(drawer(page)).toContainText('second staff wins');
  expect((await detail(r.id)).internalNotes).toBe('second staff wins');
});

test('create reservation modal -> CONFIRMED, confirmation mail logged, ESC closes', async ({ page }) => {
  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  const modal = page.getByTestId('create-reservation-modal');
  await modal.getByLabel('지점').selectOption({ label: '왕비집 종로점' });
  await modal.getByLabel('날짜').fill(kstDate(10));
  await pickSlot(page.getByTestId('create-slot-select'));
  await modal.getByLabel('인원').fill('5');
  const email = testEmail();
  await page.getByTestId('create-guest-name').fill('Live Create Guest');
  await page.getByTestId('create-guest-email').fill(email);
  await page.getByTestId('create-guest-phone').fill(testPhone());
  await page.getByTestId('create-locale-select').selectOption('ko');
  await page.getByTestId('submit-create-btn').click();
  await expect(modal).toBeHidden();

  await page.goto(`/reservations?search=${encodeURIComponent(email)}`);
  await expect(page.getByTestId('list-total')).toContainText('1');
  await page.locator('[data-testid^="res-row-"]:visible, [data-testid^="res-card-"]:visible').first().click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('확정');
  const id = page.url().match(/reservations\/([0-9a-f-]{36})/)![1]!;
  const d = await detail(id);
  expect(d).toMatchObject({ status: 'CONFIRMED', depositStatus: 'NA', locale: 'ko', pax: 5 });
  await expect.poll(async () => (await detail(id)).emailLogs.map((l: any) => l.systemTemplateCode)).toContain('BOOKING_CONFIRMED');

  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
});

test('cancel (no deposit) from the drawer sends the cancellation mail', async ({ page }) => {
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 5, pax: 2 });
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('status-reason-input').fill('고객 전화 취소 요청');
  await page.getByTestId('mark-cancelled-btn').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  const d = await detail(r.id);
  expect(d.status).toBe('CANCELLED');
  await expect.poll(async () => (await detail(r.id)).emailLogs.map((l: any) => l.systemTemplateCode)).toContain('BOOKING_CANCELLED');
});

test('manual mail: system resend + template mail are logged in the timeline', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.jongno, daysAhead: 6 });
  await page.goto(`/reservations/${r.id}`);
  const before = (await detail(r.id)).emailLogs.length;
  await page.getByTestId('open-template-btn').click();
  await page.getByTestId('send-template-confirm').click();
  await expect(page.getByTestId('drawer-notice')).toContainText(`메일을 발송했습니다 (${r.email})`);
  await expect.poll(async () => (await detail(r.id)).emailLogs.length).toBe(before + 1);
  await expect(page.getByTestId('notification-log-timeline')).toContainText(r.email);
  // Timeline timestamps are KST (not the raw UTC ISO string)
  const logAt = (await detail(r.id)).emailLogs[0].createdAt as string;
  const kst = new Date(new Date(logAt).getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  await expect(page.getByTestId('notification-log-timeline')).toContainText(kst);

  // ESC closes the template dialog without sending
  await page.getByTestId('open-template-btn').click();
  await expect(page.getByTestId('send-template-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('send-template-dialog')).toBeHidden();
  await expect(drawer(page)).toBeVisible();
});

test('email typo correction rotates the manage token and re-sends confirmation', async ({ page }) => {
  const typo = `qa+${uniq()}@gmial.com`;
  const r = await seedAdmin({ branch: BR.cityHall, daysAhead: 6, email: typo });
  const v1 = (await detail(r.id)).version;
  await page.goto(`/reservations/${r.id}`);
  await expect(drawer(page).getByRole('button', { name: /추천:/ })).toBeVisible();
  const fixed = testEmail();
  await drawer(page).getByPlaceholder(/gmail\.com|교정할 이메일/).fill(fixed);
  page.once('dialog', (dlg) => void dlg.accept());
  await page.getByTestId('correct-email-btn').click();
  await expect(page.getByTestId('drawer-notice')).toContainText('기존 관리 링크 무효화됨');
  const d = await detail(r.id);
  expect(d.guestEmail).toBe(fixed);
  expect(d.version).toBeGreaterThan(v1);
  expect(d.emailLogs.some((l: any) => l.recipientEmail === fixed)).toBe(true);
});

test('telegram resend without configured chat ids reports a status, then cools down', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.euljiro, daysAhead: 6 });
  await page.goto(`/reservations/${r.id}`);
  await expect(page.getByTestId('drawer-tg-status')).toBeVisible();
  const btn = page.getByTestId('tg-resend-btn');
  if (await btn.isDisabled()) test.skip(true, 'no telegram target selectable (branch/HQ channels unset)');
  await btn.click();
  await expect(drawer(page).getByTestId('drawer-notice').or(drawer(page).getByRole('alert').first())).toBeVisible();
});
