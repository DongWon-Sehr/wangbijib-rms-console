import { expect, test, type Page } from '@playwright/test';
import { answerConfirm } from './confirm';
import { expectInViewport } from './layout';
import { BRANCH_1, BRANCH_2, mockConsoleApi, RES_1 } from './mock-api';
import { chooseOption, openList } from './select';

const SLOTS = [
  { slotTime: '17:00', effectiveCapacity: 2, bookedTeams: 2, source: 'DEFAULT' },
  { slotTime: '18:00', effectiveCapacity: 2, bookedTeams: 1, source: 'DEFAULT' },
  { slotTime: '19:00', effectiveCapacity: 0, bookedTeams: 0, source: 'OPERATING_HOURS' },
];

async function mockSlots(page: Page) {
  await page.route('**/api/v1/admin/slots/effective**', (route) => {
    const u = new URL(route.request().url());
    const branchId = u.searchParams.get('branchId')!;
    const date = u.searchParams.get('dateFrom')!;
    return route.fulfill({ json: { data: [{ branchId, date, slots: SLOTS }] } });
  });
}

const drawer = (page: Page) => page.getByTestId('reservation-drawer');

test('VERSION_CONFLICT shows the reload banner; reload refetches the detail', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let gets = 0;
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, (route) => {
    if (route.request().method() === 'PATCH') {
      return route.fulfill({ status: 409, json: { error: { code: 'VERSION_CONFLICT', message: 'v' } } });
    }
    gets += 1;
    return route.fallback();
  });
  await page.goto(`/reservations/${RES_1}`);
  await expect(drawer(page)).toContainText('WBJ-8K3P2M');
  await page.getByTestId('open-edit-btn').click();
  await drawer(page).getByLabel('내부 메모').fill('conflicting edit'); // 저장 needs a change
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('version-conflict-banner')).toContainText('다른 담당자 또는 고객이 예약을 먼저 수정했습니다');
  const before = gets;
  await page.getByTestId('version-conflict-reload').click();
  await expect(page.getByTestId('version-conflict-banner')).toBeHidden();
  await expect.poll(() => gets).toBeGreaterThan(before);
});

test('edit form: slot dropdown with remaining seats, full slot only with overbooking, English name rule', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSlots(page);
  let patchBody: Record<string, unknown> | undefined;
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, (route) => {
    if (route.request().method() === 'PATCH') patchBody = route.request().postDataJSON();
    return route.fallback();
  });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  const slot = page.getByTestId('edit-slot-select');
  const list = openList(slot);
  await slot.click();
  await expectInViewport(page, list);
  await expect(list.locator('[data-value="18:00"]')).toHaveText('18:00 (잔여 1)');
  await expect(list.locator('[data-value="17:00"]')).toHaveText('17:00 (마감)');
  await expect(list.locator('[data-value="17:00"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(list.locator('[data-value="19:00"]')).toHaveText('19:00 (운영 안 함)');
  // ESC closes only the dropdown (topmost layer), not the drawer, and focus returns to the trigger.
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(slot).toBeFocused();
  await expect(drawer(page)).toBeVisible();

  // Unchanged name is not sent (legacy names stay as-is); a memo edit makes the form savable.
  await drawer(page).getByLabel('내부 메모').fill('memo edit');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('save-edit-btn')).toBeHidden();
  expect(patchBody).not.toHaveProperty('guestName');
  expect(patchBody).toMatchObject({ slotTime: '18:00' });

  await page.getByTestId('open-edit-btn').click();
  await drawer(page).getByText('정원 초과 허용 (사유 필수)').click();
  await slot.click();
  await expect(list.locator('[data-value="17:00"]')).not.toHaveAttribute('aria-disabled');
  await page.keyboard.press('Escape');
  await chooseOption(slot, '17:00');
  await page.getByPlaceholder('정원 초과 허용 사유 입력').fill('단골 요청');
  await page.getByTestId('edit-guest-name').fill('홍길동');
  await expect(page.getByTestId('edit-guest-name-error')).toContainText('영문');
  await expect(page.getByTestId('save-edit-btn')).toBeDisabled();
  await page.getByTestId('edit-guest-name').fill('  Jane   Smith ');
  await expect(page.getByTestId('edit-guest-name-error')).toBeHidden();
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('save-edit-btn')).toBeHidden();
  expect(patchBody).toMatchObject({ slotTime: '17:00', guestName: 'Jane Smith', allowOverbooking: true, reason: '단골 요청' });
});

