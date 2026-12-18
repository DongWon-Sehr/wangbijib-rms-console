import { expect, test } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

test('missing lazy chunk after a deploy: one auto reload, then a friendly error page without module names', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let chunkHits = 0;
  await page.route(/\/assets\/AnalyticsPage-[^/]+\.js$/, (r) => {
    chunkHits += 1;
    return r.fulfill({ status: 404, body: 'not found' });
  });
  await page.goto('/stats/reservations');
  const err = page.getByTestId('status-page');
  await expect(err).toBeVisible();
  await expect(err).toHaveAttribute('data-kind', 'update');
  await expect(err).toContainText('새 버전이 배포되었습니다');
  await expect(page.locator('body')).not.toContainText('AnalyticsPage');
  await expect(page.locator('body')).not.toContainText('Hey developer');
  expect(chunkHits).toBe(2); // first failure reloads once; the retry within 10s shows the page instead of looping
  await expect(err.getByRole('button', { name: '새로고침' })).toBeVisible();
});

test('unknown console URL: 404 page inside the shell, link back to the list; / still opens the list', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/no-such-page');
  const p = page.getByTestId('status-page');
  await expect(p).toHaveAttribute('data-kind', 'notFound');
  await expect(p).toContainText('404');
  await expect(p).toContainText('페이지를 찾을 수 없습니다');
  await expect(page.getByTestId('notification-bell-btn')).toBeVisible(); // header stays
  await p.getByRole('link', { name: '예약 목록으로' }).click();
  await expect(page).toHaveURL(/\/reservations/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/reservations/);
});

test('session check fails with 500: error page, not a bounce to login', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/auth/me', (r) =>
    r.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'boom' } } }),
  );
  await page.goto('/reservations');
  const p = page.getByTestId('status-page');
  await expect(p).toHaveAttribute('data-kind', 'error');
  await expect(p).not.toContainText('boom');
  await expect(page).toHaveURL(/\/reservations/);
});
