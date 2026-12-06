import {
  ADMIN,
  BOOKING,
  BR,
  admin,
  branchName,
  detail,
  drawer,
  expect,
  findId,
  idem,
  json,
  kstDate,
  loginContext,
  manageToken,
  rowOf,
  seedPublic,
  test,
  testEmail,
  withClientIp,
} from './live';

test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

test('SSE: a new public booking appears in the open list and activity feed without reload', async ({ page }) => {
  await page.goto('/reservations');
  await expect(page.getByTestId('sse-status-dot')).toBeVisible();
  // Give the EventSource a moment to connect before the event is emitted.
  await page.waitForTimeout(1500);
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 4, pax: 2 });
  await expect(rowOf(page, r.code)).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('activity-feed-btn').click();
  await expect(page.getByRole('button', { name: new RegExp(r.code) }).first()).toBeVisible();
  await page.keyboard.press('Escape');
});

test('SSE: another staff edit refreshes the open drawer live', async ({ page }) => {
  const r = await seedPublic({ branch: BR.cityHall, daysAhead: 4, pax: 3 });
  await page.goto(`/reservations/${r.id}`);
  await expect(drawer(page)).toContainText(r.code);
  await page.waitForTimeout(1500);
  const d = await detail(r.id);
  await json(await (await admin()).patch(`admin/reservations/${r.id}`, { data: { version: d.version, internalNotes: 'live SSE memo' } }));
  await expect(drawer(page)).toContainText('live SSE memo', { timeout: 15_000 });
});

test('cross-app: booking UI reservation shows up live in console; admin cancel is visible on /r/:token', async ({ page, browser }) => {
  await page.goto('/reservations');
  await page.waitForTimeout(1500);

  const guest = await browser.newContext({ locale: 'en-US', timezoneId: 'Asia/Seoul' });
  await withClientIp(guest);
  const g = await guest.newPage();
  const date = kstDate(3);
  await g.goto(`${BOOKING}/?store=${BR.jongno}&lang=en`);
  await g.getByTestId(`date-opt-${date}`).click();
  const slots = g.locator('[data-testid^="slot-"]:not([disabled])');
  await expect(slots.first()).toBeVisible();
  await slots.nth(Math.floor(Math.random() * (await slots.count()))).click();
  await g.getByRole('button', { name: 'Continue' }).click();
  const email = testEmail();
  await g.getByLabel(/Full Name/i).fill('Cross App Guest');
  await g.getByLabel(/Email Address/i).fill(email);
  await g.getByLabel(/Mobile Phone/i).fill(`10${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`);
  await g.getByRole('checkbox').first().check();
  await g.getByRole('button', { name: 'Confirm Reservation' }).click();
  await expect(g).toHaveURL(/\/confirmed\/WBJ-/);
  const code = (await g.getByTestId('confirmed-code').textContent())!.trim();

  await expect(rowOf(page, code)).toBeVisible({ timeout: 15_000 });
  await expect(rowOf(page, code)).toContainText(await branchName(BR.jongno));

  // Admin cancels -> guest sees the cancelled state on the manage page
  const id = await findId(code);
  await page.goto(`/reservations/${id}`);
  await page.getByTestId('mark-cancelled-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  const token = await manageToken(code, email);
  await g.goto(`${BOOKING}/r/${token}`);
  await expect(g.locator('body')).toContainText(/cancel/i);
  await guest.close();
});

test('cross-app: admin date/pax change is reflected on the guest manage page', async ({ browser }) => {
  const r = await seedPublic({ branch: BR.euljiro, daysAhead: 5, pax: 2 });
  const d = await detail(r.id);
  const newDate = kstDate(6);
  await json(await (await admin()).patch(`admin/reservations/${r.id}`, { data: { version: d.version, reservedDate: newDate, pax: 5, allowOverbooking: true, reason: 'live QA date move' }, headers: idem() }));
  const token = await manageToken(r.code, r.email);
  const guest = await browser.newContext({ locale: 'en-US' });
  await withClientIp(guest);
  const g = await guest.newPage();
  await g.goto(`${BOOKING}/r/${token}`);
  await expect(g.getByTestId('manage-pax')).toHaveText('5');
  await expect(g.getByTestId('manage-datetime')).toContainText(newDate);
  await guest.close();
});
