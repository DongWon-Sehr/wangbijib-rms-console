import { expect, test } from '@playwright/test';
import { RES_1, mockConsoleApi } from './mock-api';

const items = [
  { id: 'b1', category: 'bouncedEmails', reservationId: 'r1', reservationCode: 'WBJ-8K3P2M', branchId: null, branchNameKo: '왕비집 명동중앙점', summary: '이메일 반송 — Christopher Montgomery (christopher.montgomery.longname@gmial.com)', occurredAt: '2026-12-06T00:10:00Z' },
  { id: 't1', category: 'failedTelegram', reservationId: 'r2', reservationCode: 'WBJ-7QWE2R', branchId: null, branchNameKo: '왕비집 종로점', summary: '텔레그램 발송 실패 — WBJ-7QWE2R (Jane Doe)', occurredAt: '2026-12-06T00:05:00Z' },
  { id: `deposit:${RES_1}`, category: 'unpaidDeposits', reservationId: RES_1, reservationCode: 'WBJ-8K3P2M', branchId: null, branchNameKo: '왕비집 명동중앙점', summary: '예약금 미결제 — WBJ-8K3P2M (Kim Minsu) · 기한 12/21 23:59 · 미결제 시 자동 취소', occurredAt: '2026-12-06T00:01:00Z' },
  { id: 'p1', category: 'pendingApprovalUsers', reservationId: null, reservationCode: null, branchId: null, branchNameKo: null, summary: '가입 승인 대기 — 홍길동 (gildong.hong@example.com)', occurredAt: '2026-12-05T23:00:00Z' },
];

test('시스템 알림 panel: category badge, name line and truncated detail line; approval goes to the users tab', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/counts', (r) => r.fulfill({ json: { data: { totalBadgeCount: 4, counts: { bouncedEmails: 1, failedTelegram: 1, unpaidDeposits: 1, pendingApprovalUsers: 1 } } } }));
  await page.route('**/api/v1/admin/notifications/items**', (r) => r.fulfill({ json: { data: { items } } }));
  await page.goto('/reservations');
  await expect(page.getByRole('button', { name: '시스템 알림' })).toBeVisible();
  await page.getByTestId('notification-bell-btn').click();
  const panel = page.getByTestId('notification-panel');
  await expect(panel).toContainText('시스템 알림');
  await expect(panel).not.toContainText('이슈');
  await expect(panel).toContainText('4건');
  await expect(panel.getByTestId('issue-badge')).toHaveText(['반송', '텔레그램', '미결제', '승인 대기']);
  const rows = panel.getByTestId('issue-item');
  await expect(rows.nth(0)).toContainText('Christopher Montgomery');
  await expect(rows.nth(1)).toContainText('WBJ-7QWE2R · 종로점');
  // One line each: long emails truncate instead of wrapping.
  const h = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.max(...h)).toBeLessThan(64);
  await page.screenshot({ path: test.info().outputPath('issue-panel.png') });
  await expect(rows.nth(2)).toContainText('Kim Minsu');
  await expect(rows.nth(2)).toContainText('WBJ-8K3P2M · 기한 12/21 23:59 · 미결제 시 자동 취소 · 명동중앙점');
  await rows.nth(3).click();
  await expect(page).toHaveURL(/\/settings\?tab=users&status=PENDING/);
});

test('시스템 알림: an unpaid deposit item opens the reservation drawer', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/items**', (r) => r.fulfill({ json: { data: { items } } }));
  await page.goto('/reservations');
  await page.getByTestId('notification-bell-btn').click();
  await page.getByTestId('issue-item').filter({ hasText: 'Kim Minsu' }).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
});

test('opening a reservation from either bell panel keeps the list rows behind the drawer and after closing', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/items**', (r) => r.fulfill({ json: { data: { items } } }));
  const feed = [{ id: 'f1', changeType: 'UPDATED', action: 'RESERVATION_UPDATE', actorType: 'GUEST', reservationId: RES_1, reservationCode: null, branchId: null, branchNameKo: '왕비집 명동중앙점', summary: 'Jane · 12/24 18:00 · 4명', occurredAt: '2026-12-06T00:10:00Z', isRead: false }];
  await page.route('**/api/v1/admin/notifications/activity**', (r) => r.fulfill({ json: { data: { unreadCount: 1, items: feed } } }));
  await page.goto('/reservations');
  // Desktop shows the table row, mobile the card; both render from the same list data.
  const rendered = page.getByTestId('res-row-WBJ-8K3P2M');
  const row = rendered.or(page.getByTestId('res-card-WBJ-8K3P2M')).locator('visible=true');
  await expect(row).toBeVisible();
  const listUrl = page.url();

  for (const open of [
    () => page.getByTestId('notification-bell-btn').click().then(() => page.getByTestId('issue-item').filter({ hasText: 'Kim Minsu' }).click()),
    () => page.getByTestId('activity-feed-btn').click().then(() => page.getByTestId('activity-panel').getByText('Jane · 12/24 18:00 · 4명').click()),
  ]) {
    await open();
    await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
    await expect(rendered).toBeAttached(); // the mobile drawer covers the list
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('reservation-drawer')).toHaveCount(0);
    await expect(row).toBeVisible();
    expect(page.url()).toBe(listUrl);
  }
  // A bare /reservations link on the mounted page (GNB 예약 목록) re-applies the entry defaults.
  await page.evaluate(() => {
    history.pushState(null, '', '/reservations');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(listUrl);
  await expect(row).toBeVisible();
});
