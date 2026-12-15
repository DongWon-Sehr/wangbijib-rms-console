import { expect, test } from '@playwright/test';
import { mockConsoleApi, RES_1 } from './mock-api';

const ROW = '[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible';

// The drawer overlay covers the nav, so leaving the route in-app means browser Back.
async function openDirtyDrawer(page: import('@playwright/test').Page) {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.locator(ROW).first().click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}`));
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('reservation-drawer').locator('input[type="number"]').fill('6');
}

test('dirty edit blocks Back navigation and tab close', async ({ page }) => {
  await openDirtyDrawer(page);
  let message = '';
  page.once('dialog', (d) => {
    message = d.message();
    void d.dismiss();
  });
  await page.goBack();
  await expect.poll(() => message).toContain('저장하지 않은 변경 사항');
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}`));
  await expect(page.getByTestId('save-edit-btn')).toBeVisible();

  let beforeUnload = false;
  page.once('dialog', (d) => {
    beforeUnload = d.type() === 'beforeunload';
    void d.dismiss();
  });
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => beforeUnload).toBe(true);
});

test('dirty edit: accepting the prompt leaves; clean drawer leaves freely', async ({ page }) => {
  await openDirtyDrawer(page);
  page.once('dialog', (d) => void d.accept());
  await page.goBack();
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
  await expect(page.getByTestId('reservation-drawer')).toHaveCount(0);

  await page.locator(ROW).first().click({ position: { x: 8, y: 8 } });
  await expect(page.getByTestId('open-edit-btn')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
});

test('ADMIN sees the Telegram-not-configured banner; MANAGER does not', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/telegram-channels', (route) =>
    route.fulfill({ json: { data: [{ code: 'HQ', chatId: null, updatedAt: 'x' }, { code: 'ALERT', chatId: '-100', updatedAt: 'x' }] } }),
  );
  await page.goto('/reservations');
  const banner = page.getByTestId('telegram-missing-banner');
  await expect(banner).toContainText('본사 예약 채널이 비어 있어');
  await page.screenshot({ path: test.info().outputPath('shell-banner.png') });
  await banner.getByRole('link', { name: '설정으로 이동' }).click();
  await expect(page).toHaveURL(/\/settings\?tab=telegram$/);
});

test('MANAGER: no Telegram channel request or banner', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER' });
  let asked = false;
  await page.route('**/api/v1/admin/telegram-channels', (route) => {
    asked = true;
    return route.fulfill({ json: { data: [{ code: 'HQ', chatId: null }] } });
  });
  await page.goto('/reservations');
  await expect(page.getByTestId('notification-bell-btn')).toBeVisible();
  await expect(page.getByTestId('telegram-missing-banner')).toHaveCount(0);
  expect(asked).toBe(false);
});

test('no manual refresh buttons; SSE 429 (stream limit) shows the limited dot', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/events', (route) =>
    route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'x', details: { maxConnections: 5 } } } }),
  );
  await page.goto('/reservations');
  await expect(page.getByTestId('sse-status-dot')).toHaveAttribute('data-status', 'limited');
  await expect(page.getByTestId('global-refresh-btn')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '새로고침' })).toHaveCount(0);
});

test('SSE closed with 401 after logout elsewhere sends the user to login', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let sessionEnded = false;
  await page.route('**/api/v1/admin/events', (route) => {
    sessionEnded = true;
    return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x' } } });
  });
  await page.route('**/api/v1/admin/auth/me', (route) =>
    sessionEnded ? route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x' } } }) : route.fallback(),
  );
  await page.goto('/reservations');
  await expect(page).toHaveURL(/\/login$/);
});

test('non-prod build (CI/e2e use .env.example = local): env banner on login and console, [DEV] tab title', async ({ page }) => {
  await mockConsoleApi(page, { authed: false });
  await page.goto('/login');
  await expect(page.getByTestId('env-banner')).toHaveText('LOCAL 환경');
  await expect(page).toHaveTitle(/^\[DEV\] Wangbijib RMS/);
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await expect(page.getByTestId('env-banner')).toBeVisible();
  await expect(page.getByTestId('logout-btn')).toBeVisible();
});