test('edit form: raising below the deposit start (mock policy 5인·$50) into a deposit tier explains the payment request (unpaid keeps the old party)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T03:00:00.000Z'));
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  const note = page.getByTestId('edit-deposit-request-note');
  await expect(note).toHaveCount(0);
  await page.getByTestId('edit-pax').fill('9');
  await expect(note).toContainText('결제하지 않으면 지금 인원(4명) 그대로 유지됩니다(예약은 취소되지 않습니다)');
  await expect(note).toContainText('직원 연락 필요');
  await expect(page.getByTestId('edit-deposit-too-late')).toHaveCount(0);
  await expect(page.getByTestId('save-edit-btn')).toBeEnabled();
  await page.getByTestId('edit-pax').fill('6');
  await expect(note).toContainText('6명은 예약금 $50.00이 필요해');
  await page.getByTestId('edit-pax').fill('4');
  await expect(note).toHaveCount(0);
});

test('edit form: lowering an existing no-deposit 7-person party (mock policy 5인·$50) shows no deposit note, even within 2 hours', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T07:30:00.000Z')); // 1.5 hours before the mock visit
  await mockConsoleApi(page, { authed: true, reservationExtra: { pax: 7, depositStatus: 'NA', depositAmountUsd: 0 } });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('edit-pax').fill('5');
  await expect(page.getByTestId('edit-deposit-request-note')).toHaveCount(0);
  await expect(page.getByTestId('edit-deposit-too-late')).toHaveCount(0);
  await expect(page.getByTestId('save-edit-btn')).toBeEnabled();
});

test('edit form: raising into pax outside every tier needs no deposit, even within 2 hours (tiers 5–8, 9–19 only)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T07:30:00.000Z')); // 1.5 hours before the mock visit
  await mockConsoleApi(page, { authed: true, reservationExtra: { pax: 6, depositStatus: 'NA', depositAmountUsd: 0 } });
  await page.route('**/api/v1/public/booking-policy', (r) =>
    r.fulfill({
      json: {
        data: {
          bookingCutoffHours: 6,
          modifyCutoffMinutes: 30,
          cancelCutoffMinutes: 1,
          maxAdvanceDays: 21,
          depositTiers: [
            { minPax: 5, maxPax: 8, amountUsd: 50 },
            { minPax: 9, maxPax: 19, amountUsd: 100 },
          ],
        },
      },
    }),
  );
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('edit-pax').fill('25');
  await expect(page.getByTestId('edit-deposit-request-note')).toHaveCount(0);
  await expect(page.getByTestId('edit-deposit-too-late')).toHaveCount(0);
  await expect(page.getByTestId('save-edit-btn')).toBeEnabled();
  await page.getByTestId('edit-pax').fill('12');
  await expect(page.getByTestId('edit-deposit-too-late')).toContainText('8명 이하 → 9명 이상');
});

test('raise to 9+ waits for payment: save notice, drawer box and list badge show the pending party', async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T03:00:00.000Z'));
  const extra: Record<string, unknown> = {};
  await mockConsoleApi(page, { authed: true, reservationExtra: extra });
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, (route) => {
    // The API keeps the old party (4) and returns the pending change; reservationExtra is read on every response.
    if (route.request().method() === 'PATCH') Object.assign(extra, { pax: 4, pendingPaxChange: { pax: 12, depositAmountUsd: 100, expiresAt: '2026-12-18T05:32:00.000Z', cancelsIfUnpaid: false } });
    return route.fallback();
  });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('pending-pax-badge')).toHaveCount(0);
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('edit-pax').fill('12');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('drawer-notice')).toHaveText('저장했습니다. 고객이 14:32까지 예약금을 결제하면 12명으로 바뀝니다.');
  await expect(drawer(page).getByTestId('pending-pax-badge')).toHaveText('인원 변경 결제 대기 4→12명 · 14:32까지');
  await expect(page.getByTestId('pending-pax-box')).toContainText('고객이 $100.00 예약금을 결제하면 12명으로 바뀝니다. 14:32까지 결제하지 않으면 4명 그대로 유지됩니다.');

  await page.goto('/reservations');
  const row = page.getByTestId(isMobile ? 'res-card-WBJ-8K3P2M' : 'res-row-WBJ-8K3P2M');
  await expect(row.getByTestId('pending-pax-badge')).toHaveText('인원 변경 결제 대기 4→12명 · 14:32까지');
});

