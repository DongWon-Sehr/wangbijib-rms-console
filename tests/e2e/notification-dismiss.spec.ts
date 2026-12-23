import { expect, test, type Page } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

const issue = (id: string, category: string, summary: string) => ({
  id,
  category,
  reservationId: null,
  reservationCode: null,
  branchId: null,
  branchNameKo: null,
  summary,
  occurredAt: '2026-12-06T00:10:00Z',
});
const feedItem = (id: string, summary: string) => ({
  id,
  changeType: 'CREATED',
  action: 'RESERVATION_CREATE',
  actorType: 'GUEST',
  reservationId: null,
  reservationCode: null,
  branchId: null,
  branchNameKo: null,
  summary,
  occurredAt: '2026-12-06T00:10:00Z',
  isRead: false,
});

/** Stateful mock of the per-admin dismiss / clear-all endpoints; counts follow the remaining items. */
async function mockNotifications(page: Page) {
  let items = [
    issue('bounce:aaaaaaaa-0000-4000-8000-000000000001', 'bouncedEmails', '이메일 반송 — Jane (jane@gmial.com)'),
    issue('user:aaaaaaaa-0000-4000-8000-000000000002', 'pendingApprovalUsers', '가입 승인 대기 — 홍길동 (hong@example.com)'),
  ];
  let feed = [feedItem('bbbbbbbb-0000-4000-8000-000000000001', 'Kim · 12/25 19:00 · 4명'), feedItem('bbbbbbbb-0000-4000-8000-000000000002', 'Lee · 12/26 18:00 · 2명')];
  const calls: string[] = [];
  const counts = () => ({
    totalBadgeCount: items.length,
    counts: {
      bouncedEmails: items.filter((i) => i.category === 'bouncedEmails').length,
      failedTelegram: 0,
      unpaidDeposits: 0,
      pendingApprovalUsers: items.filter((i) => i.category === 'pendingApprovalUsers').length,
    },
  });
  await page.route('**/api/v1/admin/notifications/counts', (r) => r.fulfill({ json: { data: counts() } }));
  await page.route('**/api/v1/admin/notifications/items**', (r) => {
    const req = r.request();
    const path = decodeURIComponent(new URL(req.url()).pathname);
    if (req.method() === 'GET') return r.fulfill({ json: { data: { items } } });
    calls.push(`${req.method()} ${path}`);
    if (path.endsWith('/items/clear')) items = [];
    else items = items.filter((i) => !path.endsWith(`/items/${i.id}`));
    return r.fulfill({ status: 204, body: '' });
  });
  await page.route('**/api/v1/admin/notifications/activity**', (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET') return r.fulfill({ json: { data: { unreadCount: feed.length, items: feed } } });
    calls.push(`${req.method()} ${path}`);
    if (path.endsWith('/activity/clear')) feed = [];
    else feed = feed.filter((i) => !path.endsWith(`/activity/${i.id}`));
    return r.fulfill({ status: 204, body: '' });
  });
  return calls;
}

