import { expect, test, type Page } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

// 2026-12-20 12:00 KST
const NOW = new Date('2026-12-20T03:00:00.000Z');

function listRequests(page: Page) {
  const urls: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/reservations') && r.method() === 'GET') urls.push(u);
  });
  return urls;
}

test('list filters live in the URL: deep link, change resets page, reload keeps them', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const reqs = listRequests(page);
  await page.goto('/reservations?status=NO_SHOW&pageSize=100&sortBy=reservedAt&sortOrder=asc&page=3&depositStatus=CAPTURE_DECLINED');
  await expect.poll(() => reqs.length).toBeGreaterThan(0);
  const first = reqs.at(-1)!.searchParams;
  expect(Object.fromEntries(first)).toMatchObject({
    status: 'NO_SHOW',
    pageSize: '100',
    sortBy: 'reservedAt',
    sortOrder: 'asc',
    page: '3',
    depositStatus: 'CAPTURE_DECLINED',
  });
  await expect(page.getByLabel('상태 필터')).toHaveValue('NO_SHOW');
  await expect(page.getByTestId('page-size-select')).toHaveValue('100');

  await page.getByLabel('상태 필터').selectOption('CANCELLED');
  await expect(page).toHaveURL(/status=CANCELLED/);
  expect(page.url()).not.toContain('page=3');
  await page.getByTestId('page-size-select').selectOption('200');
  await expect(page).toHaveURL(/pageSize=200/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('pageSize')).toBe('200');

  await page.reload();
  await expect(page.getByLabel('상태 필터')).toHaveValue('CANCELLED');
  await expect(page.getByTestId('page-size-select')).toHaveValue('200');
});

test('bounced chip: count from /admin/emails/bounced, ignores date range, "지난 건 포함"', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/emails/bounced**', (route) =>
    route.fulfill({
      json: {
        data: [
          { reservationId: 'a', reservationCode: 'WBJ-A', branchId: 'b', reservedDate: '2026-12-24', emailBounceStatus: 'BOUNCED' },
          { reservationId: 'b', reservationCode: 'WBJ-B', branchId: 'b', reservedDate: '2026-12-20', emailBounceStatus: 'BOUNCED' },
          { reservationId: 'c', reservationCode: 'WBJ-C', branchId: 'b', reservedDate: '2026-12-01', emailBounceStatus: 'BOUNCED' },
          { reservationId: 'd', reservationCode: 'WBJ-D', branchId: 'b', reservedDate: '2026-12-25', emailBounceStatus: 'FAILED' },
        ],
      },
    }),
  );
  const reqs = listRequests(page);
  await page.clock.setFixedTime(NOW);
  await page.goto('/reservations?dateFrom=2026-11-01&dateTo=2026-11-30');
  const chip = page.getByTestId('bounced-only-btn');
  await expect(chip).toHaveText('이메일 오류 (2)');
  await chip.click();
  await expect(page).toHaveURL(/emailBounceStatus=BOUNCED/);
  await expect(page.getByLabel('시작 날짜')).toBeDisabled();
  await expect.poll(() => reqs.at(-1)!.searchParams.get('emailBounceStatus')).toBe('BOUNCED');
  const q = reqs.at(-1)!.searchParams;
  expect(q.get('dateFrom')).toBe('2026-12-20');
  expect(q.get('dateTo')).toBeNull();

  await page.getByTestId('bounced-include-past').click();
  await expect(page.getByTestId('bounced-include-past')).toBeChecked();
  await expect(chip).toHaveText('이메일 오류 (3)');
  await expect.poll(() => reqs.at(-1)!.searchParams.get('dateFrom')).toBeNull();
});

test('telegram failure chip: Bell count, telegramStatus=FAILED,PARTIAL_FAILED, ignores date range', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/counts', (route) =>
    route.fulfill({
      json: {
        data: {
          totalBadgeCount: 2,
          counts: { bouncedEmails: 0, failedTelegram: 2, upcomingVisits: 0, pendingApprovalUsers: 0 },
        },
      },
    }),
  );
  const reqs = listRequests(page);
  await page.clock.setFixedTime(NOW);
  await page.goto('/reservations?dateFrom=2026-11-01&dateTo=2026-11-30');
  const chip = page.getByTestId('telegram-failed-btn');
  await expect(chip).toHaveText('텔레그램 실패 (2)');
  await chip.click();
  await expect(page).toHaveURL(/telegramStatus=FAILED%2CPARTIAL_FAILED/);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('시작 날짜')).toBeDisabled();
  await expect.poll(() => reqs.at(-1)!.searchParams.get('telegramStatus')).toBe('FAILED,PARTIAL_FAILED');
  expect(reqs.at(-1)!.searchParams.get('dateFrom')).toBe('2026-12-20');
  await page.getByTestId('bounced-include-past').click();
  await expect.poll(() => reqs.at(-1)!.searchParams.get('dateFrom')).toBeNull();
  await chip.click();
  await expect.poll(() => reqs.at(-1)!.searchParams.get('telegramStatus')).toBeNull();
  expect(reqs.at(-1)!.searchParams.get('dateFrom')).toBe('2026-11-01');
});

test('telegram failure badge in the list (desktop column / mobile card)', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    reservationExtra: { telegramStatus: 'FAILED', telegramLastSentAt: '2026-12-05T00:00:00.000Z', emailBounceStatus: 'BOUNCED' },
  });
  await page.goto('/reservations');
  const badge = page.locator('[data-testid="tg-badge"]:visible');
  await expect(badge).toHaveText('TG FAILED');
  await expect(badge).toHaveClass(/red/);
  await expect(badge).toHaveAttribute('title', '최근 발송 2026-12-05 09:00:00');
  await page.screenshot({ path: test.info().outputPath('list.png') });
});

test('calendar: day view via URL, cancelled toggle, month click drills into the day', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const reqs: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/calendar')) reqs.push(u);
  });
  await page.goto('/calendar?view=day&date=2026-12-24');
  await expect(page.getByTestId('cal-view-day')).toHaveClass(/bg-\[#8B2635\]/);
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
  expect(Object.fromEntries(reqs.at(-1)!.searchParams)).toMatchObject({
    view: 'day',
    dateFrom: '2026-12-24',
    dateTo: '2026-12-24',
    status: 'CONFIRMED,PENDING_PAYMENT,NO_SHOW',
  });

  await page.getByTestId('cal-show-cancelled').click();
  await expect(page.getByTestId('cal-show-cancelled')).toBeChecked();
  await expect(page).toHaveURL(/showCancelled=true/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('status')).toBe('CONFIRMED,PENDING_PAYMENT,NO_SHOW,CANCELLED,EXPIRED');

  await page.getByRole('button', { name: '다음 기간' }).click();
  await expect(page).toHaveURL(/date=2026-12-25/);

  await page.getByTestId('cal-view-month').click();
  await expect(page).not.toHaveURL(/view=/);
  await page.getByTestId('cal-day-2026-12-24').click();
  await expect(page).toHaveURL(/view=day/);
  await expect(page).toHaveURL(/date=2026-12-24/);
  await page.reload();
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
});
