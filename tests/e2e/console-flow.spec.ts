import { expect, test, type Page } from '@playwright/test';

const BRANCH_1 = '11111111-1111-4111-8111-111111111101';
const BRANCH_2 = '11111111-1111-4111-8111-111111111105';
const RES_1 = '33333333-3333-4333-8333-333333333301';
const RES_2 = '33333333-3333-4333-8333-333333333302';

async function mockConsoleApi(page: Page, { authed: startAuthed = false } = {}) {
  let authed = startAuthed;
  let version = 1;
  let status: 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED' = 'CONFIRMED';
  let isRead = false;
  let pax = 4;

  const branches = [
    {
      id: BRANCH_1,
      slug: 'myeongdong-central',
      displayOrder: 1,
      bookingMode: 'ONLINE',
      isNew: false,
      nameI18n: { en: 'Myeongdong Central', ko: '왕비집 명동중앙점' },
      descriptionI18n: {},
      address: 'Seoul',
      googleMapLink: null,
      googleMapEmbedUrl: null,
      maxPax: 38,
      bookingCutoffHours: 6,
      modifyCutoffMinutes: 30,
      cancelCutoffMinutes: 1,
      maxAdvanceDays: 21,
      promoTextI18n: null,
      operatingHours: [],
    },
    {
      id: BRANCH_2,
      slug: 'jongno',
      displayOrder: 5,
      bookingMode: 'ONLINE',
      isNew: false,
      nameI18n: { en: 'Jongno', ko: '왕비집 종로점' },
      descriptionI18n: {},
      address: 'Seoul',
      googleMapLink: null,
      googleMapEmbedUrl: null,
      maxPax: 64,
      bookingCutoffHours: 6,
      modifyCutoffMinutes: 30,
      cancelCutoffMinutes: 1,
      maxAdvanceDays: 21,
      promoTextI18n: null,
      operatingHours: [],
    },
  ];

  const makeReservation = (overrides: Record<string, unknown> = {}) => ({
    id: RES_1,
    reservationCode: 'WBJ-8K3P2M',
    branchId: BRANCH_1,
    branchNameKo: '왕비집 명동중앙점',
    reservedDate: '2026-12-24',
    slotTime: '18:00',
    pax,
    guestName: 'Jane Doe',
    guestEmail: 'jane@example.com',
    guestPhone: '+14155550199',
    guestCountryCode: 'US',
    locale: 'en',
    status,
    depositStatus: 'NA',
    totalAuthorizedAmountUsd: 0,
    depositExpiresAt: null,
    isRead,
    emailBounceStatus: 'NONE',
    telegramStatus: 'SKIPPED',
    telegramLastSentAt: null,
    version,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    notes: 'Window seat',
    internalNotes: 'VIP',
    privateNotes: '',
    transferredFrom: null,
    transferredTo: null,
    payments: [],
    emailLogs: [],
    telegramLogs: [],
    ...overrides,
  });

  await page.route('**/api/v1/public/branches', (route) =>
    route.fulfill({ json: { data: branches } }),
  );

  await page.route('**/api/v1/admin/auth/me', (route) => {
    if (!authed) {
      return route.fulfill({
        status: 401,
        json: { error: { code: 'UNAUTHORIZED', message: 'Login required' } },
      });
    }
    return route.fulfill({
      json: {
        data: {
          id: '22222222-2222-4222-8222-222222222201',
          email: 'owner@wangbijib.com',
          name: '왕비집 관리자',
          role: 'ADMIN',
          approvalStatus: 'APPROVED',
          providers: ['google'],
          branchIds: [BRANCH_1, BRANCH_2],
        },
      },
    });
  });

  await page.route('**/api/v1/admin/auth/google', (route) => {
    authed = true;
    return route.fulfill({
      json: {
        data: {
          id: '22222222-2222-4222-8222-222222222201',
          email: 'owner@wangbijib.com',
          name: '왕비집 관리자',
          role: 'ADMIN',
          approvalStatus: 'APPROVED',
          providers: ['google'],
          branchIds: [BRANCH_1, BRANCH_2],
        },
      },
    });
  });

  await page.route('**/api/v1/admin/auth/logout', (route) => {
    authed = false;
    return route.fulfill({ json: { data: { loggedOut: true } } });
  });

  await page.route('**/api/v1/admin/notifications/counts', (route) =>
    route.fulfill({
      json: {
        data: {
          totalBadgeCount: 0,
          counts: { bouncedEmails: 0, failedTelegram: 0, upcomingVisits: 0, pendingApprovalUsers: 0 },
        },
      },
    }),
  );

  await page.route('**/api/v1/admin/notifications/activity**', (route) =>
    route.fulfill({ json: { data: { unreadCount: 0, items: [] } } }),
  );

  await page.route('**/api/v1/admin/events', (route) =>
    route.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' }),
  );

  await page.route('**/api/v1/admin/reservations**', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({
        status: 201,
        json: { data: makeReservation({ id: RES_2, reservationCode: 'WBJ-MANUAL' }) },
      });
    }
    return route.fulfill({
      json: {
        data: [makeReservation()],
        meta: { page: 1, pageSize: 50, total: 1, totalPages: 1, duplicateCount: 0, bouncedCount: 0 },
      },
    });
  });

  await page.route('**/api/v1/admin/reservations/*', async (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() as { pax?: number };
      if (body.pax) pax = body.pax;
      version += 1;
      return route.fulfill({ json: { data: makeReservation() } });
    }
    const url = route.request().url();
    if (url.endsWith(RES_2)) {
      return route.fulfill({
        json: {
          data: makeReservation({
            id: RES_2,
            reservationCode: 'WBJ-9NEW22',
            branchId: BRANCH_2,
            branchNameKo: '왕비집 종로점',
          }),
        },
      });
    }
    return route.fulfill({ json: { data: makeReservation() } });
  });

  await page.route('**/api/v1/admin/reservations/*/read', (route) => {
    isRead = true;
    return route.fulfill({
      json: { data: { reservationId: RES_1, isRead: true, readAt: '2026-12-05T00:00:00.000Z' } },
    });
  });

  await page.route('**/api/v1/admin/reservations/*/status', async (route) => {
    const body = route.request().postDataJSON() as { status: 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED' };
    status = body.status;
    version += 1;
    return route.fulfill({ json: { data: makeReservation() } });
  });

  await page.route('**/api/v1/admin/reservations/*/transfer', (route) =>
    route.fulfill({
      status: 201,
      json: {
        data: makeReservation({
          id: RES_2,
          reservationCode: 'WBJ-9NEW22',
          branchId: BRANCH_2,
          branchNameKo: '왕비집 종로점',
          transferredFrom: {
            id: RES_1,
            reservationCode: 'WBJ-8K3P2M',
            branchId: BRANCH_1,
            branchNameKo: '왕비집 명동중앙점',
          },
        }),
      },
    }),
  );

  await page.route('**/api/v1/admin/calendar**', (route) => {
    const url = new URL(route.request().url());
    const view = url.searchParams.get('view') ?? 'month';
    if (view === 'month') {
      return route.fulfill({
        json: {
          data: {
            view: 'month',
            dateFrom: '2026-12-01',
            dateTo: '2026-12-31',
            days: [
              {
                date: '2026-12-24',
                totalReservations: 1,
                totalPax: pax,
                byBranch: [
                  {
                    branchId: BRANCH_1,
                    branchNameKo: '왕비집 명동중앙점',
                    confirmedCount: 1,
                    totalPax: pax,
                  },
                ],
              },
            ],
          },
        },
      });
    }
    return route.fulfill({
      json: {
        data: {
          view: 'week',
          dateFrom: '2026-12-24',
          dateTo: '2026-12-30',
          days: [
            {
              date: '2026-12-24',
              totalReservations: 1,
              totalPax: pax,
              slots: [
                {
                  slotTime: '18:00',
                  effectiveCapacity: 2,
                  bookedTeams: 1,
                  reservations: [
                    {
                      id: RES_1,
                      reservationCode: 'WBJ-8K3P2M',
                      branchNameKo: '왕비집 명동중앙점',
                      guestName: 'Jane Doe',
                      pax,
                      status,
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
  });
}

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
  await expect(page).toHaveURL(/\/reservations$/);

  // Open reservation drawer (desktop row or mobile card)
  const trigger = page.locator('[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible');
  await trigger.first().click();
  await expect(page.getByTestId('reservation-drawer')).toBeVisible();

  // Edit reservation
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('확정');

  // Transfer branch
  await page.getByTestId('open-transfer-btn').click();
  await page.getByTestId('transfer-reason-input').fill('고객 요청으로 종로점 이동');
  await page.getByTestId('confirm-transfer-btn').click();
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-9NEW22');

  // Close drawer & switch to Calendar
  await page.getByRole('button', { name: '닫기' }).click();
  await page.getByTestId('nav-calendar').click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByTestId('cal-day-2026-12-24')).toBeVisible();

  // Logout
  await page.getByTestId('logout-btn').click();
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
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('reservation-drawer')).toBeHidden();
  await expect(page).toHaveURL(/\/reservations$/);
});

test('list row pushes /reservations/:id, focus is trapped, ESC closes and keeps list filters', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');

  await page.getByTestId('search-input').fill('Jane');
  await openTrigger(page).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}$`));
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
  await expect(page).toHaveURL(/\/reservations$/);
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
  page.once('dialog', (d) => {
    expect(d.message()).toContain('저장하지 않은 변경 사항');
    void d.dismiss();
  });
  await page.keyboard.press('Escape');
  await expect(drawer).toBeVisible();
  await expect(page.getByTestId('save-edit-btn')).toBeVisible();

  page.once('dialog', (d) => void d.accept());
  await drawer.getByRole('button', { name: '닫기' }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/reservations$/);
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
  await expect(page.getByTestId('mark-cancelled-btn')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeVisible();
  release();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('unknown reservation deep link shows a toast and returns to the list', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const missing = '33333333-3333-4333-8333-333333333399';
  await page.route(`**/api/v1/admin/reservations/${missing}`, (route) =>
    route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'not found' } } }),
  );

  await page.goto(`/reservations/${missing}`);
  await expect(page.getByTestId('toast')).toHaveText('요청한 대상을 찾을 수 없습니다.');
  await expect(page).toHaveURL(/\/reservations$/);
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

  await page.goto('/analytics');
  await page.getByTestId('activity-feed-btn').click();
  await page.getByRole('button', { name: /신규 예약 WBJ-8K3P2M/ }).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
  await page.keyboard.press('Escape');

  // Bell dropdown closes on ESC, then its item opens the other reservation
  await page.getByTestId('notification-bell-btn').click();
  await expect(page.getByText('메일 반송 WBJ-9NEW22')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('메일 반송 WBJ-9NEW22')).toBeHidden();
  await page.getByTestId('notification-bell-btn').click();
  await page.getByText('메일 반송 WBJ-9NEW22').click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_2}$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-9NEW22');
});

test('calendar chip opens /reservations/:id over the calendar and closing returns to it', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/calendar');
  await page.getByTestId('cal-day-2026-12-24').click();
  await page.getByTestId('cal-chip-WBJ-8K3P2M').click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/calendar$/);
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