test('header popovers: dismiss one and clear all, badges and tab title follow', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockNotifications(page);
  await page.goto('/reservations');
  // Tab title = 시스템 알림 2 + 예약 알림 미확인 2.
  await expect(page).toHaveTitle(/^\(4\) \[DEV\] Wangbijib RMS/);

  // Issue bell: dismiss one.
  await page.getByTestId('notification-bell-btn').click();
  const bell = page.getByTestId('notification-panel');
  await expect(bell.getByTestId('issue-item')).toHaveCount(2);
  await bell.getByRole('button', { name: 'Jane 알림 지우기' }).click();
  await expect(bell.getByTestId('issue-item')).toHaveCount(1);
  await expect(bell).toContainText('1건');
  await expect(page).toHaveTitle(/^\(3\) /);
  expect(calls).toContain('DELETE /api/v1/admin/notifications/items/bounce:aaaaaaaa-0000-4000-8000-000000000001');

  // Clear all asks first; cancel keeps the item.
  await bell.getByTestId('items-clear-btn').click();
  const dialog = page.getByTestId('notification-clear-dialog');
  await expect(dialog).toContainText('시스템 알림을 모두 비우시겠습니까?');
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls).toHaveLength(1);
  // The panel stays open behind its confirm dialog (the rows animate out in it).
  await expect(bell.getByTestId('issue-item')).toHaveCount(1);
  await page.getByTestId('notification-panel').getByTestId('items-clear-btn').click();
  await page.getByTestId('notification-clear-confirm-btn').click();
  await expect(page.getByTestId('notification-clear-dialog')).toHaveCount(0);
  await expect.poll(() => calls).toContain('POST /api/v1/admin/notifications/items/clear');
  await expect(page.getByTestId('notification-bell-btn').locator('span')).toHaveCount(0); // no badge
  await expect(page).toHaveTitle(/^\(2\) /);

  // Activity feed: dismiss one, then clear all.
  await page.getByTestId('activity-feed-btn').click();
  const activity = page.getByTestId('activity-panel');
  await activity.getByRole('button', { name: 'Kim · 12/25 19:00 · 4명 알림 지우기' }).click();
  await expect(activity.getByTestId('activity-change-badge')).toHaveCount(1);
  await expect.poll(() => calls).toContain('DELETE /api/v1/admin/notifications/activity/bbbbbbbb-0000-4000-8000-000000000001');
  await activity.getByTestId('activity-clear-btn').click();
  await expect(page.getByTestId('notification-clear-dialog')).toContainText('예약 알림을 모두 비우시겠습니까?');
  await page.getByTestId('notification-clear-confirm-btn').click();
  await expect.poll(() => calls).toContain('POST /api/v1/admin/notifications/activity/clear');
  await expect(page.getByTestId('activity-panel')).toContainText('최근 예약 변동이 없습니다.');
  await expect(page.getByTestId('activity-clear-btn')).toHaveCount(0);
  // All zero: plain title.
  await expect(page).toHaveTitle('[DEV] Wangbijib RMS — 관리자 콘솔');
});