test('unpaid deposit (결제 대기) raised: note, save notice and drawer box say it applies after payment and unpaid cancels the reservation', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T03:00:00.000Z'));
  const extra: Record<string, unknown> = { pax: 6, depositStatus: 'DEPOSIT_PENDING', depositAmountUsd: 50, depositDueAt: '2026-12-18T04:00:00.000Z' };
  await mockConsoleApi(page, { authed: true, reservationExtra: extra });
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, (route) => {
    if (route.request().method() === 'PATCH') Object.assign(extra, { pendingPaxChange: { pax: 10, depositAmountUsd: 100, expiresAt: '2026-12-18T04:00:00.000Z', cancelsIfUnpaid: true } });
    return route.fallback();
  });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('edit-pax').fill('10');
  const note = page.getByTestId('edit-deposit-request-note');
  await expect(note).toContainText('원래 결제 기한까지 새 금액을 결제하면 10명으로 바뀝니다. 기한까지 결제하지 않으면 예약이 자동 취소됩니다.');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('drawer-notice')).toHaveText('저장했습니다. 고객이 13:00까지 예약금을 결제하면 10명으로 바뀝니다. 기한까지 결제하지 않으면 예약이 자동 취소됩니다.');
  await expect(page.getByTestId('pending-pax-box')).toContainText('고객이 $100.00 예약금을 결제하면 10명으로 바뀝니다. 13:00까지 결제하지 않으면 예약이 자동 취소됩니다');
});

test('unpaid deposit the deadline does not cancel (staff-handled import): save notice and drawer box do not claim auto-cancel', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-18T03:00:00.000Z'));
  const extra: Record<string, unknown> = { pax: 6, depositStatus: 'DEPOSIT_PENDING', depositAmountUsd: 50, depositDueAt: '2026-12-18T04:00:00.000Z' };
  await mockConsoleApi(page, { authed: true, reservationExtra: extra });
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, (route) => {
    if (route.request().method() === 'PATCH') Object.assign(extra, { pendingPaxChange: { pax: 10, depositAmountUsd: 100, expiresAt: '2026-12-18T04:00:00.000Z', cancelsIfUnpaid: false } });
    return route.fallback();
  });
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  await page.getByTestId('edit-pax').fill('10');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('drawer-notice')).toHaveText('저장했습니다. 고객이 13:00까지 예약금을 결제하면 10명으로 바뀝니다.');
  await expect(page.getByTestId('pending-pax-box')).toContainText('13:00까지 결제하지 않으면 6명 그대로 유지됩니다.');
  await expect(page.getByTestId('pending-pax-box')).not.toContainText('자동 취소');
});

// Mock visit 2026-12-24 18:00 KST (09:00Z); now is 1.5 hours before.
const LESS_THAN_2H = new Date('2026-12-24T07:30:00.000Z');

