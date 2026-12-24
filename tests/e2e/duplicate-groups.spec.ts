import { expect, test } from '@playwright/test';
import { BRANCH_1, mockConsoleApi, RES_1, RES_2 } from './mock-api';
import { showListFilters } from './layout';

const row = (id: string, reservationCode: string, guestEmail: string) => ({
  id,
  reservationCode,
  branchId: BRANCH_1,
  branchNameKo: '왕비집 명동중앙점',
  reservedDate: '2026-12-24',
  slotTime: '18:00',
  pax: 4,
  guestName: 'Jane Doe',
  guestEmail,
  guestPhone: '+14155550101',
  guestCountryCode: 'US',
  status: 'CONFIRMED',
  depositStatus: 'NA',
  totalAuthorizedAmountUsd: 0,
  depositAmountUsd: 0,
  depositCapturedAmountUsd: null,
  depositExpiresAt: null,
  isRead: true,
  isDuplicateSuspect: true,
  emailBounceStatus: 'NONE',
  telegramStatus: 'SENT',
  telegramLastSentAt: null,
  version: 1,
  notes: null,
  internalNotes: null,
  privateNotes: null,
  createdAt: '2026-12-01T00:00:00.000Z',
});

test('duplicate filter opens legacy-style group cards; list view toggle keeps the flat table', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let groupCalls = 0;
  await page.route('**/api/v1/admin/reservations/duplicate-groups**', (route) => {
    groupCalls += 1;
    return route.fulfill({
      json: {
        data: [
          {
            key: RES_1,
            matchedEmails: ['jane@example.com'],
            matchedPhones: [],
            reservations: [
              row(RES_1, 'WBJ-DUP111', 'jane@example.com'),
              row(RES_2, 'WBJ-DUP222', 'JANE@example.com'),
            ],
          },
        ],
      },
    });
  });
  await page.goto('/reservations?duplicatesOnly=true');
  await showListFilters(page);

  const group = page.getByTestId('duplicate-group-0');
  await expect(group).toContainText('그룹 1 · 2건');
  await expect(group).toContainText('이메일 jane@example.com');
  await expect(page.getByTestId('duplicate-row-WBJ-DUP222')).toContainText('JANE@example.com');
  await expect(page.getByTestId('dup-view-groups')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('duplicate-row-WBJ-DUP222').click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_2}\\?duplicatesOnly=true`));
  await page.goBack();

  await page.getByTestId('dup-view-list').click();
  await expect(page).toHaveURL(/dupView=list/);
  await expect(page.getByTestId('duplicate-groups')).toHaveCount(0);
  await expect(page.getByTestId('list-total')).toBeVisible();

  // Turning the chip off clears the view choice too.
  await page.getByTestId('duplicates-only-btn').click();
  await expect(page).not.toHaveURL(/dupView|duplicatesOnly/);
  expect(groupCalls).toBeGreaterThan(0);
});
