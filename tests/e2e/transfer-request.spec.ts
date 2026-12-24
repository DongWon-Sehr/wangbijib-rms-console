import { expect, test, type Request } from '@playwright/test';
import { answerConfirm } from './confirm';
import { mockConsoleApi, RES_1 } from './mock-api';
import { showListFilters } from './layout';

// "변경 문의중" marker: badge from transferRequestedAt, list filter in the URL, manual clear in the drawer.
test('marker shows as a badge, filters the list and clears from the drawer', async ({ page, isMobile }) => {
  const extra: Record<string, unknown> = { transferRequestedAt: '2026-12-22T03:00:00.000Z' };
  await mockConsoleApi(page, { authed: true, reservationExtra: extra });
  const listCalls: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/v1\/admin\/reservations\?/.test(r.url())) listCalls.push(r.url());
  });
  const clears: Request[] = [];
  await page.route('**/api/v1/admin/reservations/*/transfer-request', (route) => {
    clears.push(route.request());
    delete extra.transferRequestedAt; // reservationExtra is read on every response
    return route.fulfill({ status: 204, body: '' });
  });

  await page.goto('/reservations');
  await showListFilters(page);
  const row = page.getByTestId(isMobile ? 'res-card-WBJ-8K3P2M' : 'res-row-WBJ-8K3P2M');
  await expect(row.getByTestId('transfer-requested-badge')).toHaveAttribute('title', /2026-12-22 12:00/);

  await page.getByTestId('transfer-requested-btn').click();
  await expect(page).toHaveURL(/transferRequested=true/);
  await expect.poll(() => listCalls.some((u) => u.includes('transferRequested=true'))).toBe(true);

  await page.goto(`/reservations/${RES_1}`);
  const box = page.getByTestId('transfer-request-box');
  await expect(box).toContainText('2026-12-22 12:00');
  await box.getByTestId('clear-transfer-request-btn').click();
  await answerConfirm(page, true, '변경 문의중');
  expect(clears).toHaveLength(1);
  expect(clears[0]!.method()).toBe('DELETE');
  await expect(page.getByTestId('transfer-request-box')).toHaveCount(0);
  await expect(page.getByTestId('drawer-notice')).toContainText('해제');
});

test('no marker field (older API): no badge, no box', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('drawer-status-badge')).toBeVisible();
  await expect(page.getByTestId('transfer-requested-badge')).toHaveCount(0);
  await expect(page.getByTestId('transfer-request-box')).toHaveCount(0);
});
