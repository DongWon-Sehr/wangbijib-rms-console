import { expect, test } from '@playwright/test';
import { clickMy, clickNav } from './layout';
import pkg from '../../package.json' with { type: 'json' };
import { BRANCH_1, mockConsoleApi } from './mock-api';

test('top bar + left GNB: alerts and My up top, 시스템 설정 right after 로그, sand active item, hover-expand on a collapsed rail, pinned state persists (desktop)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop rail only');
  await mockConsoleApi(page, { authed: true });
  await page.route('**/health', (route) => route.fulfill({ json: { data: { version: '9.9.9', status: 'ok' } } }));
  await page.goto('/reservations');
  const top = (await page.getByTestId('topbar').boundingBox())!;
  expect(top.y).toBe(0);
  for (const id of ['notification-bell-btn', 'activity-feed-btn', 'my-menu-btn', 'gnb-home-logo']) {
    expect((await page.getByTestId(id).boundingBox())!.y, id).toBeLessThan(top.height);
  }
  // macOS 26 window: the sidebar floats 10px in from the window edges, the toolbar runs beside it.
  const gnb = page.getByTestId('gnb');
  const box = (await gnb.boundingBox())!;
  expect(box.x).toBe(10);
  expect(box.y).toBe(10);
  expect(top.x).toBeGreaterThanOrEqual(box.x + box.width);
  // Left GNB = menu only; 시스템 설정 is the item right after 로그, nothing account-related.
  await expect(page.getByTestId('nav-settings')).toHaveText(/시스템 설정/);
  expect(await page.getByTestId('nav-logs').evaluate((el) => el.nextElementSibling?.getAttribute('data-testid'))).toBe('nav-settings');
  for (const id of ['nav-account', 'logout-btn', 'admin-user-name', 'notification-bell-btn']) await expect(gnb.getByTestId(id)).toHaveCount(0);
  // Active nav item = sand selection (booking-site tokens), not the theme colour — both levels.
  const colours = (id: string) =>
    page.getByTestId(id).evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color].join(' '));
  const SAND = 'rgb(236, 223, 204) rgb(110, 75, 42)';
  await expect.poll(() => colours('nav-reservations')).toBe(SAND);
  // A parent row only opens its submenu; the URL stays until a child is chosen.
  await page.getByTestId('nav-settings').click();
  await expect(page).toHaveURL(/\/reservations/);
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('settings-tab-slots').click();
  await expect(page).toHaveURL(/\/settings\/slots$/);
  await expect.poll(() => colours('settings-tab-slots')).toBe(SAND);
  // Child visible and selected: the parent is bold but not sand-filled.
  await expect.poll(() => colours('nav-settings')).not.toContain('rgb(236, 223, 204)');
  await expect(page.getByTestId('nav-settings')).toHaveCSS('font-weight', '700');
  await expect.poll(() => colours('nav-reservations')).not.toContain('rgb(236, 223, 204)');
  await page.goto('/reservations');

  // App version next to the logo; logo and title lead home.
  await expect(page.getByTestId('app-version')).toHaveText(`v${pkg.version}`);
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
  await page.mouse.move(700, 600);
  await expect(tip).toBeHidden();
  await page.getByTestId('app-version-info').click();
  await page.mouse.move(700, 600);
  await expect(tip).toBeVisible();
  await page.mouse.click(700, 600);
  await expect(tip).toBeHidden();

  // Collapse to an icon rail; hovering opens it over the content (no layout shift), leaving closes it.
  const mainX = async () => (await page.locator('main').boundingBox())!.x;
  const x0 = await mainX();
  // The toggle stays put (left-aligned) in every state, so repeated clicks need no mouse move.
  const toggle = page.getByTestId('gnb-collapse-btn');
  const toggleXY = async () => {
    const b = (await toggle.boundingBox())!;
    return [Math.round(b.x), Math.round(b.y)];
  };
  const t0 = await toggleXY();
  await toggle.click();
  await page.mouse.move(700, 600);
  await expect.poll(async () => (await gnb.boundingBox())!.width).toBeLessThanOrEqual(64);
  expect(await toggleXY()).toEqual(t0);
  await toggle.click(); // same spot: expands again
  await expect(gnb).toHaveAttribute('data-collapsed', 'false');
  await expect.poll(async () => (await gnb.boundingBox())!.width).toBe(240);
  expect(await toggleXY()).toEqual(t0);
  await toggle.click();
  await page.mouse.move(700, 600);
  await expect(gnb).toHaveAttribute('data-collapsed', 'true');
  await expect(gnb).toHaveAttribute('data-expanded', 'false');
  await expect.poll(async () => (await gnb.boundingBox())!.width).toBeLessThanOrEqual(64);
  // The collapsed rail keeps the sand pill on the active icon.
  await expect.poll(() => colours('nav-reservations')).toBe(SAND);
  const xRail = await mainX();
  expect(xRail).toBeLessThan(x0);
  await page.getByTestId('nav-calendar').hover();
  await expect(gnb).toHaveAttribute('data-expanded', 'true');
  await expect.poll(async () => (await gnb.boundingBox())!.width).toBe(240);
  expect(await mainX()).toBe(xRail);
  expect(await toggleXY()).toEqual(t0); // hover-expanded too
  // The hover-opened rail sits above the top bar, so the logo never shows through or covers the menu.
  const z = (id: string) => page.getByTestId(id).evaluate((el) => Number(getComputedStyle(el).zIndex));
  expect(await z('gnb')).toBeGreaterThan(await z('topbar'));
  await page.mouse.move(700, 600);
  await expect(gnb).toHaveAttribute('data-expanded', 'false');
  // Keyboard focus inside the rail opens it too.
  await page.getByTestId('nav-calendar').focus();
  await expect(gnb).toHaveAttribute('data-expanded', 'true');
  await page.getByTestId('nav-calendar').blur();
  await expect(gnb).toHaveAttribute('data-expanded', 'false');

  await page.reload();
  await expect(gnb).toHaveAttribute('data-collapsed', 'true');
  // Collapsed nav still works by icon
  await clickNav(page, 'nav-calendar');
  await expect(page).toHaveURL(/\/calendar/);
  // Expanding with the toggle pins it open, across reloads.
  await page.getByTestId('gnb-collapse-btn').click();
  await page.mouse.move(700, 600);
  await expect(gnb).toHaveAttribute('data-collapsed', 'false');
  await page.reload();
  await expect(gnb).toHaveAttribute('data-collapsed', 'false');
  await expect(gnb).toHaveAttribute('data-expanded', 'true');
  expect(await mainX()).toBe(x0);
});

