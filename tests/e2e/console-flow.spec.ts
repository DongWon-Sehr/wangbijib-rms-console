import { clickMy, clickNav, showListFilters } from './layout';
import { expect, test, type Page } from '@playwright/test';
import { answerConfirm } from './confirm';
import { BRANCH_1, BRANCH_2, mockConsoleApi, RES_1, RES_2 } from './mock-api';

test('admin login callback -> reservations list -> drawer edit/transfer -> calendar -> logout', async ({
  page,
}) => {
  await mockConsoleApi(page);

  // Unauthenticated redirect to /login
  await page.goto('/reservations');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('login-google-btn')).toBeVisible();
  await expect(page.getByTestId('login-kakao-btn')).toBeVisible();

  // Complete OAuth callback
  await page.goto('/auth/google/callback?code=ok&state=valid-state');
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);

  // Open reservation drawer (desktop row or mobile card)
  const trigger = page.locator('[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible');
  await trigger.first().click({ position: { x: 8, y: 8 } }); // the row centre can land on the email copy button
  await expect(page.getByTestId('reservation-drawer')).toBeVisible();

  // Edit reservation
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('reservation-drawer').getByLabel('내부 메모').fill('flow memo'); // 저장 needs a change
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('확정');

  // Transfer branch
  await page.getByTestId('open-transfer-btn').click();
  await page.getByTestId('transfer-reason-input').fill('고객 요청으로 종로점 이동');
  await page.getByTestId('confirm-transfer-btn').click();
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-9NEW22');

  // Close drawer & switch to Calendar
  await page.getByRole('button', { name: '닫기' }).click();
  await clickNav(page, 'nav-calendar');
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId('cal-view-month')).toBeVisible(); // default view differs by device (phones: day)

  // Logout asks first: cancel stays, confirm logs out
  await clickMy(page, 'logout-btn');
  await expect(page.getByTestId('logout-confirm-dialog')).toBeVisible();
  await page.getByTestId('logout-confirm-dialog').getByRole('button', { name: '취소' }).click();
  await expect(page.getByTestId('logout-confirm-dialog')).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
  await clickMy(page, 'logout-btn');
  await page.getByTestId('logout-confirm-btn').click();
  await expect(page).toHaveURL(/\/login$/);
});

// ---------- Modal ESC / focus / deep link (PR feat/console-modal-esc-deeplink) ----------

const openTrigger = (page: Page) =>
  page.locator('[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible').first();

test('unauthenticated deep link -> login -> returns to the reservation drawer', async ({ page }) => {
  await mockConsoleApi(page);

  await page.goto(`/reservations/${RES_1}`);
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/auth/google/callback?code=ok&state=valid-state');
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}(\\?[^/]*)?$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('reservation-drawer')).toBeHidden();
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
});

test('Google callback leaves with a fresh page: styles a Google-page extension injected into the callback do not stay', async ({ page }) => {
  // Stand-in for "Dark Theme for Google": its URL globs (*://accounts.google.*/*) match the real callback query.
  await page.addInitScript(() => {
    if (!location.href.includes('://accounts.google.')) return;
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.classList.add('dark');
      const style = document.createElement('style');
      style.textContent = 'html, body, .bg-white { background: rgb(29, 30, 31) !important; }';
      document.head.appendChild(style);
    });
  });
  await mockConsoleApi(page);
  await page.goto('/settings/branches');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(
    '/auth/google/callback?state=valid-state&iss=https://accounts.google.com&code=ok&scope=email+profile+https://www.googleapis.com/auth/userinfo.email+openid&authuser=0&prompt=none',
  );
  await expect(page).toHaveURL(/\/settings\/branches$/);
  await expect(page.getByTestId('settings-page')).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(242, 242, 247)'); // systemGroupedBackground
  // The one-time code is gone and Back does not return to the callback.
  await page.goBack();
  await expect(page).not.toHaveURL(/callback/);
});

