import { expect, test } from '@playwright/test';
import pkg from '../../package.json' with { type: 'json' };
import { mockConsoleApi } from './mock-api';

test('sidebar GNB: settings/account at the bottom, collapse persists across reloads (desktop)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mobile keeps the top bar; collapse is desktop-only');
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  const gnb = page.getByTestId('gnb');
  const box = await gnb.boundingBox();
  expect(box!.x).toBe(0);
  expect(box!.height).toBeGreaterThan(500); // full-height left column
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  expect(await y('notification-bell-btn')).toBeLessThan(await y('nav-reservations'));
  expect(await y('nav-settings')).toBeGreaterThan(await y('nav-logs'));
  expect(await y('nav-account')).toBeGreaterThan(await y('nav-settings'));
  await expect(page.getByTestId('admin-user-name')).toBeVisible();
  // App version: console package.json next to the logo, API version (GET /health) in the tooltip.
  await page.route('**/health', (route) => route.fulfill({ json: { data: { version: '9.9.9', status: 'ok' } } }));
  await page.reload();
  await expect(page.getByTestId('app-version')).toHaveText(`v${pkg.version}`);
  // Logo (app icon) and app title both lead back to the home screen.
  await expect(page.getByTestId('gnb-home-logo').locator('img')).toHaveAttribute('src', '/brand/wangbijib-logo.png');
  for (const id of ['gnb-home-logo', 'gnb-home-title']) {
    await page.goto('/calendar');
    await page.getByTestId(id).click();
    await expect(page).toHaveURL(/\/reservations/);
  }
  // Custom tooltip: two lines (UI / API), shown on hover, pinned by a click on the info icon until a click elsewhere.
  const tip = page.getByTestId('app-version-tip');
  await expect(tip).toBeHidden();
  await page.getByTestId('app-version').hover();
  await expect(tip).toBeVisible();
  expect(await tip.innerText()).toBe(`UI v${pkg.version}\nAPI v9.9.9`);
  await page.getByTestId('admin-user-name').hover();
  await expect(tip).toBeHidden();
  await page.getByTestId('app-version-info').click();
  await page.getByTestId('admin-user-name').hover();
  await expect(tip).toBeVisible();
  await page.getByTestId('admin-user-name').click();
  await expect(tip).toBeHidden();

  await page.getByTestId('gnb-collapse-btn').click();
  await expect(gnb).toHaveAttribute('data-collapsed', 'true');
  expect((await gnb.boundingBox())!.width).toBeLessThanOrEqual(64);
  await expect(page.getByTestId('admin-user-name')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('gnb')).toHaveAttribute('data-collapsed', 'true');
  // Collapsed nav still works by icon
  await page.getByTestId('nav-calendar').click();
  await expect(page).toHaveURL(/\/calendar/);
  await page.getByTestId('gnb-collapse-btn').click();
  await expect(gnb).toHaveAttribute('data-collapsed', 'false');
});

test('account page: shows sign-in info and saves a trimmed display name', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  let body: unknown;
  await page.route('**/api/v1/admin/auth/me', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    body = route.request().postDataJSON();
    return route.fulfill({
      json: {
        data: {
          id: '22222222-2222-4222-8222-222222222201',
          email: 'owner@wangbijib.com',
          name: '새 닉네임',
          role: 'ADMIN',
          approvalStatus: 'APPROVED',
          providers: ['google'],
          branchIds: [],
          isSuperAdmin: true,
        },
      },
    });
  });
  await page.goto('/reservations');
  await page.getByTestId('nav-account').click();
  await expect(page).toHaveURL(/\/account$/);
  const info = page.getByTestId('account-info');
  await expect(info).toContainText('owner@wangbijib.com');
  await expect(info).toContainText('Google');
  await expect(page.getByTestId('account-role')).toHaveText('슈퍼관리자');

  await expect(page.getByTestId('account-name-save')).toBeDisabled(); // unchanged
  await page.getByTestId('account-name-input').fill('  새 닉네임  ');
  await page.getByTestId('account-name-save').click();
  await expect(page.getByTestId('account-notice')).toHaveText('이름을 저장했습니다.');
  expect(body).toEqual({ name: '새 닉네임' });
});
