import { expect, test } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

const items = [
  { id: 'b1', category: 'bouncedEmails', reservationId: 'r1', reservationCode: 'WBJ-8K3P2M', branchId: null, branchNameKo: '왕비집 명동중앙점', summary: '이메일 반송 — Christopher Montgomery (christopher.montgomery.longname@gmial.com)', occurredAt: '2026-12-06T00:10:00Z' },
  { id: 't1', category: 'failedTelegram', reservationId: 'r2', reservationCode: 'WBJ-7QWE2R', branchId: null, branchNameKo: '왕비집 종로점', summary: '텔레그램 발송 실패 — WBJ-7QWE2R (Jane Doe)', occurredAt: '2026-12-06T00:05:00Z' },
  { id: 'p1', category: 'pendingApprovalUsers', reservationId: null, reservationCode: null, branchId: null, branchNameKo: null, summary: '가입 승인 대기 — 홍길동 (gildong.hong@example.com)', occurredAt: '2026-12-05T23:00:00Z' },
];

test('issue panel: category badge, name line and truncated detail line; approval goes to the users tab', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/counts', (r) => r.fulfill({ json: { data: { totalBadgeCount: 3, counts: { bouncedEmails: 1, failedTelegram: 1, pendingApprovalUsers: 1 } } } }));
  await page.route('**/api/v1/admin/notifications/items**', (r) => r.fulfill({ json: { data: { items } } }));
  await page.goto('/reservations');
  await page.getByTestId('notification-bell-btn').click();
  const panel = page.getByTestId('notification-panel');
  await expect(panel).toContainText('3건');
  await expect(panel.getByTestId('issue-badge')).toHaveText(['반송', '텔레그램', '승인 대기']);
  const rows = panel.getByTestId('issue-item');
  await expect(rows.nth(0)).toContainText('Christopher Montgomery');
  await expect(rows.nth(1)).toContainText('WBJ-7QWE2R · 종로점');
  // One line each: long emails truncate instead of wrapping.
  const h = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.max(...h)).toBeLessThan(64);
  await page.screenshot({ path: test.info().outputPath('issue-panel.png') });
  await rows.nth(2).click();
  await expect(page).toHaveURL(/\/settings\?tab=users&status=PENDING/);
});