test('deposit party (mock policy 5+) within 2 hours of the visit: create and edit-to-5+ blocked with a reason; 3–4 guests allowed', async ({ page }) => {
  await page.clock.setFixedTime(LESS_THAN_2H);
  await mockConsoleApi(page, { authed: true });
  await mockSlots(page);
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  const save = page.getByTestId('save-edit-btn');
  await page.getByTestId('edit-pax').fill('5');
  await expect(page.getByTestId('edit-deposit-too-late')).toContainText('방문 2시간 전부터는 5인 이상 예약(예약금 결제 필요)을 추가하거나, 예약금이 더 필요한 인원(4명 이하 → 5명 이상, 8명 이하 → 9명 이상');
  await expect(page.getByTestId('edit-deposit-request-note')).toHaveCount(0);
  await expect(save).toBeDisabled();
  await page.getByTestId('edit-pax').fill('3');
  await expect(page.getByTestId('edit-deposit-too-late')).toHaveCount(0);
  await expect(save).toBeEnabled();

  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  const submit = page.getByTestId('submit-create-btn');
  await chooseOption(page.getByTestId('create-branch-select'), BRANCH_1);
  await page.getByTestId('create-date').fill('2026-12-24');
  await chooseOption(page.getByTestId('create-slot-select'), '18:00');
  await page.getByTestId('create-guest-name').fill('Jane Smith');
  await page.getByTestId('create-guest-email').fill('jane@gmail.com');
  // Dial code search: '+82' finds 대한민국; an unknown term shows the empty note.
  await page.getByTestId('create-phone-country').click();
  await page.getByTestId('create-phone-country-search').fill('없는나라');
  await expect(page.getByTestId('create-phone-country-list')).toContainText('검색 결과가 없습니다');
  await page.getByTestId('create-phone-country-search').fill('+82');
  await expect(page.getByTestId('create-phone-country-list').getByRole('option', { name: /대한민국/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await chooseOption(page.getByTestId('create-phone-country'), 'KR');
  await page.getByTestId('create-guest-phone').fill('010-1234-5678');
  await page.getByTestId('create-pax').fill('5');
  await expect(page.getByTestId('create-deposit-too-late')).toContainText('방문 2시간 전부터는 5인 이상 예약');
  await expect(submit).toBeDisabled();
  await page.getByTestId('create-pax').fill('4');
  await expect(page.getByTestId('create-deposit-too-late')).toHaveCount(0);
  await expect(submit).toBeEnabled();
});

test('manual template mail: system resend or active template, alt branch required', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.route('**/api/v1/admin/mail-templates', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: '66666666-6666-4666-8666-666666666602', name: 'Alt Branch', subject: 's', requiresAltBranch: true, isActive: true },
          { id: '66666666-6666-4666-8666-666666666603', name: 'Old', subject: 's', requiresAltBranch: false, isActive: false },
          { id: '66666666-6666-4666-8666-666666666604', name: '안내', subject: 's', requiresAltBranch: false, isActive: true },
        ],
      },
    }),
  );
  const bodies: unknown[] = [];
  await page.route('**/api/v1/admin/reservations/*/email/send-template', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({
      json: { data: { reservationId: RES_1, emailLogId: '55555555-5555-4555-8555-555555555509', recipientEmail: 'jane@example.com', status: 'SENT' } },
    });
  });
  // The resend option shows the system mail's stored name (here 예약 확정), not a fixed label.
  await page.route('**/api/v1/admin/system-mail-templates', (route) =>
    route.fulfill({ json: { data: [{ id: 'sys-1', code: 'BOOKING_CONFIRMED', name: '예약 확정' }] } }),
  );
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-template-btn').click();
  const select = page.getByTestId('template-select');
  await select.click();
  await expect(openList(select).getByRole('option')).toHaveText(['자동예약 확정', '수동Alt Branch', '수동안내']);
  await page.keyboard.press('Escape');
  await page.getByTestId('send-template-confirm').click();
  await answerConfirm(page, true, "'예약 확정' 메일을 보내시겠습니까?");
  await expect(page.getByTestId('drawer-notice')).toContainText('메일을 발송했습니다 (jane@example.com)');

  await page.getByTestId('open-template-btn').click();
  await expect(page.getByTestId('send-template-dialog')).not.toContainText('고객 언어');
  await chooseOption(select, '66666666-6666-4666-8666-666666666602'); // Alt Branch (the option name now starts with its 수동 badge)
  await expect(page.getByTestId('send-template-confirm')).toBeDisabled();
  const alt = page.getByTestId('alt-branch-select');
  await expect(alt).toHaveText('지점 선택');
  await alt.click();
  await expect(openList(alt).getByRole('option')).toHaveText(['왕비집 종로점']);
  await page.screenshot({ path: test.info().outputPath('template-dialog.png') });
  await page.keyboard.press('Escape');
  await chooseOption(alt, BRANCH_2);
  // Cancel keeps the choices and sends nothing.
  await page.getByTestId('send-template-confirm').click();
  await answerConfirm(page, false, '왕비집 종로점으로 지점 변경 안내메일을 보내시겠습니까?');
  await expect(alt).toHaveText('왕비집 종로점');
  expect(bodies).toHaveLength(1);
  // Two clicks before the confirm renders ask once and send once.
  await page.getByTestId('send-template-confirm').evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByTestId('confirm-dialog')).toContainText('지점: 왕비집 명동중앙점 → 왕비집 종로점');
  await page.screenshot({ path: test.info().outputPath('send-confirm.png') });
  await answerConfirm(page, true, 'jane@example.com');
  await expect(page.getByTestId('send-template-dialog')).toBeHidden();
  expect(bodies).toEqual([
    { systemTemplate: 'BOOKING_CONFIRMED' },
    { templateId: '66666666-6666-4666-8666-666666666602', altBranchId: BRANCH_2 },
  ]);
});