test('My menu: 내 정보, 계정 설정, 앱 설치, red 로그아웃; closes on Esc (focus back), outside click and item select', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  await page.goto('/reservations');
  const btn = page.getByTestId('my-menu-btn');
  await expect(btn).toHaveAttribute('aria-label', '내 계정');
  await expect(btn).toHaveAttribute('aria-haspopup', 'menu');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.click();
  const menu = page.getByTestId('my-menu');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  const info = menu.getByTestId('my-info');
  await expect(info).toContainText('owner@wangbijib.com');
  await expect(info).toContainText('슈퍼관리자 · 2개 지점');
  await expect(info).not.toContainText('UI v'); // the version sits by the logo only
  await expect(page.getByTestId('nav-account')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('install-app-btn')).toBeFocused(); // not the installed app
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('test-mode-btn')).toBeFocused(); // ADMIN only
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('logout-btn')).toBeFocused();
  await expect(page.getByTestId('logout-btn')).toHaveClass(/text-rose-700/);
  await page.screenshot({ path: test.info().outputPath('my-menu.png') });
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(btn).toBeFocused();

  await btn.click();
  await page.mouse.click(5, page.viewportSize()!.height - 5);
  await expect(menu).toHaveCount(0);

  await btn.click();
  await page.getByTestId('nav-account').click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(menu).toHaveCount(0);

  await btn.click();
  await page.getByTestId('logout-btn').click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId('logout-confirm-dialog')).toBeVisible();
});

test('test mode: a real super admin can use it, 슈퍼관리자 included; the banner shows on every page until 해제', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  await page.goto('/reservations');
  await expect(page.getByTestId('test-mode-banner')).toHaveCount(0);
  await page.getByTestId('my-menu-btn').click();
  await page.getByTestId('test-mode-btn').click();
  const dialog = page.getByTestId('test-mode-dialog');
  await expect(dialog.getByTestId('test-role-SUPER_ADMIN')).toBeVisible();
  await dialog.getByTestId('test-role-MANAGER').check();
  await dialog.getByTestId('test-branch-myeongdong-central').check();
  const put = page.waitForRequest((r) => r.url().includes('/auth/test-mode') && r.method() === 'PUT');
  await dialog.getByTestId('test-mode-apply-btn').click();
  expect((await put).postDataJSON()).toEqual({ role: 'MANAGER', branchIds: [BRANCH_1] });

  // Reloaded as a branch manager: banner on every page, My menu still offers test mode.
  const banner = page.getByTestId('test-mode-banner');
  await expect(banner).toContainText('테스트 모드: 지점관리자 권한으로 보는 중 (1개 지점)');
  await expect(banner).not.toHaveCSS('background-color', 'rgb(139, 38, 53)'); // theme colour is for the button only
  await page.goto('/calendar');
  await expect(banner).toBeVisible();
  await page.getByTestId('my-menu-btn').click();
  await expect(page.getByTestId('my-info')).toContainText('지점관리자 · 1개 지점');
  await expect(page.getByTestId('test-mode-btn')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByTestId('test-mode-off-btn').click();
  await expect(banner).toHaveCount(0);
  await page.getByTestId('my-menu-btn').click();
  await expect(page.getByTestId('my-info')).toContainText('슈퍼관리자 · 2개 지점');
});

