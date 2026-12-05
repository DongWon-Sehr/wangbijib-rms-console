import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, BRANCH_2, mockConsoleApi } from './mock-api';

function trackOverview(page: Page) {
  const urls: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/analytics/overview')) urls.push(u);
  });
  return urls;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T03:00:00Z'));
});

test('overview: default 30 days by day, KPIs, null rates, tables', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const urls = trackOverview(page);
  await page.goto('/analytics');
  const kpis = page.getByTestId('analytics-kpis');
  await expect(kpis).toContainText('1242팀');
  await expect(kpis).toContainText('59.1%');
  await expect(kpis).toContainText('—'); // noShowRate null (no past visits)
  await expect(kpis).toContainText('12.5%');
  await expect(kpis).toContainText('$400.00');
  await expect(kpis).toContainText('$384.50');
  await expect(page.getByTestId('analytics-trend')).toContainText('68.3%');
  await expect(page.getByTestId('analytics-by-branch')).toContainText('310/420');
  await expect(page.getByTestId('analytics-by-slot')).toContainText('90.7%');
  await expect(page.getByTestId('analytics-by-country')).toContainText('미국');
  await expect(page.getByTestId('analytics-by-country')).toContainText('미식별 (UNKNOWN)');
  // Recharts panels (lazy analytics chunk) render SVG bars above the tables.
  for (const id of ['analytics-trend-chart', 'analytics-branch-chart', 'analytics-slot-chart', 'analytics-country-chart']) {
    await expect(page.getByTestId(id).locator('.recharts-bar-rectangle').first()).toBeVisible();
  }
  await expect(page.getByTestId('analytics-trend-chart').locator('.recharts-line')).toHaveCount(1);
  await expect(page.getByTestId('analytics-country-donut').locator('.recharts-pie-sector').first()).toBeVisible();
  await expect(page.getByTestId('analytics-by-country')).toContainText('🇺🇸');
  const u = urls.at(-1)!;
  expect(Object.fromEntries(u.searchParams)).toEqual({ dateFrom: '2026-11-06', dateTo: '2026-12-05', groupBy: 'day' });
  await page.screenshot({ path: test.info().outputPath('analytics.png'), fullPage: true });
});

test('filters live in the URL: preset, groupBy, branches; deep link restores them', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const urls = trackOverview(page);
  await page.goto('/analytics');
  await page.getByTestId('analytics-preset-7d').click();
  await expect(page).toHaveURL(/preset=7d/);
  await page.getByTestId('analytics-group-by').selectOption('week');
  await expect(page).toHaveURL(/groupBy=week/);
  await page.getByTestId('branch-multiselect-trigger').click();
  await page.getByTestId('branch-opt-jongno').click(); // URL-controlled: check() races the transition
  await expect(page.getByTestId('branch-opt-jongno')).toBeChecked();
  await expect.poll(() => urls.at(-1)?.searchParams.get('branchIds')).toBe(BRANCH_2);
  expect(urls.at(-1)!.searchParams.get('dateFrom')).toBe('2026-11-29');
  expect(urls.at(-1)!.searchParams.get('groupBy')).toBe('week');

  await page.goto(`/analytics?preset=month&groupBy=month&branchIds=${BRANCH_1}`);
  await expect(page.getByTestId('analytics-preset-month')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('analytics-group-by')).toHaveValue('month');
  await expect
    .poll(() => urls.at(-1) && Object.fromEntries(urls.at(-1)!.searchParams))
    .toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-05', groupBy: 'month', branchIds: BRANCH_1 });
});

test('custom range: >366 days and reversed range are blocked without a request', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const urls = trackOverview(page);
  await page.goto('/analytics?preset=custom&dateFrom=2025-01-01&dateTo=2026-12-05');
  await expect(page.getByTestId('analytics-error')).toHaveText('조회 기간은 최대 366일입니다.');
  await page.getByTestId('analytics-date-from').fill('2026-12-10');
  await expect(page.getByTestId('analytics-error')).toHaveText('시작일이 종료일보다 늦습니다.');
  expect(urls).toHaveLength(0);
  await page.getByTestId('analytics-date-from').fill('2026-12-01');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  expect(urls.at(-1)!.searchParams.get('dateFrom')).toBe('2026-12-01');
  await expect(page).toHaveURL(/preset=custom&dateFrom=2026-12-01&dateTo=2026-12-05/);
});

test('MANAGER sees only assigned branches; API 403 FORBIDDEN_BRANCH is shown in Korean', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  const urls = trackOverview(page);
  await page.goto('/analytics');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  expect(urls.at(-1)!.searchParams.has('branchIds')).toBe(false);
  await page.getByTestId('branch-multiselect-trigger').click();
  await expect(page.getByTestId('branch-opt-jongno')).toHaveCount(0);

  await page.route('**/api/v1/admin/analytics/overview**', (route) =>
    route.fulfill({ status: 403, json: { error: { code: 'FORBIDDEN_BRANCH', message: 'x' } } }),
  );
  await page.goto(`/analytics?branchIds=${BRANCH_2}`);
  await expect(page.getByTestId('analytics-error')).toHaveText('접근 권한이 없는 지점입니다.');
});