test('telegram is automatic only: no resend button or status line; super admin still sees telegram logs', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    isSuperAdmin: true,
    reservationExtra: {
      telegramStatus: 'PARTIAL_FAILED',
      telegramLogs: [
        { id: 't2', targetType: 'HQ', eventType: 'BOOKING_CONFIRMED', status: 'FAILED', errorMessage: 'bot kicked', sentAt: null, createdAt: '2026-12-05T00:00:00.000Z' },
      ],
    },
  });
  await page.goto(`/reservations/${RES_1}`);
  await expect(drawer(page)).toContainText('이메일 알림');
  await expect(page.getByTestId('open-template-btn')).toBeVisible();
  await expect(page.getByTestId('tg-resend-btn')).toHaveCount(0);
  await expect(page.getByTestId('drawer-tg-status')).toHaveCount(0);
  await expect(drawer(page)).not.toContainText('텔레그램 재발송');
  await expect(page.getByTestId('notification-log-item').filter({ hasText: '[TG:HQ]' })).toHaveCount(1);
});

test('email correction asks before rotating the manage token; copy buttons copy code/email/phone', async ({ page, context, browserName }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: { emailBounceStatus: 'BOUNCED', suggestedEmail: 'jane@gmail.com' } });
  let corrections = 0;
  await page.route('**/api/v1/admin/reservations/*/email/correct-and-resend', (route) => {
    corrections += 1;
    return route.fulfill({ json: { data: { reservationId: RES_1, newEmail: 'jane@gmail.com' } } });
  });
  await page.goto(`/reservations/${RES_1}`);
  await drawer(page).getByRole('button', { name: '추천: jane@gmail.com' }).click();
  await page.getByTestId('correct-email-btn').click();
  await answerConfirm(page, false, '기존 예약 관리 링크는 보안상 즉시 무효화');
  expect(corrections).toBe(0);
  await page.getByTestId('correct-email-btn').click();
  await answerConfirm(page, true);
  await expect(page.getByTestId('drawer-notice')).toContainText('기존 관리 링크 무효화됨');
  expect(corrections).toBe(1);

  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const [id, text] of [
      ['copy-code', 'WBJ-8K3P2M'],
      ['copy-email', 'jane@example.com'],
      ['copy-phone', '+14155550199'],
    ] as const) {
      await page.getByTestId(id).click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    }
  }
});

test('an open email-correction confirm is cancelled by browser Back: no mail is sent', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: { emailBounceStatus: 'BOUNCED', suggestedEmail: 'jane@gmail.com' } });
  let corrections = 0;
  await page.route('**/api/v1/admin/reservations/*/email/correct-and-resend', (route) => {
    corrections += 1;
    return route.fulfill({ json: { data: { reservationId: RES_1, newEmail: 'jane@gmail.com' } } });
  });
  // Open the drawer in-app so Back is a router POP, not a page load.
  await page.goto('/reservations');
  await page.getByTestId('res-row-WBJ-8K3P2M').or(page.getByTestId('res-card-WBJ-8K3P2M')).locator('visible=true').click({ position: { x: 8, y: 8 } });
  await drawer(page).getByRole('button', { name: '추천: jane@gmail.com' }).click();
  await page.getByTestId('correct-email-btn').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/reservations(\?[^/]*)?$/);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(corrections).toBe(0);
});

test('drawer shows the promotion the guest booked with, only when set', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: { promoText: 'Free Grilling Cheese on BBQ meat orders' } });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('drawer-promo')).toContainText('Free Grilling Cheese on BBQ meat orders');
});

test('drawer has no promotion line without one', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('copy-email')).toBeVisible();
  await expect(page.getByTestId('drawer-promo')).toHaveCount(0);
});