test('test mode: a plain ADMIN can use it without the 슈퍼관리자 option; MANAGER and VIEWER never see it', async ({ page, context }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.getByTestId('my-menu-btn').click();
  await page.getByTestId('test-mode-btn').click();
  const dialog = page.getByTestId('test-mode-dialog');
  await expect(dialog.getByTestId('test-role-MANAGER')).toBeVisible();
  await expect(dialog.getByTestId('test-role-SUPER_ADMIN')).toHaveCount(0); // no escalation; the API refuses it too

  for (const role of ['MANAGER', 'VIEWER'] as const) {
    const p = await context.newPage();
    await mockConsoleApi(p, { authed: true, role, branchIds: [BRANCH_1] });
    await p.goto('/reservations');
    await p.getByTestId('my-menu-btn').click();
    await expect(p.getByTestId('nav-account')).toBeVisible();
    await expect(p.getByTestId('test-mode-btn')).toHaveCount(0);
    await p.close();
  }
});

test('mobile: tapping anywhere on the 시스템 설정 row toggles its submenu, even with the desktop rail collapsed', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  // The bug: a collapsed desktop rail (saved in localStorage) blocked the toggle inside the mobile drawer.
  await page.addInitScript(() => localStorage.setItem('console-gnb-collapsed', '1'));
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settings/slots');
  await page.getByTestId('gnb-drawer-btn').click();
  const row = page.getByTestId('nav-settings');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const b = (await row.boundingBox())!;
  for (const x of [b.width - 20, b.width / 2, 22]) {
    const before = await row.getAttribute('aria-expanded');
    await row.click({ position: { x, y: b.height / 2 } });
    await expect(row).toHaveAttribute('aria-expanded', before === 'true' ? 'false' : 'true');
  }
  await expect(page.getByTestId('settings-tab-slots')).toBeHidden(); // folded: still mounted (it animates), invisible and inert
  await row.click();
  await expect(page.getByTestId('settings-tab-slots')).toBeVisible();
  await expect(page.getByTestId('settings-tab-slots')).toHaveCSS('background-color', 'rgb(236, 223, 204)');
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
  await clickMy(page, 'nav-account');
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

test('시스템 설정 submenu in the GNB: one route per tab, active child, role-hidden items, old ?tab= links redirect', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER' });
  await page.goto('/settings?tab=branches&x=1');
  await expect(page).toHaveURL(/\/settings\/branches\?x=1$/);
  await expect(page.getByTestId('settings-tab-branches')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('aria-expanded', 'true');
  // ADMIN-only tabs: no submenu item, and the URL falls back to 슬롯 관리.
  for (const id of ['signature', 'holidays', 'telegram', 'payments', 'users', 'migration']) await expect(page.getByTestId(`settings-tab-${id}`)).toHaveCount(0);
  await page.goto('/settings/users');
  await expect(page).toHaveURL(/\/settings\/slots$/);
  await clickNav(page, 'settings-tab-mail');
  await expect(page).toHaveURL(/\/settings\/mail$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/slots$/);
  await expect(page.getByTestId('settings-tab-slots')).toHaveAttribute('aria-current', 'page');
});

test('시스템 설정 submenu collapses and expands (desktop)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sidebar only');
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await expect(page.getByTestId('settings-tab-slots')).toBeHidden();
  await page.getByTestId('nav-settings').click();
  await expect(page).toHaveURL(/\/reservations(\?|$)/); // parent never navigates
  await expect(page.getByTestId('settings-tab-users')).toBeVisible();
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('settings-tab-users')).toBeHidden();
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('settings-tab-slots').click();
  await expect(page).toHaveURL(/\/settings\/slots$/);
  // Closing the submenu on its own page moves the sand fill to the parent (the only visible marker).
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('nav-settings')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('settings-tab-slots')).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/slots$/);
});

