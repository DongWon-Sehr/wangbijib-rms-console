import { clickNav } from './layout';
import { expect, test, type Page } from '@playwright/test';
import { ANALYTICS_OVERVIEW, BRANCH_1, BRANCH_2, mockConsoleApi } from './mock-api';
import { chooseOption } from './select';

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
  await page.goto('/stats/reservations');
  const kpis = page.getByTestId('analytics-kpis');
  await expect(kpis).toContainText('1,242팀'); // thousands separators
  await expect(kpis).toContainText('전체 1,420건 · 5,180명');
  await expect(kpis).not.toContainText('예약율'); // slot capacity changes over time: no booking rate
  await expect(kpis).toContainText('—'); // noShowRate null (no past visits)
  await expect(kpis).toContainText('12.5%');
  await expect(kpis).toContainText('$400.00');
  await expect(kpis).toContainText('$384.50');
  await expect(page.getByTestId('analytics-trend')).toContainText('41');
  await expect(page.getByTestId('analytics-by-branch')).toContainText('310팀');
  await expect(page.getByTestId('analytics-by-slot')).toContainText('245팀');
  await expect(page.getByTestId('analytics-by-country')).toContainText('미국');
  await expect(page.getByTestId('analytics-by-country')).toContainText('미식별');
  // Per-country cancel / visited (방문 완료) rates next to the share.
  await expect(page.getByTestId('analytics-by-country').locator('thead')).toContainText('국가예약유효 예약인원점유율취소율유효 예약율');
  const us = page.getByTestId('analytics-by-country').locator('tbody tr').first().locator('td');
  await expect(us).toHaveText([/미국/, '380', '300', '1,420', '26.8%', '10.0%', '78.9%']);
  await expect(page.getByTestId('analytics-country-note')).toContainText('유효 예약율 = 방문 완료 / 이 나라 예약');
  // Recharts panels (lazy analytics chunk) render SVG bars above the tables.
  for (const id of ['analytics-trend-chart', 'analytics-branch-chart', 'analytics-slot-chart', 'analytics-country-chart']) {
    await expect(page.getByTestId(id).locator('.recharts-bar-rectangle').first()).toBeVisible();
  }
  await expect(page.getByTestId('analytics-trend-chart').locator('.recharts-line')).toHaveCount(0);
  await expect(page.getByTestId('analytics-country-donut').locator('.recharts-pie-sector').first()).toBeVisible();
  await expect(page.getByTestId('analytics-by-country')).toContainText('🇺🇸');
  const u = urls.at(-1)!;
  expect(Object.fromEntries(u.searchParams)).toEqual({ dateFrom: '2026-11-06', dateTo: '2026-12-05', groupBy: 'day' });
  await page.screenshot({ path: test.info().outputPath('analytics.png'), fullPage: true });
});

test('filters live in the URL: preset, groupBy, branches; deep link restores them', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const urls = trackOverview(page);
  await page.goto('/stats/reservations');
  await page.getByTestId('analytics-preset-7d').click();
  await expect(page).toHaveURL(/preset=7d/);
  await chooseOption(page.getByTestId('analytics-group-by'), 'week');
  await expect(page).toHaveURL(/groupBy=week/);
  await page.getByTestId('branch-multiselect-trigger').click();
  // Filter mode starts with every branch checked; unchecking one leaves the rest.
  await expect(page.getByTestId('branch-opt-jongno')).toBeChecked();
  await page.getByTestId('branch-opt-jongno').click(); // URL-controlled: uncheck() races the transition
  await expect(page.getByTestId('branch-opt-jongno')).not.toBeChecked();
  await expect.poll(() => urls.at(-1)?.searchParams.get('branchIds') ?? '').not.toContain(BRANCH_2);
  expect(urls.at(-1)!.searchParams.get('branchIds')).toBeTruthy();
  expect(urls.at(-1)!.searchParams.get('dateFrom')).toBe('2026-11-29');
  expect(urls.at(-1)!.searchParams.get('groupBy')).toBe('week');

  // Toggle: partial → 전체 선택, then 전체 선택 해제 → (0/N), no request, empty state.
  const ms = page.getByTestId('branch-multiselect-panel');
  await ms.getByRole('button', { name: '전체 선택', exact: true }).click();
  await expect.poll(() => urls.at(-1)?.searchParams.has('branchIds')).toBe(false); // all = no param
  const before = urls.length;
  await ms.getByRole('button', { name: '전체 선택 해제' }).click();
  await expect(page).toHaveURL(/branchIds=none/);
  await expect(page.getByTestId('analytics-none')).toBeVisible();
  expect(urls.length).toBe(before);

  await page.goto(`/stats/reservations?preset=month&groupBy=month&branchIds=${BRANCH_1}`);
  await expect(page.getByTestId('analytics-preset-month')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('analytics-group-by')).toHaveAttribute('data-value', 'month');
  await expect
    .poll(() => urls.at(-1) && Object.fromEntries(urls.at(-1)!.searchParams))
    .toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-05', groupBy: 'month', branchIds: BRANCH_1 });
});

