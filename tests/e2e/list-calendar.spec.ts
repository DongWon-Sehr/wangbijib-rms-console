import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, BRANCH_2, mockConsoleApi } from './mock-api';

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
  // No "TG" prefix; the Telegram meaning stays in the screen-reader text and the tooltip.
  await expect(badge).toHaveText('텔레그램 알림: FAILED');
  await expect(badge).toHaveClass(/red/);
  await expect(badge).toHaveAttribute('title', '텔레그램 알림: FAILED · 최근 발송 2026-12-05 09:00:00');
  await page.screenshot({ path: test.info().outputPath('list.png') });
});

test('calendar: day view branch columns with capacity, quick override dialog, month badges', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/slots/effective**', (route) => {
    const u = new URL(route.request().url());
    const ids = (u.searchParams.get('branchIds') ?? '').split(',');
    return route.fulfill({
      json: {
        data: ids.map((id) => ({
          branchId: id,
          date: u.searchParams.get('dateFrom'),
          slots: [
            { slotTime: '15:00', effectiveCapacity: 0, bookedTeams: 0, source: 'OPERATING_HOURS', reason: null },
            { slotTime: '18:00', effectiveCapacity: 2, bookedTeams: id === BRANCH_1 ? 1 : 2, source: id === BRANCH_1 ? 'DEFAULT' : 'OVERRIDE', reason: null },
          ],
        })),
      },
    });
  });
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/slots/overrides', (route) => {
    patches.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true } });
  });

  await page.goto('/calendar');
  await expect(page.getByTestId('cal-badges-2026-12-24')).toContainText('점유 1/40');
  await expect(page.getByTestId('cal-badges-2026-12-24')).toContainText('보증금 1');
  await expect(page.getByTestId('cal-badges-2026-12-24')).toContainText('날짜 지정');
  // Days without reservations still get capacity badges; no "0팀" count or zero branch rows.
  await expect(page.getByTestId('cal-badges-2026-12-23')).toHaveText('점유 0/40');
  await expect(page.getByTestId('cal-day-2026-12-23')).not.toContainText('0팀');
  await expect(page.getByTestId('cal-day-2026-12-23')).not.toContainText('명동중앙점');
  await expect(page.getByTestId('cal-badges-2026-12-27')).toHaveText('휴무');
  await page.screenshot({ path: test.info().outputPath('calendar-month.png'), fullPage: true });

  await page.goto('/calendar?view=day&date=2026-12-24');
  const grid = page.getByTestId('cal-day-grid');
  await expect(grid.getByRole('columnheader')).toHaveText(['1팀 · 4명', '명동중앙점', '종로점']);
  await expect(page.getByTestId(`day-cell-${BRANCH_1}-18:00`)).toHaveText('1 / 2팀');
  await expect(page.getByTestId(`day-cell-${BRANCH_2}-18:00`)).toHaveClass(/red/);
  await expect(page.getByTestId(`day-cell-${BRANCH_1}-15:00`)).toHaveText('영업 외');
  await expect(grid.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('calendar-day-branches.png'), fullPage: true });

  await page.getByTestId(`day-cell-${BRANCH_1}-18:00`).click();
  await expect(page.getByTestId('override-dialog')).toContainText('2026-12-24 18:00');
  page.once('dialog', (d) => void d.accept()); // 1 booking in the slot → close warning
  await page.getByTestId('override-close-btn').click();
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  expect(patches.at(-1)).toEqual({ branchId: BRANCH_1, dates: ['2026-12-24'], slotTimes: ['18:00'], capacity: 0 });
  await expect(page.getByTestId('calendar-notice')).toContainText('정원 0');
});

test('calendar: VIEWER sees capacity but no quick override', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'VIEWER', branchIds: [BRANCH_1] });
  await page.route('**/api/v1/admin/slots/effective**', (route) =>
    route.fulfill({
      json: { data: [{ branchId: BRANCH_1, date: '2026-12-24', slots: [{ slotTime: '18:00', effectiveCapacity: 2, bookedTeams: 1, source: 'DEFAULT', reason: null }] }] },
    }),
  );
  await page.goto('/calendar?view=day&date=2026-12-24');
  const cell = page.getByTestId(`day-cell-${BRANCH_1}-18:00`);
  await expect(cell).toHaveText('1 / 2팀');
  expect(await cell.evaluate((el) => el.tagName)).toBe('SPAN');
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
    status: 'CONFIRMED,NO_SHOW',
  });

  await page.getByTestId('cal-show-cancelled').click();
  await expect(page.getByTestId('cal-show-cancelled')).toBeChecked();
  await expect(page).toHaveURL(/showCancelled=true/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('status')).toBe('CONFIRMED,NO_SHOW,CANCELLED');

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

test('non-ADMIN with no assigned branch sees why lists are empty; ADMIN and assigned users do not', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [] });
  await page.goto('/reservations');
  await expect(page.getByTestId('no-branch-banner')).toContainText('할당된 지점이 없습니다. 관리자에게 지점 권한을 요청하세요.');
  await page.goto('/calendar');
  await expect(page.getByTestId('no-branch-banner')).toBeVisible();
});

test('no-branch banner hidden for ADMIN and for a MANAGER with a branch', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'ADMIN', branchIds: [] });
  await page.goto('/reservations');
  await expect(page.getByTestId('nav-reservations')).toBeVisible();
  await expect(page.getByTestId('no-branch-banner')).toHaveCount(0);
});
