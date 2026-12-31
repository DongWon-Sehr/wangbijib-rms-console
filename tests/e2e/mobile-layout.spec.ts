import { expect, test, type Page } from '@playwright/test';
import { clickNav, expectInViewport, expectNoHorizontalOverflow, expectPageScrollLocked, expectScrollsInternally, showListFilters } from './layout';
import { BRANCH_1, mockConsoleApi, RES_1 } from './mock-api';
import { openList } from './select';

// Layout (not behaviour) checks for every overlay on phones; behaviour lives in the other specs.
test.skip(({ isMobile }) => !isMobile, 'mobile layout only');

const PORTRAIT = [360, 375, 390, 412].map((width) => ({ width, height: 780 }));
const LANDSCAPE = { width: 740, height: 360 };

const longItems = Array.from({ length: 20 }, (_, i) => ({
  id: `n-${i}`,
  category: 'bouncedEmails',
  changeType: 'UPDATED',
  actorType: 'GUEST',
  reservationId: RES_1,
  branchNameKo: '왕비집 명동중앙점',
  summary: `반송 메일 ${i + 1} — jane.doe.long.address${i}@example.com 예약 확인 필요`,
  occurredAt: '2026-12-05T10:00:00.000Z',
}));

async function mockLongFeeds(page: Page) {
  await page.route('**/api/v1/admin/notifications/items**', (r) => r.fulfill({ json: { data: { items: longItems } } }));
  await page.route('**/api/v1/admin/notifications/activity**', (r) =>
    r.fulfill({ json: { data: { unreadCount: 0, items: longItems } } }),
  );
}

const AUTHORIZED = {
  pax: 22,
  depositStatus: 'AUTHORIZED',
  totalAuthorizedAmountUsd: 200,
  depositExpiresAt: '2027-01-03T11:20:00.000Z',
  payments: [
    {
      id: '44444444-4444-4444-8444-444444444402',
      provider: 'paypal',
      paymentKind: 'INCREMENTAL',
      currency: 'USD',
      orderId: 'ORDER-2',
      authorizationId: 'AUTH-2',
      authorizedAmountUsd: 200,
      status: 'AUTHORIZED',
      authorizedAt: '2026-12-05T00:00:00.000Z',
      expiresAt: '2027-01-03T11:20:00.000Z',
    },
  ],
};

