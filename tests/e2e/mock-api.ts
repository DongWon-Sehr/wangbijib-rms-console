import type { Page } from '@playwright/test';

export const BRANCH_1 = '11111111-1111-4111-8111-111111111101';
export const BRANCH_2 = '11111111-1111-4111-8111-111111111105';
export const RES_1 = '33333333-3333-4333-8333-333333333301';
export const RES_2 = '33333333-3333-4333-8333-333333333302';

export const ANALYTICS_OVERVIEW = {
  period: { dateFrom: '2026-11-06', dateTo: '2026-12-05', groupBy: 'day' },
  summary: {
    totalReservations: 1420,
    totalPax: 5180,
    bookedTeams: 1242,
    confirmedCount: 1180,
    noShowCount: 62,
    cancelledCount: 178,
    noShowRate: null,
    cancelRate: 0.125,
    depositCapturedUsd: 400,
    depositNetSettlementUsd: 384.5,
  },
  byBranch: [
    { branchId: BRANCH_2, branchNameKo: '왕비집 종로점', bookedTeams: 310, noShowRate: 0.042, depositCapturedUsd: 200, depositNetSettlementUsd: 192.25 },
  ],
  bySlotTime: [{ slotTime: '18:00', bookedTeams: 245 }],
  byCountry: [
    { countryCode: 'US', reservations: 380, pax: 1420, share: 0.268, cancelledCount: 38, visitedCount: 300, cancelRate: 0.1, visitedRate: 0.789 },
    { countryCode: 'UNKNOWN', reservations: 45, pax: 150, share: 0.032, cancelledCount: 0, visitedCount: 0, cancelRate: 0, visitedRate: null },
  ],
  trend: [
    { bucket: '2026-12-04', reservations: 48, pax: 176, confirmed: 41, noShow: 2, cancelled: 5 },
    { bucket: '2026-12-05', reservations: 24, pax: 80, confirmed: 20, noShow: 0, cancelled: 4 },
  ],
};

/** Server default deposit tiers (2026.12.26): 5–8 $50, 9–19 $100, then +$100 per 10 guests up to 79. */
export const DEFAULT_DEPOSIT_TIERS = [
  { minPax: 5, maxPax: 8, amountUsd: 50 },
  { minPax: 9, maxPax: 19, amountUsd: 100 },
  ...[2, 3, 4, 5, 6, 7].map((k) => ({ minPax: k * 10, maxPax: k * 10 + 9, amountUsd: k * 100 })),
];