test('mobile GNB is a left drawer: opens from the menu button, traps focus, closes on X / backdrop / Esc / item', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  const btn = page.getByTestId('gnb-drawer-btn');
  const drawer = page.getByTestId('gnb');
  await expect(btn).toHaveAttribute('aria-controls', 'gnb-drawer');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('nav-calendar')).toBeHidden();

  await btn.click();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(drawer).toHaveAttribute('role', 'dialog');
  await expect(page.getByTestId('gnb-drawer-close')).toBeFocused();
  // Slides in from the left edge.
  await expect.poll(async () => (await drawer.boundingBox())!.x).toBe(0);
  const box = (await drawer.boundingBox())!;
  expect(box.width).toBeLessThan(page.viewportSize()!.width);
  // Close button sits at the top of the drawer.
  expect((await page.getByTestId('gnb-drawer-close').boundingBox())!.y).toBeLessThan(box.y + 60);
  await page.screenshot({ path: test.info().outputPath('gnb-drawer.png') });
  // Focus stays inside: Shift+Tab from the first item wraps to the last.
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('#gnb-drawer'))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('nav-calendar')).toBeHidden();
  await expect(btn).toBeFocused();

  await btn.click();
  await page.getByTestId('gnb-drawer-close').click();
  await expect(page.getByTestId('nav-calendar')).toBeHidden();

  await btn.click();
  await page.getByTestId('gnb-drawer-backdrop').click({ position: { x: page.viewportSize()!.width - 10, y: 400 } });
  await expect(page.getByTestId('nav-calendar')).toBeHidden();

  // 시스템 설정 expands its submenu inside the drawer; choosing an item navigates and closes the drawer.
  await btn.click();
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('gnb')).toHaveAttribute('data-open', 'true'); // parent tap keeps the drawer open
  await page.getByTestId('settings-tab-holidays').click();
  await expect(page).toHaveURL(/\/settings\/holidays$/);
  await expect(page.getByTestId('settings-tab-holidays')).toBeHidden();
  await expect(btn).toBeFocused();
});

test('통계 is one link straight to 예약현황 통계 (MANAGER+, VIEWER has no 통계)', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER' });
  await page.goto('/reservations');
  await clickNav(page, 'nav-analytics');
  await expect(page).toHaveURL(/\/stats\/reservations$/);
  if (test.info().project.name.startsWith('mobile')) await page.getByTestId('gnb-drawer-btn').click();
  await expect(page.getByTestId('nav-analytics')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-analytics')).not.toHaveAttribute('aria-expanded');
});

test('정산 is its own menu item between 통계 and 로그; on phones only in the menu drawer', async ({ page, isMobile }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  if (isMobile) {
    await expect(page.getByTestId('tab-bar').getByRole('link')).toHaveText(['예약 목록', '캘린더', '통계', '로그', '시스템 설정']);
    await page.getByTestId('gnb-drawer-btn').click();
  }
  await expect(page.getByTestId('nav-settlements')).toBeVisible();
  const ids = await page.getByRole('navigation', { name: '주 메뉴' }).locator('[data-testid^="nav-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(ids).toEqual(['nav-reservations', 'nav-calendar', 'nav-analytics', 'nav-settlements', 'nav-logs', 'nav-settings']);
  await page.getByTestId('nav-settlements').click();
  await expect(page).toHaveURL(/\/settlements$/);
});

test('collapsed rail: clicking a parent icon widens the rail and shows its submenu, without navigating', async ({ page, isMobile }) => {
  test.skip(isMobile, 'sidebar only');
  await page.addInitScript(() => localStorage.setItem('console-gnb-collapsed', '1'));
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  const gnb = page.getByTestId('gnb');
  await expect(gnb).toHaveAttribute('data-expanded', 'false');
  await page.getByTestId('nav-settings').click();
  await expect(gnb).toHaveAttribute('data-expanded', 'true');
  await expect(page.getByTestId('settings-tab-holidays')).toBeVisible();
  await expect(page).toHaveURL(/\/reservations(\?|$)/);
  await page.getByTestId('settings-tab-holidays').click();
  await expect(page).toHaveURL(/\/settings\/holidays$/);
});

test('My menu: 푸시 알림 switch only when the server has a VAPID key; the sw and manifest are served', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.getByTestId('my-menu-btn').click();
  await expect(page.getByTestId('nav-account')).toBeVisible();
  await expect(page.getByTestId('push-toggle-btn')).toHaveCount(0);

  await page.route('**/api/v1/admin/push/config', (route) =>
    route.fulfill({ json: { data: { publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } } }),
  );
  await page.reload();
  await page.getByTestId('my-menu-btn').click();
  // A switch row: the label never flips, the switch and the line under it show this device's state.
  await expect(page.getByTestId('push-toggle-btn')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('push-state')).toHaveText('꺼짐');

  const sw = await page.request.get('/sw.js');
  expect(await sw.text()).toContain("addEventListener('push'");
  expect((await (await page.request.get('/manifest.webmanifest')).json()).display).toBe('standalone');
});