for (const size of [...PORTRAIT, LANDSCAPE]) {
  test(`header popups fit and scroll inside at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockConsoleApi(page, { authed: true });
    await mockLongFeeds(page);
    await page.goto('/reservations');

    for (const [btn, panel] of [
      ['notification-bell-btn', 'notification-panel'],
      ['activity-feed-btn', 'activity-panel'],
    ] as const) {
      await page.getByTestId(btn).click();
      const el = page.getByTestId(panel);
      await expect(el).toContainText('address19@example.com'); // last of 20 items
      await expectInViewport(page, el);
      await expectScrollsInternally(el);
      // Narrow panel covers the page: the page behind is locked; wide dropdown leaves it alone.
      await expectPageScrollLocked(page, size.width < 640);
      await page.screenshot({ path: test.info().outputPath(`${panel}-${size.width}x${size.height}.png`) });
      await page.keyboard.press('Escape');
      await expect(el).toBeHidden();
      await expectPageScrollLocked(page, false);
    }

    // Tapping outside closes it too.
    await page.getByTestId('notification-bell-btn').click();
    await page.mouse.click(size.width / 2, size.height - 4);
    await expect(page.getByTestId('notification-panel')).toBeHidden();
  });
}

for (const size of [{ width: 360, height: 780 }, LANDSCAPE]) {
  const label = `${size.width}x${size.height}`;
  const short = size.height < 500;

  test(`reservation dialogs fit at ${label}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.clock.setFixedTime(new Date('2026-12-23T03:00:00.000Z'));
    await mockConsoleApi(page, { authed: true, reservationExtra: AUTHORIZED });
    await page.route('**/api/v1/admin/mail-templates**', (r) => r.fulfill({ json: { data: [] } }));

    await page.goto('/reservations');
    await page.getByTestId('open-create-btn').click();
    const create = page.getByTestId('create-reservation-modal').locator('> div');
    await expectInViewport(page, create);
    await expectPageScrollLocked(page);
    if (short) await expectScrollsInternally(create);
    await page.keyboard.press('Escape');
    await expectPageScrollLocked(page, false);

    await page.goto(`/reservations/${RES_1}`);
    const drawer = page.getByTestId('reservation-drawer').locator('> div');
    await expect(drawer).toContainText('WBJ-8K3P2M');
    await expectInViewport(page, drawer);
    await expectScrollsInternally(drawer);
    await expectPageScrollLocked(page);

    await page.getByTestId('mark-cancelled-btn').click();
    const status = page.getByTestId('deposit-status-dialog');
    await expectInViewport(page, status);
    if (short) await expectScrollsInternally(status);
    await page.screenshot({ path: test.info().outputPath(`deposit-status-${label}.png`) });
    await page.keyboard.press('Escape');

    for (const [btn, dialog] of [
      ['deposit-void-btn', 'deposit-void-dialog'],
      ['deposit-refund-btn', 'deposit-refund-dialog'],
      ['open-template-btn', 'send-template-dialog'],
    ] as const) {
      const trigger = page.getByTestId(btn);
      if (!(await trigger.isVisible())) continue; // refund only exists for captured deposits
      await trigger.click();
      await expectInViewport(page, page.getByTestId(dialog));
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(dialog)).toBeHidden();
    }
    // Drawer still open, so the page stays locked until it closes.
    await expectPageScrollLocked(page);
  });

  test(`settings and log dialogs fit at ${label}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockConsoleApi(page, { authed: true });
    const PENDING = '22222222-2222-4222-8222-222222222202';
    await page.route('**/api/v1/admin/branches', (r) =>
      r.fulfill({ json: { data: [{ id: BRANCH_1, slug: 'myeongdong-central', nameI18n: { ko: '왕비집 명동중앙점', en: 'Myeongdong' }, operatingHours: [] }] } }),
    );
    await page.route('**/api/v1/admin/users**', (r) =>
      r.fulfill({
        json: {
          data: [
            { id: PENDING, email: null, name: '카카오 신청자', role: 'VIEWER', approvalStatus: 'PENDING', branchIds: [], createdAt: '2026-12-04T00:00:00.000Z' },
          ],
        },
      }),
    );
    await page.route('**/api/v1/admin/slots/defaults**', (r) =>
      r.fulfill({ json: { data: [{ slotTime: '12:00', capacity: 1 }, { slotTime: '18:00', capacity: 2 }] } }),
    );
    await page.route('**/api/v1/admin/slots/overrides**', (r) => r.fulfill({ json: { data: [] } }));
    await page.route('**/api/v1/admin/holidays**', (r) => r.fulfill({ json: { data: [] } }));
    await page.route('**/api/v1/admin/activity-logs**', (r) =>
      r.fulfill({
        json: {
          data: [
            {
              id: 'log-1',
              createdAt: '2026-12-24T10:15:00.000Z',
              actorType: 'ADMIN',
              actorEmail: 'manager@wangbijib.com',
              actorName: '김매니저',
              ip: '203.0.113.10',
              action: 'RESERVATION_UPDATE',
              targetType: 'RESERVATION',
              targetId: RES_1,
              targetSummary: 'WBJ-8K3P2M / Jane Doe',
              changesJson: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`field${i}`, { before: i, after: i + 1 }])),
              details: 'x'.repeat(400),
              status: 'SUCCESS',
            },
          ],
          meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
      }),
    );

    await page.goto('/settings?tab=users&status=PENDING');
    await page.getByTestId(`user-actions-${PENDING}`).click();
    await page.getByRole('menu').getByTestId(`approve-${PENDING}`).click();
    const access = page.getByTestId('user-access-dialog');
    await expectInViewport(page, access);
    if (short) await expectScrollsInternally(access);
    await page.screenshot({ path: test.info().outputPath(`user-access-${label}.png`) });
    await page.keyboard.press('Escape');

    await page.goto(`/settings?tab=slots&branchId=${BRANCH_1}`);
    await page.getByTestId('open-batch-override-btn').click();
    const override = page.getByTestId('override-dialog');
    await expectInViewport(page, override);
    if (short) await expectScrollsInternally(override);
    await page.keyboard.press('Escape');

    await page.goto('/activity-logs');
    await page.getByTestId('log-row-log-1').locator('td').nth(2).click();
    const detail = page.getByTestId('log-detail');
    await expectInViewport(page, detail);
    await expectScrollsInternally(detail);
    await expectPageScrollLocked(page);
  });
}

test('toast and branch picker stay on screen at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockConsoleApi(page, { authed: true });
  const missing = '33333333-3333-4333-8333-333333333399';
  await page.route(`**/api/v1/admin/reservations/${missing}`, (r) =>
    r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'not found' } } }),
  );
  await page.goto(`/reservations/${missing}`);
  await expectInViewport(page, page.getByTestId('toast'));

  await page.goto('/stats/reservations');
  await page.getByTestId('branch-multiselect-trigger').click();
  const panel = page.getByTestId('branch-multiselect-panel');
  await panel.scrollIntoViewIfNeeded();
  await expectInViewport(page, panel);
});

for (const role of ['ADMIN', 'MANAGER'] as const) {
  test(`정산 is PC only: the drawer entry opens a notice and no settlement request is sent (${role})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await mockConsoleApi(page, { authed: true, role });
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/admin/settlements')) sent.push(r.url());
    });
    await page.goto('/reservations');
    await clickNav(page, 'nav-settlements');
    const notice = page.getByTestId('settlements-pc-only');
    await expect(notice).toContainText('정산은 PC에서만 볼 수 있습니다. PC로 접속해 주세요.');
    for (const id of ['settlement-board', 'period-picker', 'settlements-totals', 'settlements-rows']) await expect(page.getByTestId(id)).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('pc-only.png') });
    await page.waitForLoadState('networkidle');
    expect(sent).toEqual([]);
    await notice.getByRole('link', { name: '예약 목록' }).click();
    await expect(page).toHaveURL(/\/reservations(\?|$)/); // the list adds its default filter
  });
}

