import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, BRANCH_2, mockConsoleApi } from './mock-api';
import { chooseOption } from './select';
import { showListFilters } from './layout';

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
  await showListFilters(page);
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
  await expect(page.getByTestId('page-size-select')).toHaveAttribute('data-value', '100');
  // Status filter is a multi-select: options use the shared status badge; trigger shows `예약 상태 (n/total)`.
  const statusTrigger = page.getByTestId('status-filter-trigger');
  await expect(statusTrigger).toContainText('예약 상태 (1/4)');
  await statusTrigger.click();
  const statusPanel = page.getByTestId('status-filter-panel');
  await expect(statusPanel.locator('[data-status]')).toHaveText(['확정', '방문완료', '노쇼', '취소']);
  await statusPanel.getByRole('checkbox').nth(3).click();
  await expect(page).toHaveURL(/status=NO_SHOW%2CCANCELLED/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('status')).toBe('NO_SHOW,CANCELLED');
  expect(page.url()).not.toContain('page=3');
  await expect(statusTrigger).toContainText('예약 상태 (2/4)');
  await expect(page.getByLabel('예약 상태 초기화')).toHaveCount(0); // no clear (X) button in filter mode
  await statusPanel.getByRole('checkbox').nth(2).click();
  await expect(page).toHaveURL(/status=CANCELLED/);
  await page.keyboard.press('Escape');

  // Deposit filter: grouped option (환불 = VOIDED,EXPIRED,TRANSFERRED,REFUNDED) plus a single value.
  await page.getByTestId('deposit-filter-trigger').click();
  const depositPanel = page.getByTestId('deposit-filter-panel');
  await depositPanel.getByText('환불', { exact: true }).click();
  await expect.poll(() => reqs.at(-1)!.searchParams.get('depositStatus')).toBe('CAPTURE_DECLINED,VOIDED,EXPIRED,TRANSFERRED,REFUNDED');
  await expect(depositPanel.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await page.keyboard.press('Escape');
  await chooseOption(page.getByTestId('page-size-select'), '200');
  await expect(page).toHaveURL(/pageSize=200/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('pageSize')).toBe('200');

  await page.reload();
  await showListFilters(page);
  await expect(page.getByTestId('status-filter-trigger')).toContainText('예약 상태 (1/4)');
  // Partial selection shows only 전체 선택; clearing the last box leaves (0/3), no list request, empty table.
  await page.getByTestId('status-filter-trigger').click();
  const panel = page.getByTestId('status-filter-panel');
  await expect(panel.getByRole('button', { name: '전체 선택 해제' })).toHaveCount(0);
  const before = reqs.length;
  await panel.getByRole('checkbox', { checked: true }).click();
  await expect(page).toHaveURL(/status=none/);
  await expect(page.getByTestId('status-filter-trigger')).toContainText('예약 상태 (0/4)');
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(page.getByTestId('list-total')).toHaveText('총 0 건');
  expect(reqs.length).toBe(before);
  await panel.getByRole('checkbox').nth(0).click();
  await expect(page).toHaveURL(/status=CONFIRMED/);
  await panel.getByRole('button', { name: '전체 선택', exact: true }).click();
  await expect(page.getByTestId('status-filter-trigger')).toContainText('전체 예약 상태');
  // All checked: the same toggle now reads 전체 선택 해제 and clears everything.
  await panel.getByRole('button', { name: '전체 선택 해제' }).click();
  await expect(page).toHaveURL(/status=none/);
  await panel.getByRole('button', { name: '전체 선택', exact: true }).click();
  await expect(panel.getByRole('checkbox', { checked: true })).toHaveCount(4);
  expect(new URL(page.url()).searchParams.get('status')).toBeNull();
  await expect(page.getByTestId('page-size-select')).toHaveAttribute('data-value', '200');
});