export async function mockConsoleApi(
  page: Page,
  { authed: startAuthed = false, role = 'ADMIN' as 'ADMIN' | 'MANAGER' | 'VIEWER', branchIds = [BRANCH_1, BRANCH_2], reservationExtra = {} as Record<string, unknown>, isSuperAdmin = false } = {},
) {
  let authed = startAuthed;
  // Test mode (PUT/DELETE /admin/auth/test-mode): effective role/branches change, real* stay the account's.
  let test: { role: 'VIEWER' | 'MANAGER' | 'ADMIN' | 'SUPER_ADMIN'; branchIds: string[] } | null = null;
  const me = () => ({
    id: '22222222-2222-4222-8222-222222222201',
    email: 'owner@wangbijib.com',
    name: '왕비집 관리자',
    role: test ? (test.role === 'SUPER_ADMIN' ? 'ADMIN' : test.role) : role,
    approvalStatus: 'APPROVED',
    providers: ['google'],
    branchIds: test && (test.role === 'VIEWER' || test.role === 'MANAGER') ? test.branchIds : branchIds,
    isSuperAdmin: test ? test.role === 'SUPER_ADMIN' : isSuperAdmin,
    testRole: test?.role ?? null,
    realRole: role,
    realIsSuperAdmin: isSuperAdmin,
  });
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
    pendingPaxChange: null,
    payments: [],
    depositJobs: [],
    lastEmailSentAt: null,
    lastTelegramSentAt: null,
    branchTelegramChannelUnset: false,
    emailLogs: [],
    telegramLogs: [],
    ...reservationExtra,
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
        data: me(),
      },
    });
  });

  await page.route('**/api/v1/admin/auth/google', (route) => {
    authed = true;
    return route.fulfill({
      json: {
        data: me(),
      },
    });
  });

  await page.route('**/api/v1/admin/auth/test-mode', (route) => {
    if (!isSuperAdmin) return route.fulfill({ status: 403, json: { error: { code: 'FORBIDDEN_SUPER_ADMIN_ONLY', message: 'Super admin only.' } } });
    test = route.request().method() === 'PUT' ? route.request().postDataJSON() : null;
    return route.fulfill({ json: { data: me() } });
  });

  await page.route('**/api/v1/admin/auth/logout', (route) => {
    authed = false;
    test = null;
    return route.fulfill({ json: { data: { loggedOut: true } } });
  });

  await page.route('**/api/v1/admin/notifications/counts', (route) =>
    route.fulfill({
      json: {
        data: {
          totalBadgeCount: 0,
          counts: { bouncedEmails: 0, failedTelegram: 0, unpaidDeposits: 0, pendingApprovalUsers: 0 },
        },
      },
    }),
  );

  await page.route('**/api/v1/admin/notifications/activity**', (route) =>
    route.fulfill({ json: { data: { unreadCount: 0, items: [] } } }),
  );

  // Push off unless a test overrides it (no VAPID key on the server).
  await page.route('**/api/v1/admin/push/config', (route) => route.fulfill({ json: { data: { publicKey: null } } }));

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

  await page.route('**/api/v1/admin/reservations/read-all**', (route) => {
    isRead = true;
    return route.fulfill({ json: { data: { markedCount: 1 } } });
  });

  await page.route('**/api/v1/admin/reservations/*/status', async (route) => {
    const body = route.request().postDataJSON() as { status: 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED' };
    status = body.status;
    delete reservationExtra.displayStatus; // API derives VISITED only from CONFIRMED; rows without it fall back to status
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

  // Global booking rules (all branches) and the deposit provider whose limit they follow; tests override as needed.
  await page.route('**/api/v1/public/booking-policy', (route) =>
    route.fulfill({ json: { data: { bookingCutoffHours: 6, modifyCutoffMinutes: 30, cancelCutoffMinutes: 1, maxAdvanceDays: 21, depositTiers: DEFAULT_DEPOSIT_TIERS } } }),
  );
  await page.route('**/api/v1/admin/booking-policy', (route) => route.fulfill({ json: { data: route.request().postDataJSON() } }));
  await page.route('**/api/v1/admin/payment-providers', (route) =>
    route.fulfill({
      json: {
        data: [
          { code: 'paypal', configured: true, enabled: false, checkedAt: null },
          { code: 'stripe', configured: true, enabled: true, checkedAt: null },
        ],
      },
    }),
  );

  await page.route('**/api/v1/admin/slots/effective**', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/admin/mail-templates', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/admin/system-mail-templates', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/admin/mail-template-presets', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/admin/emails/bounced**', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/admin/analytics/overview**', (route) => route.fulfill({ json: { data: ANALYTICS_OVERVIEW } }));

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
              // api returns every day x branch: an empty open day and a closed day (slotCapacity 0).
              ...(['2026-12-23', '2026-12-27'] as const).map((date) => ({
                date,
                totalReservations: 0,
                totalPax: 0,
                byBranch: [
                  {
                    branchId: BRANCH_1,
                    branchNameKo: '왕비집 명동중앙점',
                    confirmedCount: 0,
                    totalPax: 0,
                    authorizedDepositCount: 0,
                    bookedTeams: 0,
                    slotCapacity: date === '2026-12-23' ? 40 : 0,
                    hasSlotOverride: false,
                  },
                ],
              })),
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
                    authorizedDepositCount: 1,
                    bookedTeams: 1,
                    slotCapacity: 40,
                    hasSlotOverride: true,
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
                      branchId: BRANCH_1,
                      branchNameKo: '왕비집 명동중앙점',
                      guestName: 'Jane Doe',
                      pax,
                      status,
                      transferRequestedAt: reservationExtra.transferRequestedAt,
                      transferRequestedBranchNameKo: reservationExtra.transferRequestedBranchNameKo,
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
