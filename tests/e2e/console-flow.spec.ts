import { expect, test, type Page } from '@playwright/test';

const BRANCH_1 = '11111111-1111-4111-8111-111111111101';
const BRANCH_2 = '11111111-1111-4111-8111-111111111105';
const RES_1 = '33333333-3333-4333-8333-333333333301';
const RES_2 = '33333333-3333-4333-8333-333333333302';

async function mockConsoleApi(page: Page) {
  let authed = false;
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