test('custom range: >366 days and reversed range are blocked without a request', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const urls = trackOverview(page);
  await page.goto('/stats/reservations?preset=custom&dateFrom=2025-01-01&dateTo=2026-12-05');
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
  await page.goto('/stats/reservations');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  expect(urls.at(-1)!.searchParams.has('branchIds')).toBe(false);
  await page.getByTestId('branch-multiselect-trigger').click();
  await expect(page.getByTestId('branch-opt-jongno')).toHaveCount(0);

  await page.route('**/api/v1/admin/analytics/overview**', (route) =>
    route.fulfill({ status: 403, json: { error: { code: 'FORBIDDEN_BRANCH', message: 'x' } } }),
  );
  await page.goto(`/stats/reservations?branchIds=${BRANCH_2}`);
  await expect(page.getByTestId('analytics-error')).toHaveText('접근 권한이 없는 지점입니다.');
});

test('country panel: top 5 in donut, legend and bars (same colors, most first, 기타 last); table folds the rest', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const counts: Array<[string, number]> = [['US', 40], ['CA', 30], ['KR', 20], ['JP', 10], ['AU', 8], ['GB', 5], ['FR', 3], ['UNKNOWN', 2]];
  const total = counts.reduce((s, [, n]) => s + n, 0);
  const visited: Record<string, number> = { US: 10, CA: 25, KR: 5, JP: 8, AU: 2, FR: 3 };
  const byCountry = counts.map(([countryCode, n]) => ({
    countryCode,
    reservations: n,
    pax: n * 2,
    share: n / total,
    cancelledCount: 0,
    // 유효 예약 (방문 완료) ranks differently: CA 25 > US 10 > JP 8 > KR 5 > FR 3 > AU 2; GB/UNKNOWN 0 (total 53).
    visitedCount: visited[countryCode] ?? 0,
    cancelRate: 0,
    visitedRate: (visited[countryCode] ?? 0) / n,
  }));
  await page.route('**/api/v1/admin/analytics/overview**', (r) => r.fulfill({ json: { data: { ...ANALYTICS_OVERVIEW, byCountry } } }));
  await page.goto('/stats/reservations');

  await expect(page.getByTestId('analytics-country-legend').locator('li')).toHaveText(['미국', '캐나다', '대한민국', '일본', '오스트레일리아', '기타']);
  const legendColors = await page
    .getByTestId('analytics-country-legend')
    .locator('li span')
    .evaluateAll((els) => els.slice(0, 5).map((e) => getComputedStyle(e).backgroundColor));
  const bars = page.getByTestId('analytics-country-chart').locator('.recharts-bar-rectangle path');
  await expect(bars).toHaveCount(5);
  const barColors = await bars.evaluateAll((els) => els.map((e) => getComputedStyle(e).fill));
  expect(barColors).toEqual(legendColors);

  const rows = page.getByTestId('analytics-by-country').locator('tbody tr');
  await expect(rows).toHaveCount(5);
  await page.getByTestId('analytics-country-more').click();
  await expect(rows).toHaveCount(8);
  await expect(page.getByTestId('analytics-country-more')).toHaveText('접기');

  // Basis 유효 예약 건수: donut, bars, shares and table order all switch to visitedCount; choice lives in the URL.
  const firstCells = rows.locator('td:first-child');
  await expect(page.getByTestId('analytics-country-basis-reservations')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.first().locator('td').nth(4)).toHaveText(`${((40 / total) * 100).toFixed(1)}%`);
  await page.getByTestId('analytics-country-basis-visited').click();
  await expect(page).toHaveURL(/countryBasis=visited/);
  await expect(page.getByTestId('analytics-country-legend').locator('li')).toHaveText(['캐나다', '미국', '일본', '대한민국', '프랑스', '기타']);
  await expect(page.getByTestId('analytics-country-chart')).toHaveAttribute('aria-label', '국가별 유효 예약 건수 (상위 5개국)');
  await expect(page.getByTestId('analytics-country-donut')).toHaveAttribute('aria-label', '국가별 유효 예약 점유율 (상위 5개국 + 기타)');
  await expect(rows.first().locator('td')).toHaveText([/캐나다/, '30', '25', '60', '47.2%', '0.0%', '83.3%']);
  await expect(firstCells.last()).toContainText('미식별'); // 0 visits, fewer reservations than GB
  await page.reload();
  await expect(page.getByTestId('analytics-country-basis-visited')).toHaveAttribute('aria-pressed', 'true');
  await expect(firstCells.first()).toContainText('캐나다');
  await page.getByTestId('analytics-country-basis-reservations').click();
  await expect(page).not.toHaveURL(/countryBasis/);
  await expect(firstCells.first()).toContainText('미국');
});

