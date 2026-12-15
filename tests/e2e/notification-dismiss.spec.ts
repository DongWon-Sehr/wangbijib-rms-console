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
    if (path.endsWith('/seen')) return r.fulfill({ status: 204, body: '' });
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
  // Tab title = 이슈 2 + 예약 알림 미확인 2.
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
  await expect(dialog).toContainText('이슈 알림을 모두 비우시겠습니까?');
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls).toHaveLength(1);
  await page.getByTestId('notification-bell-btn').click();
  await page.getByTestId('notification-panel').getByTestId('items-clear-btn').click();
  await page.getByTestId('notification-clear-confirm-btn').click();
  await expect(page.getByTestId('notification-clear-dialog')).toHaveCount(0);
  expect(calls).toContain('POST /api/v1/admin/notifications/items/clear');
  await expect(page.getByTestId('notification-bell-btn').locator('span')).toHaveCount(0); // no badge
  await expect(page).toHaveTitle(/^\(2\) /);

  // Activity feed: dismiss one, then clear all.
  await page.getByTestId('activity-feed-btn').click();
  const activity = page.getByTestId('activity-panel');
  await activity.getByRole('button', { name: 'Kim · 12/25 19:00 · 4명 알림 지우기' }).click();
  await expect(activity.getByTestId('activity-change-badge')).toHaveCount(1);
  expect(calls).toContain('DELETE /api/v1/admin/notifications/activity/bbbbbbbb-0000-4000-8000-000000000001');
  await activity.getByTestId('activity-clear-btn').click();
  await expect(page.getByTestId('notification-clear-dialog')).toContainText('예약 알림을 모두 비우시겠습니까?');
  await page.getByTestId('notification-clear-confirm-btn').click();
  expect(calls).toContain('POST /api/v1/admin/notifications/activity/clear');
  await page.getByTestId('activity-feed-btn').click();
  await expect(page.getByTestId('activity-panel')).toContainText('최근 예약 변동이 없습니다.');
  await expect(page.getByTestId('activity-clear-btn')).toHaveCount(0);
  // All zero: plain title.
  await expect(page).toHaveTitle('[DEV] Wangbijib RMS — 관리자 콘솔');
});