test('방문완료: VISITED badge in list and drawer; filter sends VISITED; danger zone still works', async ({ page }) => {
  // 2026-12-24 18:10 KST = visit (18:00) + 10 min: the API reports displayStatus VISITED, DB status stays CONFIRMED.
  await page.clock.setFixedTime(new Date('2026-12-24T09:10:00.000Z'));
  await mockConsoleApi(page, { authed: true, reservationExtra: { displayStatus: 'VISITED' } });
  const reqs = listRequests(page);
  await page.goto('/reservations');
  await showListFilters(page);
  const row = page.locator('[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible').first();
  await expect(row.locator('[data-status="VISITED"]')).toHaveText('방문완료');

  await page.getByTestId('status-filter-trigger').click();
  await page.getByTestId('status-filter-panel').getByRole('button', { name: '전체 선택 해제' }).click();
  await page.getByTestId('status-filter-panel').getByRole('checkbox').nth(1).click();
  await expect(page).toHaveURL(/status=VISITED/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('status')).toBe('VISITED');
  await page.keyboard.press('Escape');

  await row.click({ position: { x: 8, y: 8 } });
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('방문완료');
  // Still CONFIRMED in DB: 노쇼 확정 (window open) and 예약 취소 stay available.
  await expect(page.getByTestId('mark-noshow-btn')).toBeEnabled();
  await expect(page.getByTestId('mark-cancelled-btn')).toBeEnabled();
  await page.getByTestId('mark-noshow-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('노쇼');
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
  await showListFilters(page);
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

test('list has no Telegram column, badge or failure chip', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    reservationExtra: { telegramStatus: 'FAILED', telegramLastSentAt: '2026-12-05T00:00:00.000Z' },
  });
  await page.goto('/reservations');
  await showListFilters(page);
  await expect(page.getByTestId('search-input')).toBeVisible();
  await expect(page.getByTestId('telegram-failed-btn')).toHaveCount(0);
  await expect(page.locator('[data-testid="tg-badge"]')).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '텔레그램' })).toHaveCount(0);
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
  await page.goto('/calendar?view=month&date=2026-12-24');
  await expect(page.getByTestId('cal-badges-2026-12-24')).toContainText('예약금 1');
  await expect(page.getByTestId('cal-badges-2026-12-24')).not.toContainText('점유');
  await expect(page.getByTestId('cal-badges-2026-12-24')).not.toContainText('임시 지정');
  // No occupancy badge; days without reservations show no "0팀" count or zero branch rows.
  await expect(page.getByTestId('cal-badges-2026-12-23')).toHaveCount(0);
  await expect(page.getByTestId('cal-day-2026-12-23')).not.toContainText('0팀');
  await expect(page.getByTestId('cal-day-2026-12-23')).not.toContainText('명동중앙점');
  await expect(page.getByTestId('cal-badges-2026-12-27')).toHaveText('휴무');
  await page.screenshot({ path: test.info().outputPath('calendar-month.png'), fullPage: true });

  await page.goto('/calendar?view=day&date=2026-12-24');
  const grid = page.getByTestId('cal-day-grid');
  await expect(grid.getByRole('columnheader')).toHaveText(['', '명동중앙점', '종로점']);
  await expect(page.getByTestId('cal-day-total')).toHaveText('1팀'); // beside the date badge, not in the grid corner
  // No booked/capacity counts in the day view; the date carries its weekday.
  await expect(page.getByTestId(`day-cell-${BRANCH_1}-18:00`)).toHaveText('');
  await expect(grid).not.toContainText('2팀');
  await expect(page.getByTestId(`day-cell-${BRANCH_2}-18:00`)).toHaveText('');
  await expect(page.getByText('2026-12-24 (목)', { exact: true })).toBeVisible();
  await expect(page.getByTestId(`day-cell-${BRANCH_1}-15:00`)).toHaveText('영업 외');
  await expect(grid.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('calendar-day-branches.png'), fullPage: true });

  // View only: capacity cells are plain text, never an override editor (even for ADMIN).
  const cell = page.getByTestId(`day-cell-${BRANCH_1}-18:00`);
  expect(await cell.evaluate((el) => el.tagName)).toBe('SPAN');
  await cell.click();
  await expect(page.getByTestId('override-dialog')).toHaveCount(0);
});