test('create modal: no defaults, gated submit, slot dropdown, booking-style email/phone, English-only name', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSlots(page);
  let body: Record<string, unknown> | undefined;
  await page.route('**/api/v1/admin/reservations', (route) => {
    if (route.request().method() === 'POST') body = route.request().postDataJSON();
    return route.fallback();
  });
  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  const modal = page.getByTestId('create-reservation-modal');
  await expect(modal).toContainText('4인 이하는 예약금이 적용되지 않습니다');
  await expect(modal).toContainText('5인 이상(예약금 구간에 해당하는 인원)은 예약금 결제 대기 로 만들어지며, 고객에게 예약금 결제 요청 메일이 바로 발송되고, 1시간 안에 결제하지 않으면 예약이 자동 취소됩니다');
  const submit = page.getByTestId('submit-create-btn');
  // No defaults: branch "선택 없음", empty date/pax/phone, time waits for branch + date.
  await expect(page.getByTestId('create-branch-select')).toHaveText('선택 없음');
  await expect(page.getByTestId('create-date')).toHaveValue('');
  await expect(page.getByTestId('create-pax')).toHaveValue('');
  await expect(page.getByTestId('create-guest-phone')).toHaveValue('');
  await expect(page.getByTestId('create-slot-select')).toBeDisabled();
  await expect(submit).toBeDisabled();
  await chooseOption(page.getByTestId('create-branch-select'), BRANCH_1);
  await page.getByTestId('create-date').fill('2026-12-24');
  const slot = page.getByTestId('create-slot-select');
  await expect(slot).toHaveAttribute('aria-haspopup', 'listbox');
  await expect(slot).toHaveText('시간 선택');
  // Keyboard: open with ArrowDown, skip the disabled 17:00 (and 19:00), Enter selects 18:00.
  await slot.focus();
  await page.keyboard.press('ArrowDown');
  await expect(openList(slot)).toBeVisible();
  await expect(openList(slot).locator('[data-value="17:00"]')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(slot).toHaveAttribute('data-value', '18:00');
  await expect(slot).toBeFocused();
  await page.getByTestId('create-guest-name').fill('김철수');
  await expect(page.getByTestId('create-guest-name-error')).toBeVisible();
  await expect(page.getByTestId('submit-create-btn')).toBeDisabled();
  await page.getByTestId('create-guest-name').fill("Mary-Jane  O'Brien");
  await page.getByTestId('create-pax').fill('4');
  // Email like the booking site: local part + domain dropdown; a pasted full address splits, typo gets a suggestion.
  await page.getByTestId('create-guest-email').fill('MJ@gmial.com');
  await expect(page.getByTestId('create-email-custom-domain')).toHaveValue('gmial.com');
  await page.getByTestId('create-email-suggestion').click();
  await expect(page.getByTestId('create-email-domain')).toHaveAttribute('data-value', 'gmail.com');
  // Phone: country code + local number -> E.164.
  await chooseOption(page.getByTestId('create-phone-country'), 'KR');
  await expect(submit).toBeDisabled();
  await page.getByTestId('create-guest-phone').fill('010-1234-5678');
  await expect(page.getByTestId('create-locale-select')).toHaveCount(0);
  await expect(submit).toBeEnabled();
  // Clearing a required field disables the button again.
  await chooseOption(page.getByTestId('create-branch-select'), { label: '선택 없음' });
  await expect(submit).toBeDisabled();
  await chooseOption(page.getByTestId('create-branch-select'), BRANCH_1);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(modal).toBeHidden();
  expect(body).toMatchObject({
    branchId: BRANCH_1,
    reservedDate: '2026-12-24',
    slotTime: '18:00',
    pax: 4,
    guestName: "Mary-Jane O'Brien",
    guestEmail: 'mj@gmail.com',
    guestPhone: '+821012345678',
  });
  expect(body).not.toHaveProperty('locale');
});