const REPORT_URL = 'https://script.google.com/macros/s/test/exec';
// A real Apps Script page nests its sandbox iframe; error pages and refused frames have none.
const GAS_PAGE = '<iframe srcdoc="<p>card stats</p>"></iframe>';

async function mockCardPayments(page: Page, report: Parameters<Page['route']>[1] | null, available = true) {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/analytics/card-payments', (r) => r.fulfill({ json: { data: { url: REPORT_URL, available } } }));
  if (report) await page.route('https://script.google.com/**', report);
}

test('통계 2-step menu: /stats and old /analytics links redirect; 해외 카드 결제 shows the external page once it has really loaded', async ({ page }) => {
  await mockCardPayments(page, (r) => r.fulfill({ contentType: 'text/html', body: GAS_PAGE }));

  await page.goto('/stats?preset=month');
  await expect(page).toHaveURL(/\/stats\/reservations\?preset=month$/);
  await page.goto('/analytics?preset=month');
  await expect(page).toHaveURL(/\/stats\/reservations\?preset=month$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('통계 · 예약현황 통계');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  await expect(page.getByTestId('analytics-tab-card-payments')).toHaveCount(0); // no in-page tab bar

  await clickNav(page, 'stats-tab-overseas-cards');
  await expect(page).toHaveURL(/\/stats\/overseas-cards$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('통계 · 해외 카드 결제');
  await expect(page.getByTestId('card-payments-frame')).toBeVisible();
  await expect(page.getByTestId('card-payments-frame')).toHaveAttribute('src', REPORT_URL);
  await expect(page.getByTestId('status-page')).toHaveCount(0);
  await expect(page.getByTestId('stats-tab-overseas-cards')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nav-analytics')).toHaveAttribute('aria-expanded', 'true');

  await page.goto('/stats/overseas-cards');
  await expect(page).toHaveURL(/\/stats\/overseas-cards$/);
});

const BROKEN_REPORTS: Array<[string, Parameters<Page['route']>[1]]> = [
  ['an Apps Script error page served as 200', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Error</title><div>Error: owner only</div>' })],
  ['a page that refuses framing', (r) => r.fulfill({ contentType: 'text/html', body: GAS_PAGE, headers: { 'X-Frame-Options': 'DENY' } })],
  ['a refused connection', (r) => r.abort('connectionrefused')],
  ['a 403', (r) => r.fulfill({ status: 403, body: '' })],
];
for (const [name, report] of BROKEN_REPORTS) {
  test(`card-payments: shared 500 page, never the raw frame, for ${name}`, async ({ page }) => {
    await mockCardPayments(page, report);
    await page.goto('/stats/overseas-cards');
    // The frame is never visible: hidden while checking, removed on failure.
    await expect(page.getByTestId('card-payments-frame')).toBeHidden();
    await expect(page.getByTestId('status-page')).toHaveAttribute('data-kind', 'error', { timeout: 2_000 }); // on frame load, not the 10 s fallback
    await expect(page.getByTestId('card-payments-frame')).toHaveCount(0);
    await expect(page.getByTestId('stats-tab-reservations')).toBeAttached(); // the shell and its menu stay
  });
}

test('card-payments: shared 500 page when the API says unavailable or the check fails', async ({ page }) => {
  await mockCardPayments(page, null, false);
  await page.goto('/stats/overseas-cards');
  await expect(page.getByTestId('status-page')).toHaveAttribute('data-kind', 'error');
  await expect(page.getByTestId('card-payments-frame')).toHaveCount(0);

  await page.route('**/api/v1/admin/analytics/card-payments', (r) => r.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'x' } } }));
  await page.reload();
  await expect(page.getByTestId('status-page')).toHaveAttribute('data-kind', 'error');
});