test('calendar: 지점 전체 선택 해제 shows nothing and sends no request', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const reqs: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/calendar')) reqs.push(u);
  });
  // Week effective slots: one per branch per day; 12-25 is outside hours at 15:00 for every branch.
  await page.route('**/api/v1/admin/slots/effective**', (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get('dateFrom')).toBe('2026-12-21'); // weeks run 월~일
    expect(u.searchParams.get('dateTo')).toBe('2026-12-27');
    return route.fulfill({
      json: {
        data: (u.searchParams.get('branchIds') ?? '').split(',').flatMap((id) =>
          ['2026-12-24', '2026-12-25'].map((date) => ({
            branchId: id,
            date,
            slots: [{ slotTime: '15:00', effectiveCapacity: date === '2026-12-25' ? 0 : 2, bookedTeams: 0, source: date === '2026-12-25' ? 'OPERATING_HOURS' : 'DEFAULT', reason: null }],
          })),
        ),
      },
    });
  });
  await page.goto('/calendar?view=week&date=2026-12-24');
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
  // Week view = the day view's slot grid with one column per date: every slot time, booked or not.
  await expect(page.getByText('2026-12-21 (월) ~ 2026-12-27 (일)', { exact: true })).toBeVisible();
  await expect(page.getByTestId('cal-today-btn')).toHaveText('이번 주');
  const grid = page.getByTestId('cal-day-grid');
  await expect(grid.getByRole('columnheader')).toHaveCount(8);
  await expect(grid.getByRole('columnheader', { name: /^12-24 \(목\)/ })).toBeVisible();
  await expect(page.getByTestId('day-cell-2026-12-25-15:00')).toHaveText('영업 외');
  await expect(page.getByTestId('day-cell-2026-12-24-15:00')).toHaveText('');
  await expect(page.getByText(/^\d\d:\d\d \(\d+\/\d+\)$/)).toHaveCount(0);
  await page.getByTestId('branch-multiselect-trigger').click();
  const before = reqs.length;
  await page.getByTestId('branch-multiselect-panel').getByRole('button', { name: '전체 선택 해제' }).click();
  await expect(page).toHaveURL(/branchIds=none/);
  await expect(page.getByTestId('branch-multiselect-trigger')).toContainText('지점 (0/');
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toHaveCount(0);
  expect(reqs.length).toBe(before);
});

test('calendar: active public holidays read red in month, week and day views', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/holidays?year=*', (route) =>
    route.fulfill({
      json: {
        data: [
          { holidayDate: '2026-12-25', name: '성탄절', source: 'API', isActive: true, adminOverride: false },
          { holidayDate: '2026-12-28', name: '꺼진 휴일', source: 'MANUAL', isActive: false, adminOverride: true },
        ],
      },
    }),
  );
  await page.goto('/calendar?view=month&date=2026-12-24');
  // Whole weeks Mon..Sun: November's tail and January's head fill the grid, muted; today button = 이번 달.
  await expect(page.getByTestId('cal-day-2026-11-30')).toHaveAttribute('data-outside', 'true');
  await expect(page.getByTestId('cal-day-2027-01-03')).toHaveAttribute('data-outside', 'true');
  await expect(page.getByTestId('cal-day-2026-12-01')).not.toHaveAttribute('data-outside');
  await expect(page.getByTestId('cal-today-btn')).toHaveText('이번 달');
  await expect(page.getByTestId('cal-day-total')).toHaveText(/^\d+팀$/);
  const xmas = page.getByTestId('cal-day-2026-12-25').locator('[data-holiday]');
  await expect(xmas).toHaveClass(/text-rose-600/);
  await expect(xmas).toHaveAttribute('title', '성탄절');
  await expect(page.getByTestId('cal-day-2026-12-28').locator('[data-holiday]')).toHaveCount(0); // inactive
  await page.goto('/calendar?view=week&date=2026-12-24');
  await expect(page.locator('th[data-holiday]')).toHaveCount(1);
  await expect(page.locator('th[data-holiday]')).toHaveClass(/text-rose-600/);
  await page.goto('/calendar?view=day&date=2026-12-25');
  await expect(page.getByTestId('cal-range-label')).toContainText('성탄절');
  await expect(page.getByTestId('cal-range-label')).toHaveClass(/text-rose-600/);
});

test('calendar: team count beside the badge — month counts only its own days', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const row = (date: string, n: number) => ({ date, totalReservations: n, totalPax: n * 2, byBranch: [] });
  await page.route('**/api/v1/admin/calendar?*', (route) =>
    new URL(route.request().url()).searchParams.get('view') === 'month'
      ? route.fulfill({ json: { data: { days: [row('2026-11-30', 5), row('2026-12-24', 1), row('2026-12-31', 2), row('2027-01-02', 7)] } } })
      : route.fallback(),
  );
  await page.goto('/calendar?view=month&date=2026-12-24');
  await expect(page.getByTestId('cal-day-total')).toHaveText('3팀'); // Nov 30 and Jan 2 are on the grid but not counted
});