test('session check 429 is not a logout: first load retries, a failed re-check keeps the console', async ({ page }) => {
  await page.clock.install();
  await mockConsoleApi(page, { authed: true });
  let meCalls = 0;
  let limited = false;
  await page.route('**/api/v1/admin/auth/me', (route) => {
    meCalls += 1;
    return limited || meCalls === 1
      ? route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'x' } } })
      : route.fallback();
  });
  await page.goto('/reservations');
  await expect(page.getByTestId('logout-btn')).toBeVisible({ timeout: 10_000 });
  expect(meCalls).toBe(2);

  // Stale session re-checked on focus hits 429 through every retry: the console stays.
  limited = true;
  await page.clock.fastForward('02:00');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => meCalls, { timeout: 10_000 }).toBeGreaterThanOrEqual(5);
  await expect(page).toHaveURL(/\/reservations/);
  await expect(page.getByTestId('logout-btn')).toBeVisible();
  await expect(page.getByTestId('status-page')).toHaveCount(0);
});

test('logout in one tab logs out the other tab (BroadcastChannel)', async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  let loggedOut = false;
  for (const p of [a, b]) {
    await mockConsoleApi(p, { authed: true });
    await p.route('**/api/v1/admin/auth/me', (route) =>
      loggedOut ? route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x' } } }) : route.fallback(),
    );
  }
  await a.goto('/reservations');
  await b.goto('/calendar');
  await expect(a.getByTestId('logout-btn')).toBeVisible();
  await expect(b.getByTestId('logout-btn')).toBeVisible();
  loggedOut = true;
  await b.getByTestId('logout-btn').click();
  await b.getByTestId('logout-confirm-btn').click();
  await expect(b).toHaveURL(/\/login$/);
  await expect(a).toHaveURL(/\/login$/);
});

test('API 429 shows the wait time after one delayed retry', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let calls = 0;
  await page.route('**/api/v1/admin/reservations?**', (route) => {
    calls += 1;
    return route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'x', details: { retryAfter: 1 } } } });
  });
  await page.goto('/reservations');
  await expect(page.getByRole('alert').filter({ hasText: '요청이 너무 많습니다. 1초 후 다시 시도해 주세요.' })).toBeVisible({ timeout: 10_000 });
  expect(calls).toBe(2);
});

test('activity feed: change-type badge, actor and KST time per item', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-06T03:00:00.000Z')); // 12/06 12:00 KST
  await mockConsoleApi(page, { authed: true });
  const item = (id: string, changeType: string, actorType: string, occurredAt: string) => ({
    id, changeType, actorType, occurredAt, action: 'X', reservationId: RES_1, reservationCode: 'WBJ-8K3P2M',
    branchId: null, branchNameKo: '왕비집 명동중앙점', summary: `Jane Doe · ${changeType}`,
  });
  await page.route('**/api/v1/admin/notifications/activity**', (route) =>
    route.fulfill({
      json: {
        data: {
          unreadCount: 0,
          items: [
            item('a1', 'CREATED', 'GUEST', '2026-12-06T01:05:00.000Z'), // 10:05 KST today
            item('a2', 'UPDATED', 'ADMIN', '2026-12-05T16:30:00.000Z'), // UTC 12/05, KST 12/06 01:30
            item('a3', 'CANCELLED', 'SYSTEM', '2026-12-04T23:00:00.000Z'), // KST 12/05 08:00
          ],
        },
      },
    }),
  );
  await page.goto('/reservations');
  await page.getByTestId('activity-feed-btn').click();
  const panel = page.getByTestId('activity-panel');
  await expect(panel.getByTestId('activity-change-badge')).toHaveText(['신규', '변경', '취소']);
  await expect(panel.getByTestId('activity-time')).toHaveText(['10:05', '01:30', '12/05 08:00']);
  await expect(panel).toContainText('고객 · 왕비집 명동중앙점');
  await expect(panel).toContainText('관리자 · 왕비집 명동중앙점');
  await expect(panel).toContainText('시스템 · 왕비집 명동중앙점');
  await page.screenshot({ path: test.info().outputPath('activity-feed.png') });
});