test('list row pushes /reservations/:id, focus is trapped, ESC closes and keeps list filters', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await showListFilters(page);

  await page.getByTestId('search-input').fill('Jane');
  await expect(page).toHaveURL(/\/reservations\?([^/]*&)?search=Jane$/);
  await openTrigger(page).click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}\\?([^/]*&)?search=Jane$`));
  const drawer = page.getByTestId('reservation-drawer');
  await expect(drawer).toContainText('WBJ-8K3P2M');

  // Initial focus on the close button, Tab stays inside the drawer
  await expect(drawer.getByRole('button', { name: '닫기' })).toBeFocused();
  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  expect(await drawer.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Shift+Tab');
  expect(await drawer.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  // Backdrop click does not close (legacy behaviour)
  await page.mouse.click(5, 300);
  await expect(drawer).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/reservations\?([^/]*&)?search=Jane$/);
  await expect(page.getByTestId('search-input')).toHaveValue('Jane');

  // Browser back re-opens, forward closes
  await page.goBack();
  await expect(drawer).toBeVisible();
});

test('ESC closes the transfer sub-form first, asks before discarding a dirty edit', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/reservations/${RES_1}`);
  const drawer = page.getByTestId('reservation-drawer');
  await expect(drawer).toContainText('WBJ-8K3P2M');

  await page.getByTestId('open-transfer-btn').click();
  await expect(page.getByTestId('confirm-transfer-btn')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-transfer-btn')).toBeHidden();
  await expect(drawer).toBeVisible();

  // Clean edit form closes without asking
  await page.getByTestId('open-edit-btn').click();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // Dirty edit form asks; dismiss keeps it open, accept closes
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  await drawer.locator('input[type="number"]').fill('6');
  await page.keyboard.press('Escape');
  await answerConfirm(page, false, '저장하지 않은 변경 사항');
  await expect(drawer).toBeVisible();
  await expect(page.getByTestId('save-edit-btn')).toBeVisible();

  await drawer.getByRole('button', { name: '닫기' }).click();
  await answerConfirm(page, true);
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
});

test('ESC is ignored while a drawer request is in flight', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/api/v1/admin/reservations/*/status', async (route) => {
    await gate;
    await route.fallback();
  });

  await page.goto(`/reservations/${RES_1}`);
  const drawer = page.getByTestId('reservation-drawer');
  await page.getByTestId('mark-cancelled-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('confirm-status-submit')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-status-dialog')).toBeVisible();
  await expect(drawer).toBeVisible();
  release();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  await expect(page.getByTestId('confirm-status-dialog')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('status changes need confirmation (danger zone); ADMIN can restore a cancelled reservation with a reason', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const bodies: Array<Record<string, unknown>> = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().endsWith('/status')) bodies.push(r.postDataJSON());
  });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('danger-zone')).toContainText('변경 즉시 저장되고 알림이 발송됩니다.');

  // Closing the dialog sends nothing
  await page.getByTestId('mark-cancelled-btn').click();
  await expect(page.getByTestId('confirm-status-effect')).toContainText('취소 메일');
  await page.getByTestId('confirm-status-dialog').getByRole('button', { name: '닫기' }).first().click();
  await expect(page.getByTestId('confirm-status-dialog')).toBeHidden();
  expect(bodies).toHaveLength(0);

  await page.getByTestId('status-reason-input').fill('Guest called');
  await page.getByTestId('mark-cancelled-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  expect(bodies[0]).toMatchObject({ status: 'CANCELLED', reason: 'Guest called' });

  // Restore needs a reason before the confirm button enables
  await page.getByTestId('restore-cancelled-btn').click();
  await expect(page.getByTestId('confirm-status-effect')).toContainText('예약 확정 메일');
  await expect(page.getByTestId('confirm-status-submit')).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByTestId('status-reason-input').fill('Cancelled by mistake');
  await page.getByTestId('restore-cancelled-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('확정');
  expect(bodies[1]).toMatchObject({ status: 'CONFIRMED', reason: 'Cancelled by mistake' });
});

test('danger zone: a failed status change keeps the dialog open with the error; success closes it and shows the notice in view', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let failNext = true;
  await page.route('**/api/v1/admin/reservations/*/status', (route) => {
    if (!failNext) return route.fallback();
    failNext = false;
    return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'boom' } } });
  });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('mark-cancelled-btn').click();
  const dialog = page.getByTestId('confirm-status-dialog');
  await page.getByTestId('confirm-status-submit').click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('drawer-status-badge')).not.toHaveText('취소');

  await page.getByTestId('confirm-status-submit').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  await expect(page.getByTestId('drawer-notice')).toHaveText('예약을 취소했습니다.');
  await expect(page.getByTestId('drawer-notice')).toBeInViewport();
});

test('MANAGER sees no cancelled-restore button', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', reservationExtra: { status: 'CANCELLED' } });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  await expect(page.getByTestId('restore-cancelled-btn')).toHaveCount(0);
});

test('unknown reservation deep link shows a toast and returns to the list', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const missing = '33333333-3333-4333-8333-333333333399';
  await page.route(`**/api/v1/admin/reservations/${missing}`, (route) =>
    route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'not found' } } }),
  );

  await page.goto(`/reservations/${missing}`);
  await expect(page.getByTestId('toast')).toHaveText('요청한 대상을 찾을 수 없습니다.');
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
  await expect(page.getByTestId('reservation-drawer')).toBeHidden();
});

test('bell and activity feed items open the specific reservation', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/notifications/activity**', (route) =>
    route.fulfill({
      json: {
        data: {
          unreadCount: 0,
          items: [
            {
              id: 'a1',
              type: 'RESERVATION_CREATED',
              reservationId: RES_1,
              branchId: BRANCH_1,
              branchNameKo: '왕비집 명동중앙점',
              summary: '신규 예약 WBJ-8K3P2M',
              occurredAt: '2026-12-05T09:00:00.000Z',
            },
          ],
        },
      },
    }),
  );
  await page.route('**/api/v1/admin/notifications/items**', (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              id: 'n1',
              category: 'bouncedEmails',
              reservationId: RES_2,
              branchId: BRANCH_2,
              branchNameKo: '왕비집 종로점',
              summary: '메일 반송 WBJ-9NEW22',
              occurredAt: '2026-12-05T09:00:00.000Z',
            },
          ],
        },
      },
    }),
  );

  await page.goto('/stats/reservations');
  await page.getByTestId('activity-feed-btn').click();
  await page.getByTestId('activity-panel').getByText('신규 예약 WBJ-8K3P2M').click(); // the item, not its ✕
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}(\\?[^/]*)?$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
  await page.keyboard.press('Escape');

  // Bell dropdown closes on ESC, then its item opens the other reservation
  await page.getByTestId('notification-bell-btn').click();
  await expect(page.getByText('메일 반송 WBJ-9NEW22')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('메일 반송 WBJ-9NEW22')).toBeHidden();
  await page.getByTestId('notification-bell-btn').click();
  await page.getByText('메일 반송 WBJ-9NEW22').click();
  // Opened over the list, so it keeps the list query.
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_2}\\?.*dateFrom=`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-9NEW22');
});