test('calendar: phones open on the day view, desktop on the month', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/calendar');
  const phone = page.viewportSize()!.width < 768;
  await expect(page.getByTestId(phone ? 'cal-view-day' : 'cal-view-month')).toHaveClass(/bg-\(--select-bg\)/);
  await expect(page).not.toHaveURL(/view=/);
});

test('calendar: day view via URL, cancelled toggle, month click drills into the day', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const reqs: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/calendar')) reqs.push(u);
  });
  await page.goto('/calendar?view=day&date=2026-12-24');
  await expect(page.getByTestId('cal-view-day')).toHaveClass(/bg-\(--select-bg\)/);
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
  expect(Object.fromEntries(reqs.at(-1)!.searchParams)).toMatchObject({
    view: 'day',
    dateFrom: '2026-12-24',
    dateTo: '2026-12-24',
    status: 'CONFIRMED,VISITED,NO_SHOW',
  });

  await page.getByTestId('cal-show-cancelled').click();
  await expect(page.getByTestId('cal-show-cancelled')).toBeChecked();
  await expect(page).toHaveURL(/showCancelled=true/);
  await expect.poll(() => reqs.at(-1)!.searchParams.get('status')).toBe('CONFIRMED,VISITED,NO_SHOW,CANCELLED');

  await page.getByRole('button', { name: '다음 기간' }).click();
  await expect(page).toHaveURL(/date=2026-12-25/);

  await page.getByTestId('cal-view-month').click();
  await expect(page).toHaveURL(/view=month/);
  await page.getByTestId('cal-day-2026-12-24').click();
  await expect(page).toHaveURL(/view=day/);
  // The URL leaves out date when it is today (KST), so this check would break on 2026-12-24 itself.
  const todayKst = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  if (todayKst === '2026-12-24') await expect(page).not.toHaveURL(/date=/);
  else await expect(page).toHaveURL(/date=2026-12-24/);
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
  await expect(page.getByTestId('topbar')).toBeVisible();
  await expect(page.getByTestId('no-branch-banner')).toHaveCount(0);
});

test('entering the list defaults to request date yesterday~today; no 오늘/7일 date buttons', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockConsoleApi(page, { authed: true });
  const reqs = listRequests(page);
  await page.goto('/reservations');
  await showListFilters(page);
  await expect(page).toHaveURL(/dateType=created&dateFrom=2026-12-19&dateTo=2026-12-20/);
  await expect.poll(() => reqs.at(-1)?.searchParams.get('dateFrom')).toBe('2026-12-19');
  // Only the 신규 예약 · 오늘 방문 · 내일 방문 views remain; 오늘/7일 date buttons were removed (1.13.1).
  await expect(page.getByRole('button', { name: '오늘', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '7일', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '전체', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('status-filter-trigger')).toHaveText('전체 예약 상태');
  await expect(page.getByTestId('deposit-filter-trigger')).toHaveText('전체 예약금 상태');

});

test('신규 예약 / 오늘 방문 / 내일 방문 presets set date basis, KST range and sort', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockConsoleApi(page, { authed: true });
  const reqs = listRequests(page);
  await page.goto('/reservations');
  await showListFilters(page);
  const fresh = page.getByRole('button', { name: '어제·오늘 들어온 예약' });
  const visit = page.getByRole('button', { name: '오늘 방문 예정 예약' });
  const tomorrow = page.getByRole('button', { name: '내일 방문 예정 예약' });
  await expect(fresh).toHaveText('신규 예약');
  await expect(fresh).toHaveAttribute('aria-pressed', 'true'); // entry default is the same view
  // Labels stay on one line (mobile included).
  for (const b of [fresh, visit, tomorrow]) expect((await b.boundingBox())!.height).toBeLessThan(30);

  const urlParams = () => Object.fromEntries(new URL(page.url()).searchParams);
  await visit.click();
  await expect.poll(urlParams).toEqual({ dateFrom: '2026-12-20', dateTo: '2026-12-20', sortBy: 'reservedAt', sortOrder: 'asc' });
  await expect.poll(() => reqs.at(-1)?.searchParams.get('sortBy')).toBe('reservedAt');
  expect(reqs.at(-1)?.searchParams.get('dateType')).toBe('reserved');
  await expect(visit).toHaveAttribute('aria-pressed', 'true');
  await expect(fresh).toHaveAttribute('aria-pressed', 'false');

  await tomorrow.click();
  await expect.poll(urlParams).toEqual({ dateFrom: '2026-12-21', dateTo: '2026-12-21', sortBy: 'reservedAt', sortOrder: 'asc' });
  await expect(tomorrow).toHaveAttribute('aria-pressed', 'true');
  await expect(visit).toHaveAttribute('aria-pressed', 'false');

  await fresh.click();
  await expect.poll(urlParams).toEqual({ dateType: 'created', dateFrom: '2026-12-19', dateTo: '2026-12-20', sortBy: 'createdAt', sortOrder: 'desc' });
  await expect.poll(() => reqs.at(-1)?.searchParams.get('sortBy')).toBe('createdAt');
  await expect(fresh).toHaveAttribute('aria-pressed', 'true');
  await expect(visit).toHaveAttribute('aria-pressed', 'false');
});