test('a background refetch keeps the open edit form and its lock version (no silent overwrite)', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  // After the first load another staff member's save is visible: version bumped, memo changed.
  let otherSaved = false;
  const patches: Array<{ version: number; internalNotes: string | null }> = [];
  await page.route(`**/api/v1/admin/reservations/${RES_1}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push(route.request().postDataJSON());
      return route.fulfill({ status: 409, json: { error: { code: 'VERSION_CONFLICT', message: 'v' } } });
    }
    if (!otherSaved || !first) return route.fallback();
    return route.fulfill({ json: { data: { ...first, version: first.version + 5, internalNotes: 'other staff memo' } } });
  });
  let first: { version: number } | null = null;
  page.on('response', async (res) => {
    if (!first && res.request().method() === 'GET' && res.url().endsWith(`/admin/reservations/${RES_1}`)) first = (await res.json()).data;
  });
  await page.route('**/api/v1/admin/reservations/*/email/send-template', (route) =>
    route.fulfill({ json: { data: { reservationId: RES_1, emailLogId: 'e1', recipientEmail: 'jane@example.com', status: 'SENT' } } }),
  );
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-edit-btn').click();
  const memo = drawer(page).getByLabel('내부 메모');
  await memo.fill('my unsaved memo');
  // The version is not shown in the UI; read it from the first detail response.
  await expect.poll(() => first).not.toBeNull();
  const openedVersion = first!.version;

  // Sending a mail invalidates the detail query -> refetch returns the other staff's version.
  otherSaved = true;
  const refetched = page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().endsWith(`/admin/reservations/${RES_1}`),
  );
  await page.getByTestId('open-template-btn').click();
  await page.getByTestId('send-template-confirm').click();
  await answerConfirm(page, true);
  expect((await (await refetched).json()).data.version).toBe(openedVersion + 5);
  await expect(memo).toHaveValue('my unsaved memo');

  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('version-conflict-banner')).toBeVisible();
  expect(patches[0]).toMatchObject({ version: openedVersion, internalNotes: 'my unsaved memo' });

  // Reload refills the form with the latest values and locks to the new version.
  await page.getByTestId('version-conflict-reload').click();
  await expect(memo).toHaveValue('other staff memo');
  await expect(page.getByTestId('save-edit-btn')).toBeDisabled(); // refilled = nothing changed yet
  await memo.fill('other staff memo + mine');
  await page.getByTestId('save-edit-btn').click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]!.version).toBe(openedVersion + 5);
});

test('edit form: phone is split into country + number and saved back as E.164', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, reservationExtra: { guestPhone: '+821012345678', guestCountryCode: 'KR' } });
  const patches: Array<Record<string, unknown>> = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/admin\/reservations\/[^/?]+$/.test(r.url())) patches.push(r.postDataJSON());
  });
  await page.goto(`/reservations/${RES_1}`);
  const drawer = page.getByTestId('reservation-drawer');
  // Detail: plain 연락처 label; the guest country shows as its Korean name, never the ISO code.
  await expect(drawer.getByText('연락처', { exact: true })).toBeVisible();
  await expect(page.getByTestId('guest-country')).toHaveText('🇰🇷 대한민국');
  await page.getByTestId('open-edit-btn').click();
  await expect(drawer.locator('label[for="edit-phone"]')).toHaveText('전화번호*');
  await expect(page.getByTestId('edit-phone-country')).toHaveAttribute('data-value', 'KR');
  await expect(page.getByTestId('edit-phone-country')).toContainText('대한민국 +82');
  await expect(page.getByTestId('edit-phone')).toHaveValue('1012345678');
  // Nothing changed yet: 저장 stays off (dirty check). A cleared required field keeps it off too.
  const save = page.getByTestId('save-edit-btn');
  await expect(save).toBeDisabled();
  await page.getByTestId('edit-pax').fill('');
  await expect(save).toBeDisabled();
  await page.getByTestId('edit-pax').fill('3');
  await expect(save).toBeEnabled();
  await page.getByTestId('edit-guest-name').fill('');
  await expect(save).toBeDisabled();
  await page.getByTestId('edit-guest-name').fill('Jane Doe');
  await page.getByTestId('edit-phone').fill('');
  await expect(save).toBeDisabled();
  await expect(drawer.locator('label[for="edit-phone"]')).toContainText('*');
  // An unusable number blocks the save.
  await page.getByTestId('edit-phone').fill('12');
  await page.getByTestId('save-edit-btn').click();
  await expect(page.locator('#edit-phone-error')).toBeVisible();
  expect(patches).toHaveLength(0);
  // Long country list: the filter box narrows it, and Enter picks the first match.
  await page.getByTestId('edit-phone-country').click();
  await expect(page.getByTestId('edit-phone-country-search')).toBeFocused();
  await page.getByTestId('edit-phone-country-search').fill('일본');
  await expect(page.getByTestId('edit-phone-country-list').getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('edit-phone-country')).toHaveAttribute('data-value', 'JP');
  await page.getByTestId('edit-phone').fill('090-1234-5678');
  await page.getByTestId('save-edit-btn').click();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]!.guestPhone).toBe('+819012345678');
});

test('shared select: pressing its field label closes the open list and does not reopen it', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.getByTestId('open-create-btn').click();
  const trigger = page.getByTestId('create-branch-select');
  const label = page.getByTestId('create-reservation-modal').locator('label', { has: trigger }).locator('> span').first();
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  // A person holds the button for a moment: the list used to close on press and reopen on release.
  await label.click({ delay: 100 });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  // From closed, the label opens it, as before.
  await label.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
});
