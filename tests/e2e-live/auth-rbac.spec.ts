import { ADMIN, BR, VIEWER_ALL, drawer, expect, loginContext, managerOf, rowOf, seedAdmin, test } from './live';

test('unauthenticated: login screen, deep link saves return-to @mobile', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.jongno, daysAhead: 4 });
  await page.goto(`/reservations/${r.id}`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('login-google-btn')).toBeVisible();
  await expect(page.getByTestId('login-kakao-btn')).toBeVisible();
  // The OAuth callback consumes this after the provider round trip (real OAuth = manual check).
  expect(await page.evaluate(() => sessionStorage.getItem('wbj.returnTo'))).toBe(`/reservations/${r.id}`);
});

test('ADMIN: all nav + admin-only settings tabs; deep link opens the drawer @mobile', async ({ page, context }) => {
  const r = await seedAdmin({ branch: BR.euljiro, daysAhead: 4 });
  await loginContext(context, ADMIN);
  await page.goto(`/reservations/${r.id}`);
  await expect(drawer(page)).toContainText(r.code);
  await expect(page.getByTestId('open-edit-btn')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toBeHidden();
  await expect(page).toHaveURL(/\/reservations$/);
  await expect(page.getByTestId('open-create-btn')).toBeVisible();
  await expect(page.getByTestId('nav-logs')).toHaveCount(1);
  await page.goto('/settings');
  await expect(page.getByTestId('settings-tab-users')).toBeVisible();
  await expect(page.getByTestId('settings-tab-telegram')).toBeVisible();
});

test('MANAGER scoped to one branch: sees only that branch, edits it; other branch is 403/hidden', async ({ page, context }) => {
  const mine = await seedAdmin({ branch: BR.jongno, daysAhead: 5 });
  const other = await seedAdmin({ branch: BR.cityHall, daysAhead: 5 });
  await loginContext(context, await managerOf(BR.jongno));
  await page.goto(`/reservations?search=${mine.code}`);
  await expect(rowOf(page, mine.code)).toBeVisible();
  await page.goto(`/reservations?search=${other.code}`);
  await expect(page.getByTestId('list-total')).toContainText('0');
  await expect(page.getByTestId('nav-logs')).toHaveCount(0);
  await page.goto('/activity-logs');
  await expect(page).toHaveURL(/\/reservations$/);
  await page.goto(`/reservations/${mine.id}`);
  await expect(page.getByTestId('open-edit-btn')).toBeVisible();
  await page.goto(`/reservations/${other.id}`);
  await expect(drawer(page)).toBeHidden();
  await page.goto('/settings');
  await expect(page.getByTestId('settings-tab-users')).toHaveCount(0);
  await expect(page.getByTestId('settings-tab-telegram')).toHaveCount(0);
});

test('VIEWER: read-only drawer, no create, no admin tabs @mobile', async ({ page, context }) => {
  const r = await seedAdmin({ branch: BR.cityHall, daysAhead: 4 });
  await loginContext(context, VIEWER_ALL);
  await page.goto(`/reservations/${r.id}`);
  await expect(drawer(page)).toContainText(r.code);
  for (const id of ['open-edit-btn', 'open-transfer-btn', 'mark-cancelled-btn', 'open-template-btn', 'tg-resend-btn']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('open-create-btn')).toHaveCount(0);
  await page.goto('/settings');
  await expect(page.getByTestId('settings-tab-users')).toHaveCount(0);
  await expect(page.getByTestId('slots-readonly-note')).toBeVisible();
});

test('logout ends the session; protected pages redirect to login again', async ({ page, context }) => {
  await loginContext(context, ADMIN);
  await page.goto('/reservations');
  await page.getByTestId('logout-btn').click();
  await page.getByTestId('logout-confirm-btn').click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/calendar');
  await expect(page).toHaveURL(/\/login$/);
});
