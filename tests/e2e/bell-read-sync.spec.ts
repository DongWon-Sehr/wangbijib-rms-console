import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, RES_1, RES_2, mockConsoleApi } from './mock-api';

const feedItem = (id: string, reservationId: string, summary: string) => ({
  id,
  changeType: 'UPDATED',
  action: 'RESERVATION_UPDATE',
  actorType: 'GUEST',
  reservationId,
  reservationCode: null,
  branchId: BRANCH_1,
  branchNameKo: '왕비집 명동중앙점',
  summary,
  occurredAt: '2026-12-06T00:10:00Z',
  isRead: false,
});

/** 예약 알림 read state follows the reservation read calls, like the API (reservation-api.md 6.2). */
async function mockFeed(page: Page) {
  const read = new Set<string>();
  const items = [feedItem('f1', RES_1, 'Jane · 12/24 18:00 · 4명'), feedItem('f2', RES_2, 'Lee · 12/26 18:00 · 2명')];
  await page.route('**/api/v1/admin/notifications/activity**', (r) => {
    const list = items.map((i) => ({ ...i, isRead: read.has(i.reservationId) }));
    return r.fulfill({ json: { data: { unreadCount: list.filter((i) => !i.isRead).length, items: list } } });
  });
  await page.route('**/api/v1/admin/reservations/*/read', (r) => {
    read.add(new URL(r.request().url()).pathname.split('/').at(-2)!);
    return r.fallback();
  });
  await page.route('**/api/v1/admin/reservations/read-all**', (r) => {
    for (const i of items) read.add(i.reservationId);
    return r.fallback();
  });
}

test('opening a reservation from the 예약 알림 panel marks that item read and drops the badge and tab title', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockFeed(page);
  await page.goto('/stats/reservations');
  const badge = page.getByTestId('activity-badge');
  await expect(badge).toHaveText('2');
  await expect(page).toHaveTitle(/^\(2\) /);

  await page.getByTestId('activity-feed-btn').click();
  const panel = page.getByTestId('activity-panel');
  await expect(panel.getByTestId('activity-unread-dot')).toHaveCount(2);
  // Opening the panel alone no longer clears anything.
  await expect(badge).toHaveText('2');
  await panel.getByText('Jane · 12/24 18:00 · 4명').click();
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
  await expect(badge).toHaveText('1');
  await expect(page).toHaveTitle(/^\(1\) /);

  await page.keyboard.press('Escape');
  await page.getByTestId('activity-feed-btn').click();
  const items = page.getByTestId('activity-panel').getByTestId('activity-item');
  await expect(items.nth(0)).toHaveAttribute('data-read', 'true');
  await expect(items.nth(0).getByTestId('activity-unread-dot')).toHaveCount(0);
  await expect(items.nth(1)).toHaveAttribute('data-read', 'false');
});

test('전체 읽음 clears the 예약 알림 badge and the tab title', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockFeed(page);
  await page.goto(`/reservations?dateType=created&branchIds=${BRANCH_1}`);
  await expect(page.getByTestId('activity-badge')).toHaveText('2');
  await page.getByTestId('read-all-btn').click();
  await page.getByTestId('read-all-confirm-btn').click();
  await expect(page.getByTestId('activity-badge')).toHaveCount(0);
  await expect(page).toHaveTitle('[DEV] Wangbijib RMS — 관리자 콘솔');
});

test('🔔 panel 전체 읽음: confirm, POST read-all without branchIds, badge and dots clear, then the button turns off', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockFeed(page);
  let url = '';
  page.on('request', (r) => r.url().includes('/reservations/read-all') && (url = r.url()));
  await page.goto('/stats/reservations');
  await expect(page.getByTestId('activity-badge')).toHaveText('2');
  await page.getByTestId('activity-feed-btn').click();
  const panel = page.getByTestId('activity-panel');
  const btn = panel.getByTestId('activity-read-all-btn');
  await expect(btn).toBeEnabled();
  await expect(btn).not.toHaveClass(/8B2635|select-bg/); // secondary action: neutral
  await btn.click();
  const dlg = page.getByTestId('activity-read-all-dialog');
  await expect(dlg).toContainText('예약 목록의 안 읽음 표시도 함께');
  await dlg.getByTestId('activity-read-all-confirm-btn').click();
  await expect(dlg).toHaveCount(0);
  expect(new URL(url).search).toBe(''); // own scope: no branchIds
  await expect(page.getByTestId('activity-badge')).toHaveCount(0);
  await page.getByTestId('activity-feed-btn').click();
  await expect(page.getByTestId('activity-panel').getByTestId('activity-unread-dot')).toHaveCount(0);
  await expect(page.getByTestId('activity-panel').getByTestId('activity-read-all-btn')).toBeDisabled();
});

test('more than 20 unread 예약 알림 show as 20+ on the badge and the tab title', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const items = Array.from({ length: 20 }, (_, i) => feedItem(`f${i}`, RES_1, `Guest ${i}`));
  await page.route('**/api/v1/admin/notifications/activity**', (r) => r.fulfill({ json: { data: { unreadCount: 21, items } } }));
  await page.goto('/stats/reservations');
  await expect(page.getByTestId('activity-badge')).toHaveText('20+');
  await expect(page).toHaveTitle(/^\(20\+\) \[DEV\] Wangbijib RMS/);
});

test('Telegram deep link (fresh load): the badge drops even when the first feed load was still in flight at the read', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let read = false;
  let readDone!: () => void;
  const readSeen = new Promise<void>((resolve) => (readDone = resolve));
  const item = feedItem('f1', RES_1, 'Jane · 12/24 18:00 · 4명');
  await page.route('**/api/v1/admin/notifications/activity**', async (r) => {
    // The server answers with the state at request time; the first load is slow and ends after the read.
    const snapshot = read;
    if (!snapshot) await readSeen.then(() => new Promise((res) => setTimeout(res, 500)));
    return r.fulfill({ json: { data: { unreadCount: snapshot ? 0 : 1, items: [{ ...item, isRead: snapshot }] } } });
  });
  await page.route('**/api/v1/admin/reservations/*/read', async (r) => {
    read = true;
    await r.fallback();
    readDone();
  });
  const firstFeed = page.waitForResponse('**/api/v1/admin/notifications/activity**');
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
  await firstFeed;
  await page.waitForTimeout(300);
  // Not a retrying assertion: a later SSE reconnect refetch would hide the stale badge.
  expect(await page.getByTestId('activity-badge').count()).toBe(0);
});