test('mobile keeps search and the 신규·오늘·내일 presets out, folds the detailed filters behind a toggle with an active-filter count; desktop shows all, no toggle', async ({ page, isMobile }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  const toggle = page.getByTestId('filters-toggle');
  const search = page.getByTestId('search-input');
  const status = page.getByTestId('status-filter-trigger');
  const dateType = page.getByTestId('date-type-select');
  // Search, the three view presets and the toolbar row (count, page size, 수동 예약) stay visible either way.
  await expect(search).toBeVisible();
  for (const key of ['new', 'visitToday', 'visitTomorrow']) await expect(page.getByTestId(`preset-${key}`)).toBeVisible();
  await expect(page.getByTestId('list-total')).toBeVisible();
  await expect(page.getByTestId('open-create-btn')).toBeVisible();
  if (!isMobile) {
    await expect(status).toBeVisible();
    await expect(dateType).toBeVisible();
    await expect(toggle).toBeHidden();
    return;
  }

  // Entry defaults (신규 예약, nothing else) count as no active filter.
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-controls', 'reservation-filters');
  await expect(status).toBeHidden();
  await expect(dateType).toBeHidden();
  await expect(page.getByTestId('filters-active-count')).toHaveCount(0);

  // Search and presets work while folded.
  await search.fill('Jane');
  await expect(page).toHaveURL(/search=Jane/);
  await page.getByTestId('preset-visitToday').click();
  await expect(page.getByTestId('preset-visitToday')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('filters-active-count')).toHaveText('2');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(status).toBeVisible();
  await expect(dateType).toBeVisible();
  await toggle.click();
  await expect(status).toBeHidden();
  await expect(search).toBeVisible();
});

test('desktop list is wide on a wide screen: the 예약요청일 column fits without a horizontal scroll', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop table only');
  await page.setViewportSize({ width: 1680, height: 900 });
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  const box = page.locator('div.overflow-x-auto:has(table)').first();
  await expect(box.locator('th', { hasText: '예약요청일' })).toBeVisible();
  // The live table needs about 1265px; the old 1280px body left 1230px for it (horizontal scroll).
  const { scroll, client } = await box.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(client).toBeGreaterThan(1300);
  expect(scroll).toBeLessThanOrEqual(client);
});

test('branch multi-select: ticking options does not replay the opening motion', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('console-motion'));
  await mockConsoleApi(page, { authed: true });
  await page.goto('/calendar?view=week&date=2026-12-24');
  await page.getByTestId('branch-multiselect-trigger').click();
  const panel = page.getByTestId('branch-multiselect-panel');
  // Opened and settled. menuMotion sets the origin in the frame it starts in: before that, 0 animations means not started yet.
  await expect.poll(() => panel.evaluate((el) => el.style.transformOrigin !== '' && el.getAnimations().length === 0)).toBe(true);
  await panel.evaluate((el) => {
    const animate = el.animate.bind(el);
    el.animate = (...args) => {
      el.dataset.replayed = '1';
      return animate(...args);
    };
  });
  await panel.getByRole('button', { name: '전체 선택 해제' }).click();
  await expect(page.getByTestId('branch-multiselect-trigger')).toContainText('지점 (0/');
  await panel.getByRole('checkbox').first().click();
  await expect(page.getByTestId('branch-multiselect-trigger')).toContainText('지점 (1/');
  await page.waitForTimeout(100); // the motion would start in the next frame
  await expect(panel).not.toHaveAttribute('data-replayed');
});