test.describe('with motion on', () => {
  test.beforeEach(({ page }) => page.addInitScript(() => localStorage.removeItem('console-motion')));

  for (const [btnId, panelId] of [
    ['notification-bell-btn', 'notification-panel'],
    ['activity-feed-btn', 'activity-panel'],
    ['my-menu-btn', 'my-menu'],
  ] as const) {
    test(`${panelId} grows out of its button, opens already filled, and shrinks back into it`, async ({ page }) => {
      await mockConsoleApi(page, { authed: true });
      await mockNotifications(page);
      await page.goto('/reservations');
      // Loaded before the click (badge > 0), so the rows are there in the first open frame.
      if (panelId !== 'my-menu') await expect(page.getByTestId(btnId).locator('span')).toHaveCount(1);
      await page.waitForTimeout(400);
      await page.getByTestId(btnId).click();
      const panel = page.getByTestId(panelId);
      // In the opening frames: the panel scales up, the rows inside do not move on their own (no row-by-row stagger).
      await expect.poll(() => panel.evaluate((p) => p.getAnimations().length)).toBe(1);
      const first = await panel.evaluate((p) => ({
        rows: p.querySelectorAll('.motion-row').length,
        own: p.getAnimations().length,
        inner: p.getAnimations({ subtree: true }).filter((a) => (a.effect as KeyframeEffect).target !== p).length,
      }));
      expect(first.own).toBe(1);
      expect(first.inner).toBe(0);
      if (panelId !== 'my-menu') expect(first.rows).toBe(2);
      // Let the opening spring (SwiftUI .snappy, index.css --spring-snappy) settle before measuring.
      await panel.evaluate((p) => Promise.all(p.getAnimations().map((a) => a.finished)));
      // transform-origin = the button's centre in the panel's own coordinates.
      const o = await panel.evaluate((p, id) => {
        const b = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
        const r = p.getBoundingClientRect();
        const [x, y] = getComputedStyle(p).transformOrigin.split(' ').map(parseFloat);
        return { dx: x! - (b.left + b.width / 2 - r.left), dy: y! - (b.top + b.height / 2 - r.top), y: y! };
      }, btnId);
      expect(Math.abs(o.dx)).toBeLessThan(1);
      expect(Math.abs(o.dy)).toBeLessThan(1);
      expect(o.y).toBeLessThan(0); // the button sits above the panel
      // Close: the copy left behind shrinks toward the same point, then removes itself.
      const origin = await panel.evaluate((p) => p.style.transformOrigin);
      await page.getByTestId(btnId).click();
      const ghost = page.locator('body > .motion-exit.motion-menu');
      expect(await ghost.evaluate((g) => g.style.transformOrigin)).toBe(origin);
      await expect(ghost).toHaveCount(0);
    });
  }

  test('dismiss: the row slides out first, then the DELETE is sent and the row is gone', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    const calls = await mockNotifications(page);
    await page.goto('/reservations');
    await page.getByTestId('notification-bell-btn').click();
    const bell = page.getByTestId('notification-panel');
    await expect(bell).toHaveClass(/motion-menu/);
    await bell.getByRole('button', { name: 'Jane 알림 지우기' }).click();
    // Leaving: the row wrapper animates (slide + fade, then collapse) before the API call.
    await expect(bell.locator('.motion-row.is-leaving')).toHaveCount(1);
    expect(calls).toHaveLength(0);
    await expect(bell.getByTestId('issue-item')).toHaveCount(1);
    await expect(bell.locator('.motion-row')).toHaveCount(1);
    expect(calls).toEqual(['DELETE /api/v1/admin/notifications/items/bounce:aaaaaaaa-0000-4000-8000-000000000001']);
  });

  test('dismiss: the row below moves up in one go and does not jump when the row is removed', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await mockNotifications(page);
    // A slow DELETE, so the row is removed well after its exit animation ended.
    await page.route('**/api/v1/admin/notifications/items/*', async (r) => {
      if (r.request().method() === 'DELETE') await new Promise((s) => setTimeout(s, 300));
      return r.fallback();
    });
    await page.goto('/reservations');
    await page.getByTestId('notification-bell-btn').click();
    const bell = page.getByTestId('notification-panel');
    await expect(bell.getByTestId('issue-item')).toHaveCount(2);
    await page.waitForTimeout(300); // panel open motion done
    // Every frame: the next row's top and how many rows are still in the list.
    await page.evaluate(() => {
      const w = window as unknown as { samples: [number, number][] };
      w.samples = [];
      const t0 = performance.now();
      const tick = () => {
        const rows = document.querySelectorAll('[data-testid="issue-item"]');
        w.samples.push([rows[rows.length - 1]!.getBoundingClientRect().top, rows.length]);
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await bell.getByRole('button', { name: 'Jane 알림 지우기' }).click();
    await expect(bell.getByTestId('issue-item')).toHaveCount(1);
    await page.waitForTimeout(1600);
    const samples = await page.evaluate(() => (window as unknown as { samples: [number, number][] }).samples);
    const tops = samples.map(([top]) => top);
    const final = tops.at(-1)!;
    expect(tops[0]! - final).toBeGreaterThan(20); // it did move up by a row
    // Only ever up, never past the final place, and already there in the last frame before the row was removed.
    tops.slice(1).forEach((t, i) => expect(t).toBeLessThanOrEqual(tops[i]! + 0.5));
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(final - 0.5);
    const lastBeforeRemoval = samples.filter(([, n]) => n === 2).at(-1)![0];
    expect(Math.abs(lastBeforeRemoval - final)).toBeLessThanOrEqual(0.5);
  });

  test('touch tap on a phone: the row really slides left while fading, before it is removed', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone (touch) projects only');
    await mockConsoleApi(page, { authed: true });
    await mockNotifications(page);
    await page.goto('/reservations');
    await page.getByTestId('notification-bell-btn').tap();
    const bell = page.getByTestId('notification-panel');
    await bell.getByRole('button', { name: 'Jane 알림 지우기' }).tap();
    const row = bell.locator('.motion-row.is-leaving > *');
    // Mid-exit: moved left of its resting place and partly transparent, still in the list.
    await expect.poll(() => row.evaluate((el) => parseFloat(getComputedStyle(el).translate))).toBeLessThan(-10);
    await expect.poll(() => row.evaluate((el) => +getComputedStyle(el).opacity)).toBeLessThan(1);
    await expect(bell.getByTestId('issue-item')).toHaveCount(1);
  });

  test('the OS reduce-motion setting (iOS 동작 줄이기) does not turn motion off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockConsoleApi(page, { authed: true });
    await mockNotifications(page);
    await page.goto('/reservations');
    await page.getByTestId('notification-bell-btn').click();
    const bell = page.getByTestId('notification-panel');
    await bell.getByRole('button', { name: 'Jane 알림 지우기' }).click();
    const row = bell.locator('.motion-row.is-leaving > *');
    await expect.poll(() => row.evaluate((el) => parseFloat(getComputedStyle(el).translate))).toBeLessThan(-10);
    await expect(bell.getByTestId('issue-item')).toHaveCount(1);
  });

  test('clear all: rows leave one after another (domino), then the empty state', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    const calls = await mockNotifications(page);
    await page.goto('/reservations');
    await page.getByTestId('activity-feed-btn').click();
    const panel = page.getByTestId('activity-panel');
    await expect(panel.getByTestId('activity-item')).toHaveCount(2);
    await panel.getByTestId('activity-clear-btn').click();
    await page.getByTestId('notification-clear-confirm-btn').click();
    const leaving = panel.locator('.motion-row.is-leaving');
    await expect(leaving).toHaveCount(2);
    // Each row waits its turn: --i is its place in the domino.
    expect(await leaving.evaluateAll((rows) => rows.map((r) => (r as HTMLElement).style.getPropertyValue('--i')))).toEqual(['0', '1']);
    await expect(panel).toContainText('최근 예약 변동이 없습니다.');
    expect(calls).toEqual(['POST /api/v1/admin/notifications/activity/clear']);
  });

  test('a failed dismiss brings the row back', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await mockNotifications(page);
    await page.route('**/api/v1/admin/notifications/items/*', (r) =>
      r.request().method() === 'DELETE' ? r.fulfill({ status: 500, json: { error: { code: 'X', message: 'x' } } }) : r.fallback(),
    );
    await page.goto('/reservations');
    await page.getByTestId('notification-bell-btn').click();
    const bell = page.getByTestId('notification-panel');
    await bell.getByRole('button', { name: 'Jane 알림 지우기' }).click();
    await expect(bell.getByRole('alert')).toContainText('알림을 지우지 못했습니다');
    await expect(bell.locator('.motion-row.is-leaving')).toHaveCount(0);
    await expect(bell.getByTestId('issue-item')).toHaveCount(2);
  });
});

test.describe('header popovers, motion on', () => {
  test.beforeEach(({ page }) => page.addInitScript(() => localStorage.removeItem('console-motion')));
  test('only one header popover is open at a time: opening another closes the first at once', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    const panels = { 'activity-feed-btn': 'activity-panel', 'notification-bell-btn': 'notification-panel', 'my-menu-btn': 'my-menu' } as const;
    const open = () =>
      page.evaluate((ids) => ids.filter((id) => document.querySelector(`[data-testid="${id}"]`)), Object.values(panels));
    for (const [first, second] of [
      ['activity-feed-btn', 'notification-bell-btn'],
      ['notification-bell-btn', 'activity-feed-btn'],
      ['my-menu-btn', 'activity-feed-btn'],
      ['notification-bell-btn', 'my-menu-btn'],
    ] as const) {
      await page.getByTestId(first).click();
      await expect(page.getByTestId(panels[first])).toBeVisible();
      await page.getByTestId(second).click();
      await expect(page.getByTestId(panels[second])).toBeVisible();
      expect(await open()).toEqual([panels[second]]);
      // No shrinking copy of the first one left on screen next to the second.
      await expect(page.locator('body > .motion-exit.motion-menu')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(panels[second])).toHaveCount(0);
    }
  });
});