test('no page scrolls sideways at 360px (selects, date inputs, filters)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockConsoleApi(page, { authed: true });
  for (const path of ['/reservations', '/calendar', '/stats/reservations', '/settlements', '/settings', '/settings?tab=slots', '/settings?tab=users', '/activity-logs']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    if (path === '/reservations') await showListFilters(page);
    await expectNoHorizontalOverflow(page);
  }
});

test('select dropdowns stay on screen: filter bar, create modal, long list in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await showListFilters(page);
  for (const id of ['status-filter', 'deposit-filter']) {
    await page.getByTestId(`${id}-trigger`).scrollIntoViewIfNeeded();
    await page.getByTestId(`${id}-trigger`).click();
    await expectInViewport(page, page.getByTestId(`${id}-panel`));
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(`${id}-panel`)).toHaveCount(0);
  }
  for (const id of ['page-size-select']) {
    const trigger = page.getByTestId(id);
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    await expectInViewport(page, openList(trigger));
    await page.keyboard.press('Escape');
    await expect(openList(trigger)).toHaveCount(0);
  }

  await page.getByTestId('open-create-btn').click();
  const branch = page.getByTestId('create-branch-select');
  await branch.scrollIntoViewIfNeeded();
  await branch.click();
  await expectInViewport(page, openList(branch));
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('create-reservation-modal')).toBeVisible();

  await page.setViewportSize(LANDSCAPE);
  await page.goto('/activity-logs');
  const target = page.getByTestId('logs-target-filter');
  await target.click();
  await expectInViewport(page, openList(target));
  await expectScrollsInternally(openList(target));
});

for (const size of [...PORTRAIT, { width: 345, height: 780 }]) {
  test(`list toolbar labels stay on one line at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    for (const id of ['read-all-btn', 'list-total', 'open-create-btn']) {
      const el = page.getByTestId(id);
      await expect(el).toBeVisible();
      // Lines of text only (the + icon sits at its own height): a wrapped label has tops more than 4px apart.
      const lines = await el.evaluate((e) => {
        const tops: number[] = [];
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const r = document.createRange();
          r.selectNodeContents(n);
          for (const c of r.getClientRects()) if (c.width > 0) tops.push(c.top);
        }
        tops.sort((x, y) => x - y);
        return tops.filter((t, i) => i === 0 || t - tops[i - 1]! > 4).length;
      });
      expect(lines, id).toBe(1);
      await expectInViewport(page, el);
    }
    await expectNoHorizontalOverflow(page);
  });
}
