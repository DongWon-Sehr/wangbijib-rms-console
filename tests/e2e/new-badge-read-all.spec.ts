import { expect, test } from '@playwright/test';
import { BRANCH_1, mockConsoleApi } from './mock-api';

test('unread rows show a NEW badge next to the code; 전체 읽음 confirms, calls read-all and clears it', async ({ page, isMobile }) => {
  await mockConsoleApi(page, { authed: true });
  const readAll: URL[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/admin/reservations/read-all') && r.method() === 'POST') readAll.push(new URL(r.url()));
  });
  await page.goto(`/reservations?dateType=created&branchIds=${BRANCH_1}`);

  const item = page.getByTestId(`${isMobile ? 'res-card' : 'res-row'}-WBJ-8K3P2M`);
  const badge = item.getByTestId('new-badge');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('NEW');
  await expect(badge).toHaveAttribute('aria-label', '읽지 않은 예약');
  await expect(badge).toHaveClass(/bg-red-500/);
  // The badge sits right of the reservation code, and the old row tint / card ring is gone.
  const code = item.getByText('WBJ-8K3P2M', { exact: true });
  expect((await badge.boundingBox())!.x).toBeGreaterThan((await code.boundingBox())!.x);
  await expect(item).not.toHaveClass(/bg-amber|ring-/);

  await page.getByTestId('read-all-btn').click();
  const dialog = page.getByTestId('read-all-dialog');
  await expect(dialog).toContainText('선택한 지점');
  await dialog.getByTestId('read-all-confirm-btn').click();
  await expect(dialog).toBeHidden();
  expect(readAll).toHaveLength(1);
  expect(readAll[0]!.searchParams.get('branchIds')).toBe(BRANCH_1);

  await expect(item.getByTestId('new-badge')).toHaveCount(0);
  await expect(page.getByTestId('read-all-btn')).toHaveCount(0);
});
