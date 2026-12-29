import { expect, test, type Request } from '@playwright/test';
import { answerConfirm } from './confirm';
import { mockConsoleApi, RES_1 } from './mock-api';
import { expectNoHorizontalOverflow, showListFilters } from './layout';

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
  // Branch unknown (field absent): the plain label.
  await expect(row.getByTestId('transfer-requested-badge')).toHaveText('변경 문의중');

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

test('badge and drawer box name the branch asked about, without breaking narrow rows', async ({ page, isMobile }) => {
  const branch = '한식왕비집 시청무교센트럴점'; // longer than any real name
  await mockConsoleApi(page, {
    authed: true,
    reservationExtra: { transferRequestedAt: '2026-12-22T03:00:00.000Z', transferRequestedBranchNameKo: branch },
  });
  if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
  const label = '한식 시청무교센트럴점 변경 문의중';

  await page.goto('/reservations');
  const row = page.getByTestId(isMobile ? 'res-card-WBJ-8K3P2M' : 'res-row-WBJ-8K3P2M');
  const badge = row.getByTestId('transfer-requested-badge');
  await expect(badge).toHaveText(label);
  await expect(badge).toHaveAttribute('title', new RegExp(`^${branch} 변경 문의중 · .*2026-12-22 12:00`));
  expect((await badge.boundingBox())!.height).toBeLessThan(26); // one line
  if (isMobile) {
    const [r, b] = [(await row.boundingBox())!, (await row.locator('[data-status]').boundingBox())!];
    expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width);
    expect(b.height).toBeLessThan(26);
  }
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('badge-list.png') });

  await page.goto('/calendar?view=week&date=2026-12-24');
  const chip = page.getByTestId('cal-chip-WBJ-8K3P2M');
  await expect(chip.getByTestId('transfer-requested-badge')).toHaveText(label);
  const [c, cb] = [(await chip.boundingBox())!, (await chip.getByTestId('transfer-requested-badge').boundingBox())!];
  expect(cb.x + cb.width).toBeLessThanOrEqual(c.x + c.width);
  await chip.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('badge-calendar.png') });

  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('transfer-request-box')).toContainText(`${branch} 변경 문의중 · 지점 변경 요청 메일 발송`);
  await page.screenshot({ path: test.info().outputPath('badge-drawer.png') });
});
