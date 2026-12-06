import { expect, test, type Page } from '@playwright/test';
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

  // Unchanged name is not sent (legacy names stay as-is)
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
  await page.goto(`/reservations/${RES_1}`);
  await page.getByTestId('open-template-btn').click();
  const select = page.getByTestId('template-select');
  await select.click();
  await expect(openList(select).getByRole('option')).toHaveText(['확정 메일 재발송 (자동 템플릿)', 'Alt Branch', '안내']);
  await page.keyboard.press('Escape');
  await page.getByTestId('send-template-confirm').click();
  await expect(page.getByTestId('drawer-notice')).toContainText('메일을 발송했습니다 (jane@example.com)');

  await page.getByTestId('open-template-btn').click();
  await expect(page.getByTestId('send-template-dialog')).not.toContainText('고객 언어');
  await chooseOption(select, { label: 'Alt Branch' });
  await expect(page.getByTestId('send-template-confirm')).toBeDisabled();
  const alt = page.getByTestId('alt-branch-select');
  await expect(alt).toHaveText('지점 선택');
  await alt.click();
  await expect(openList(alt).getByRole('option')).toHaveText(['왕비집 종로점']);
  await page.screenshot({ path: test.info().outputPath('template-dialog.png') });
  await page.keyboard.press('Escape');
  await chooseOption(alt, BRANCH_2);
  await page.getByTestId('send-template-confirm').click();
  await expect(page.getByTestId('send-template-dialog')).toBeHidden();
  expect(bodies).toEqual([
    { systemTemplate: 'BOOKING_CONFIRMED' },
    { templateId: '66666666-6666-4666-8666-666666666602', altBranchId: BRANCH_2 },
  ]);
});

test('telegram resend: target checkboxes, unset branch channel, 60s cooldown, 429 Retry-After sync', async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    reservationExtra: {
      telegramStatus: 'PARTIAL_FAILED',
      branchTelegramChannelUnset: true,
      telegramLogs: [
        { id: 't1', targetType: 'BRANCH', eventType: 'BOOKING_CONFIRMED', status: 'SKIPPED', errorMessage: null, sentAt: null, createdAt: '2026-12-05T00:00:00.000Z' },
        { id: 't2', targetType: 'HQ', eventType: 'BOOKING_CONFIRMED', status: 'FAILED', errorMessage: 'bot kicked', sentAt: null, createdAt: '2026-12-05T00:00:00.000Z' },
      ],
    },
  });
  const bodies: unknown[] = [];
  let calls = 0;
  await page.route('**/api/v1/admin/reservations/*/notify/telegram', (route) => {
    bodies.push(route.request().postDataJSON());
    calls += 1;
    if (calls === 2) {
      return route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'wait', details: { retryAfter: 42 } } } });
    }
    return route.fulfill({
      json: { data: { reservationId: RES_1, telegramStatus: 'SENT', telegramLastSentAt: '2026-12-05T00:00:00.000Z', results: [] } },
    });
  });
  await page.clock.install({ time: new Date('2026-12-05T03:00:00.000Z') });
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('drawer-tg-status')).toHaveClass(/orange/);
  await expect(page.getByTestId('tg-target-BRANCH')).toBeDisabled();
  await expect(drawer(page)).toContainText('지점 채널 미설정 — 본사 예약 채널만 재발송됩니다');

  const btn = page.getByTestId('tg-resend-btn');
  await btn.click();
  await expect(btn).toHaveText(/재발송 대기 60s/);
  await page.screenshot({ path: test.info().outputPath('telegram-cooldown.png'), fullPage: true });
  await expect(btn).toBeDisabled();
  await page.clock.runFor(61_000);
  await expect(btn).toHaveText('텔레그램 재발송');

  await btn.click();
  await expect(drawer(page).getByRole('alert').first()).toContainText('요청이 너무 많습니다');
  await expect(btn).toHaveText(/재발송 대기 42s/);
  expect(bodies).toEqual([{ targets: ['HQ'] }, { targets: ['HQ'] }]);

  // HQ unchecked + BRANCH unset => nothing to send
  await page.clock.runFor(43_000);
  await page.getByTestId('tg-target-HQ').uncheck();
  await expect(btn).toBeDisabled();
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
  page.once('dialog', (d) => {
    expect(d.message()).toContain('기존 예약 관리 링크는 보안상 즉시 무효화');
    void d.dismiss();
  });
  await page.getByTestId('correct-email-btn').click();
  expect(corrections).toBe(0);
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('correct-email-btn').click();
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

test('create modal: slot dropdown, no locale select, English-only name validation', async ({ page }) => {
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
  await expect(modal).toContainText('보증금(PayPal)이 적용되지 않습니다');
  // Text-input fallback renders until effective slots load.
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
  await page.getByTestId('create-guest-email').fill('mj@example.com');
  await expect(page.getByTestId('create-locale-select')).toHaveCount(0);
  await page.getByTestId('submit-create-btn').click();
  await expect(modal).toBeHidden();
  expect(body).toMatchObject({ branchId: BRANCH_1, slotTime: '18:00', guestName: "Mary-Jane O'Brien" });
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
  const openedVersion = Number((await drawer(page).getByText(/^v\d+ · /).textContent())!.match(/^v(\d+)/)![1]);

  // Sending a mail invalidates the detail query -> refetch returns the other staff's version.
  otherSaved = true;
  await page.getByTestId('open-template-btn').click();
  await page.getByTestId('send-template-confirm').click();
  await expect(drawer(page).getByText(/^v\d+ · /)).toContainText(`v${openedVersion + 5}`);
  await expect(memo).toHaveValue('my unsaved memo');

  await page.getByTestId('save-edit-btn').click();
  await expect(page.getByTestId('version-conflict-banner')).toBeVisible();
  expect(patches[0]).toMatchObject({ version: openedVersion, internalNotes: 'my unsaved memo' });

  // Reload refills the form with the latest values and locks to the new version.
  await page.getByTestId('version-conflict-reload').click();
  await expect(memo).toHaveValue('other staff memo');
  await page.getByTestId('save-edit-btn').click();
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]!.version).toBe(openedVersion + 5);
});