test('calendar chip opens /reservations/:id over the calendar and closing returns to it', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/calendar?view=month&date=2026-12-24');
  await page.getByTestId('cal-day-2026-12-24').click();
  await page.getByTestId('cal-chip-WBJ-8K3P2M').click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}(\\?[^/]*)?$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/calendar\?view=day(&date=2026-12-24)?$/); // date= is left out when it is today
  // week view (state) survived because the calendar stayed mounted behind the drawer
  await expect(page.getByTestId('cal-chip-WBJ-8K3P2M')).toBeVisible();
});

test('create reservation modal closes on ESC and restores focus', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  const modal = page.getByTestId('create-reservation-modal');
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('button', { name: '닫기' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(page.getByTestId('open-create-btn')).toBeFocused();
});

test('/logs redirects to /activity-logs', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/activity-logs**', (route) =>
    route.fulfill({ json: { data: [], meta: { page: 1, total: 0, totalPages: 1 } } }),
  );
  await page.goto('/logs');
  await expect(page).toHaveURL(/\/activity-logs$/);
  await expect(page.getByTestId('nav-logs')).toHaveAttribute('href', '/activity-logs');
});

test('login page shows the app logo and marks the last used sign-in method on this device', async ({ page, context }) => {
  await mockConsoleApi(page);
  await page.goto('/login');
  await expect(page.getByTestId('login-logo')).toBeVisible();
  await expect(page.getByTestId('login-last-used')).toHaveCount(0); // first visit: nothing to mark

  await page.goto('/auth/google/callback?code=ok&state=valid-state');
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);

  // Next visit on the same device (signed out): the Google button carries 최근 사용.
  const again = await context.newPage();
  await mockConsoleApi(again);
  await again.goto('/login');
  await expect(again.getByTestId('login-google-btn').getByTestId('login-last-used')).toHaveText('최근 사용');
  await expect(again.getByTestId('login-kakao-btn').getByTestId('login-last-used')).toHaveCount(0);
});
