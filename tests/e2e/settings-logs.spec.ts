import { clickNav } from './layout';
import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, BRANCH_2, DEFAULT_DEPOSIT_TIERS, mockConsoleApi, RES_1 } from './mock-api';
import { answerConfirm } from './confirm';
import { chooseOption, openList } from './select';

const hours = (open = '11:00') =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    dayOfWeek: d,
    isClosed: d === 0,
    openTime: open,
    closeTime: '22:00',
    breakStartTime: '15:00',
    breakEndTime: '17:00',
  }));

async function mockSettingsApi(page: Page) {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const record = (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    const req = route.request();
    calls.push({ method: req.method(), url: req.url(), body: req.postDataJSON() });
  };
  const adminBranch = (id: string, ko: string, slug: string) => ({
    id,
    slug,
    nameI18n: { ko, en: slug },
    bookingMode: 'ONLINE',
    maxPax: 38,
    googleMapLink: null,
    googleMapEmbedUrl: null,
    operatingHours: hours(),
  });
  await page.route('**/api/v1/admin/branches', (route) =>
    route.fulfill({
      json: {
        data: [adminBranch(BRANCH_1, '왕비집 명동중앙점', 'myeongdong-central'), adminBranch(BRANCH_2, '왕비집 종로점', 'jongno')],
      },
    }),
  );
  await page.route('**/api/v1/admin/branches/*/operating-hours', (route) => {
    record(route);
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/v1/admin/slots/defaults**', (route) => {
    if (route.request().method() === 'PUT') {
      record(route);
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: {
        data: [
          { slotTime: '11:30', capacity: 1 },
          { slotTime: '12:00', capacity: 1 },
          { slotTime: '18:00', capacity: 2 },
        ],
      },
    });
  });
  await page.route('**/api/v1/admin/slots/overrides**', (route) => {
    if (route.request().method() === 'PATCH') {
      record(route);
      return route.fulfill({ json: { ok: true } });
    }
    const date = new URL(route.request().url()).searchParams.get('dateFrom');
    return route.fulfill({
      json: { data: [{ branchId: BRANCH_1, overrideDate: date, slotTime: '18:00', capacity: 0, reason: '단체' }] },
    });
  });
  const templates: Array<Record<string, unknown>> = [
    { id: 't1', name: '대체 지점 안내', subject: 'Hi', bodyHtml: '<p>Hello</p>', requiresAltBranch: false, isActive: true },
  ];
  await page.route('**/api/v1/admin/mail-templates', (route) => {
    if (route.request().method() === 'POST') {
      record(route);
      const created = { id: 't2', ...route.request().postDataJSON(), isActive: true };
      templates.push(created);
      return route.fulfill({ status: 201, json: { data: created } });
    }
    return route.fulfill({ json: { data: templates } });
  });
  await page.route('**/api/v1/admin/mail-templates/*', (route) => {
    record(route);
    const body = route.request().postDataJSON() as { subject?: string; bodyHtml?: string } | null;
    if (route.request().url().endsWith('/preview')) {
      return route.fulfill({
        json: { data: { subject: body!.subject!.replace('[[customer_name]]', 'Jane Doe'), html: `<html><body>${body!.bodyHtml}</body></html>` } },
      });
    }
    return route.request().method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fulfill({ json: { data: {} } });
  });
  const DETAILS =
    '<table role="presentation" style="width:100%;border:1px solid #e7e2da;border-radius:10px;border-collapse:separate"><tbody><tr><td style="padding:8px 12px">Reservation Code</td><td style="padding:8px 12px"><strong>[[reservation_code]]</strong></td></tr><tr data-if="notes"><td style="padding:8px 12px">Special Request</td><td style="padding:8px 12px">[[notes]]</td></tr></tbody></table>';
  const BUTTON =
    '<p style="margin:20px 0;"><a href="[[manage_url]]" style="display:inline-block;background:#8b2635;color:#ffffff;padding:11px 18px;">Manage / Modify Reservation</a></p>';
  await page.route('**/api/v1/admin/mail-template-presets', (route) =>
    route.fulfill({
      json: {
        data: [
          { key: 'reservation_details', name: '예약 상세 표', html: DETAILS },
          { key: 'manage_button', name: '예약 관리 버튼', html: BUTTON },
        ],
      },
    }),
  );
  const systemTemplates = [
    {
      code: 'BOOKING_CONFIRMED',
      name: '예약 확정',
      description: '예약이 확정되면 고객에게 발송됩니다.',
      subject: 'Booking confirmed',
      bodyHtml: `<h2 style="color:#8b2635">Thanks [[customer_name]]</h2>${DETAILS}`,
      id: 's1',
      updatedAt: '2026-12-01T00:00:00.000Z',
      variables: ['customer_name', 'reservation_code', 'notes', 'manage_url', 'deposit_notice', 'reservation_details', 'manage_button'],
    },
    {
      code: 'VISIT_REMINDER',
      name: '방문 전날 리마인더',
      description: '방문 전날 발송됩니다.',
      subject: 'See you tomorrow',
      bodyHtml: '<p>Reminder</p>',
      id: 's2',
      updatedAt: '2026-12-01T00:00:00.000Z',
      variables: ['customer_name', 'reservation_code'],
    },
  ];
  await page.route('**/api/v1/admin/system-mail-templates', (route) => route.fulfill({ json: { data: systemTemplates } }));
  await page.route('**/api/v1/admin/system-mail-templates/*', (route) => {
    record(route);
    const code = route.request().url().split('/').pop();
    const t = systemTemplates.find((x) => x.code === code)!;
    Object.assign(t, route.request().postDataJSON());
    return route.fulfill({ json: { data: t } });
  });
  await page.route('**/api/v1/admin/holidays**', (route) =>
    route.fulfill({ json: { data: [{ holidayDate: '2026-12-25', name: '성탄절', source: 'API', isActive: true }] } }),
  );
  return calls;
}

test('slots tab: edit defaults, single-cell override, multi-date batch override', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  await page.goto('/settings?tab=slots');
  // One branch at a time: opens on the first one, no 전체 지점 option.
  const branchSelect = page.getByTestId('slots-branch-select');
  await expect(branchSelect).toHaveText('왕비집 명동중앙점');
  await branchSelect.click();
  await expect(openList(branchSelect).getByRole('option')).toHaveText(['왕비집 명동중앙점', '왕비집 종로점']);
  await page.screenshot({ path: test.info().outputPath('slots-branch-select.png') });
  await page.keyboard.press('Escape');

  // Override with capacity 0: only the 임시 마감 badge (no 임시 지정).
  await expect(page.getByTestId('slot-cell-18:00')).toContainText('임시 마감');
  await expect(page.getByTestId('slot-row-18:00')).not.toContainText('임시 지정');
  await expect(page.getByTestId('slot-row-18:00')).not.toContainText('날짜 지정');

  // Defaults: add 12:10, change capacity, remove 11:30 (confirm about overrides)
  await page.getByTestId('edit-defaults-btn').click();
  await page.getByTestId('new-slot-time').fill('12:10');
  await page.getByTestId('add-slot-btn').click();
  await page.getByLabel('12:00 기본 정원').fill('3');
  await page.getByLabel('11:30 삭제').click();
  await page.getByTestId('save-defaults-btn').click();
  await answerConfirm(page, true, '11:30');
  await expect(page.getByText('기본 슬롯을 저장했습니다.')).toBeVisible();
  const put = calls.find((c) => c.method === 'PUT' && c.url.includes('/slots/defaults'))!;
  expect(put.url).toContain(`branchId=${BRANCH_1}`);
  expect(put.body).toEqual({
    slots: [
      { slotTime: '12:00', capacity: 3 },
      { slotTime: '12:10', capacity: 1 },
      { slotTime: '18:00', capacity: 2 },
    ],
  });

  // Cells are read-only; the custom slot dialog is the only editor: ESC closes, then close one slot (0)
  await expect(page.getByTestId('slot-cell-12:00')).not.toHaveRole('button');
  await page.getByTestId('open-batch-override-btn').click();
  await expect(page.getByTestId('override-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  await page.getByTestId('open-batch-override-btn').click();
  await page.getByTestId('slot-cap-12:00').fill('0');
  await page.getByTestId('override-save-btn').click();
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  const date = await page.getByTestId('slots-date').inputValue();
  expect(calls.filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({
    branchId: BRANCH_1,
    dates: [date],
    slotTimes: ['12:00'],
    capacity: 0,
  });

  // Batch: 3 days, all slots, revert to default (capacity null)
  await page.getByTestId('open-batch-override-btn').click();
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 2);
  const to = d.toISOString().slice(0, 10);
  await page.getByTestId('batch-date-to').fill(to);
  // Reset = every input back to the default capacity and nothing checked; saving defaults removes the overrides.
  await page.getByTestId('reset-caps-btn').click();
  await expect(page.getByTestId('hour-toggle-12')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('preset-all').click();
  await page.getByTestId('override-save-btn').click();
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  const batch = calls.filter((c) => c.method === 'PATCH').at(-1)!.body as { dates: string[]; slotTimes: string[]; capacity: null };
  expect(batch.dates).toHaveLength(3);
  expect(batch.dates.at(-1)).toBe(to);
  expect(batch.slotTimes).toEqual(['11:30', '12:00', '18:00']);
  expect(batch.capacity).toBeNull();

  // Batch with per-slot capacity: hour toggle selects the row, "apply" fills checked inputs, one PATCH per capacity
  await page.getByTestId('open-batch-override-btn').click();
  await page.getByTestId('hour-toggle-18').click();
  await expect(page.getByTestId('hour-toggle-18')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('override-capacity').fill('4');
  await page.getByTestId('apply-cap-btn').click();
  await expect(page.getByTestId('slot-cap-18:00')).toHaveValue('4');
  await page.getByTestId('slot-cap-11:30').fill('2'); // typing a capacity also checks the slot
  await page.getByTestId('override-save-btn').click();
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  const perSlot = calls.filter((c) => c.method === 'PATCH').slice(-2).map((c) => c.body as { slotTimes: string[]; capacity: number });
  expect(perSlot).toEqual([
    expect.objectContaining({ slotTimes: ['18:00'], capacity: 4 }),
    expect.objectContaining({ slotTimes: ['11:30'], capacity: 2 }),
  ]);
});

test('operating hours: manual edits, validation disables the single save, one save sends PATCH + PUT 7 days', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/branches/*', async (r) => {
    patches.push(r.request().postDataJSON());
    await r.fulfill({ json: { data: {} } });
  });
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const form = page.getByTestId(`branch-form-${BRANCH_1}`);
  const editor = page.getByTestId(`hours-${BRANCH_1}`);
  const save = form.getByRole('button', { name: '저장', exact: true });
  // Copy presets are gone: every day is entered by hand.
  await expect(editor.getByLabel('기준 요일')).toHaveCount(0);
  await expect(editor.getByRole('button', { name: '전요일 동일 적용' })).toHaveCount(0);
  await expect(editor.getByRole('button', { name: '평일·주말 분리' })).toHaveCount(0);
  await expect(page.getByTestId('unsaved-banner')).toHaveCount(0);

  await editor.getByLabel('월요일 영업 시작').fill('23:00');
  await expect(page.getByTestId(`hours-error-${BRANCH_1}`)).toContainText('월요일');
  await expect(save).toBeDisabled();
  await editor.getByLabel('월요일 영업 시작').fill('10:00');
  await expect(page.getByTestId(`hours-error-${BRANCH_1}`)).toBeHidden();
  await expect(save).toBeEnabled();
  await editor.getByLabel('일요일 휴무').uncheck();
  await form.locator('input[name="maxPax"]').fill('40');

  await save.click();
  await expect(page.getByText('왕비집 명동중앙점 설정을 저장했습니다.')).toBeVisible();
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({ maxPax: 40 });
  const puts = calls.filter((c) => c.url.includes(`/branches/${BRANCH_1}/operating-hours`));
  expect(puts).toHaveLength(1);
  const sent = (puts[0]!.body as { hours: Array<{ dayOfWeek: number; openTime: string; isClosed: boolean }> }).hours;
  expect(sent).toHaveLength(7);
  expect(sent.filter((h) => h.openTime === '10:00').map((h) => h.dayOfWeek)).toEqual([1]);
  expect(sent.find((h) => h.dayOfWeek === 0)!.isClosed).toBe(false);
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
});

test('operating hours: an hours-only edit marks the page dirty, shows the banner and asks before leaving', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/branches/*', async (r) => {
    patches.push(r.request().postDataJSON());
    await r.fulfill({ json: { data: {} } });
  });
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const editor = page.getByTestId(`hours-${BRANCH_1}`);
  await editor.getByLabel('화요일 브레이크 종료').fill('16:30');
  await expect(page.getByTestId('settings-page')).toHaveAttribute('data-dirty', 'true');
  await expect(page.getByTestId('unsaved-banner')).toHaveText('저장하지 않은 변경 사항이 있습니다.');
  // Sticky: still on screen at the bottom of the page, and never over the top bar / sidebar.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByTestId('unsaved-banner')).toBeInViewport();
  const banner = (await page.getByTestId('unsaved-banner').boundingBox())!;
  for (const id of ['topbar', 'gnb']) {
    const gnb = (await page.getByTestId(id).boundingBox())!;
    const overlaps =
      banner.x < gnb.x + gnb.width - 1 && gnb.x < banner.x + banner.width - 1 && banner.y < gnb.y + gnb.height - 1 && gnb.y < banner.y + banner.height - 1;
    expect(overlaps, id).toBe(false);
  }

  await page.getByTestId('branch-back-to-list').click();
  await answerConfirm(page, false, '저장하지 않은 변경 사항');
  await expect(page).toHaveURL(new RegExp(`branch=${BRANCH_1}`));
  await expect(editor.getByLabel('화요일 브레이크 종료')).toHaveValue('16:30');

  // Hours only: no PATCH, one PUT; the banner goes away.
  await page.getByTestId(`branch-form-${BRANCH_1}`).getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('왕비집 명동중앙점 설정을 저장했습니다.')).toBeVisible();
  expect(patches).toHaveLength(0);
  expect(calls.filter((c) => c.url.includes('/operating-hours'))).toHaveLength(1);
  await expect(page.getByTestId('unsaved-banner')).toHaveCount(0);
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
});

test('operating hours: a failed PUT says hours were not saved and keeps the edits', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/branches/*', async (r) => {
    patches.push(r.request().postDataJSON());
    await r.fulfill({ json: { data: {} } });
  });
  await page.route('**/api/v1/admin/branches/*/operating-hours', (r) =>
    r.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'boom' } } }),
  );
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const form = page.getByTestId(`branch-form-${BRANCH_1}`);
  await form.locator('input[name="maxPax"]').fill('40');
  await form.getByLabel('수요일 영업 종료').fill('21:00');
  await form.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByTestId('settings-toast')).toContainText('지점 정보는 저장했지만 영업시간은 저장하지 못했습니다');
  expect(patches).toHaveLength(1);
  await expect(form.getByLabel('수요일 영업 종료')).toHaveValue('21:00');
  await expect(page.getByTestId('unsaved-banner')).toBeVisible();
});

test('branch save: the form locks while saving and a double click sends one PUT', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.route('**/api/v1/admin/branches/*', (r) => r.fulfill({ json: { data: {} } }));
  let release!: () => void;
  const held = new Promise<void>((res) => (release = res));
  const puts: string[] = [];
  await page.route('**/api/v1/admin/branches/*/operating-hours', async (r) => {
    puts.push(r.request().url());
    await held;
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const form = page.getByTestId(`branch-form-${BRANCH_1}`);
  await form.getByLabel('수요일 영업 종료').fill('21:00');
  await form.getByRole('button', { name: '저장', exact: true }).dblclick();

  const busy = form.getByRole('button', { name: '저장 중...' });
  await expect(busy).toBeDisabled();
  await expect(form.locator('input[name="maxPax"]')).toBeDisabled();
  await expect(form.getByLabel('수요일 영업 종료')).toBeDisabled();
  await expect.poll(() => puts.length).toBe(1);

  release();
  await expect(page.getByText('왕비집 명동중앙점 설정을 저장했습니다.')).toBeVisible();
  // Saved = nothing left to save: the form unlocks and [저장] stays off until the next edit.
  await expect(form.getByRole('button', { name: '저장', exact: true })).toBeDisabled();
  await expect(form.locator('input[name="maxPax"]')).toBeEnabled();
  expect(puts).toHaveLength(1);
  await expect(page.getByTestId('unsaved-banner')).toHaveCount(0);
});

test('VIEWER: only 예약 목록·캘린더 — no 통계·설정 menus, and their URLs go to the list', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'VIEWER', branchIds: [BRANCH_1] });
  await mockSettingsApi(page);
  await page.goto('/reservations');
  if (test.info().project.name.startsWith('mobile')) await page.getByTestId('gnb-drawer-btn').click();
  await expect(page.getByTestId('nav-calendar')).toBeVisible();
  await expect(page.getByTestId('nav-analytics')).toHaveCount(0);
  await expect(page.getByTestId('nav-settings')).toHaveCount(0);
  await expect(page.getByTestId('tab-stats')).toHaveCount(0);
  await expect(page.getByTestId('tab-settings')).toHaveCount(0);
  for (const path of ['/settings/slots', '/settings?tab=mail', '/settings?tab=branches', '/stats/reservations', '/analytics']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/reservations(\?|$)/);
  }
});

test('MANAGER: 메일 템플릿 read-only, no 서명 관리·공휴일 관리 tabs', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await mockSettingsApi(page);
  await page.goto('/settings/mail');
  await chooseOption(page.getByTestId('mail-template-select'), 't1');
  await expect(page.getByTestId('mail-template-select')).toContainText('대체 지점 안내');
  await expect(page.getByText('읽기 전용').first()).toBeVisible();
  await expect(page.getByText('새 수동 메일 템플릿 추가')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '삭제' })).toHaveCount(0);
  await expect(page.getByTestId('settings-tab-signature')).toHaveCount(0);
  await expect(page.getByTestId('settings-tab-holidays')).toHaveCount(0);
  for (const hidden of ['signature', 'holidays']) {
    await page.goto(`/settings/${hidden}`);
    await expect(page).toHaveURL(/\/settings\/slots$/);
  }
});

test('holidays tab: admin override badge, sync result counts, sync failure message', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.route('**/api/v1/admin/holidays?year=*', (route) =>
    route.fulfill({
      json: {
        data: [
          { holidayDate: '2026-12-25', name: '성탄절', source: 'API', isActive: false, adminOverride: true },
          { holidayDate: '2026-10-03', name: '개천절', source: 'API', isActive: true, adminOverride: false },
        ],
      },
    }),
  );
  const syncResponses = [
    { status: 200, json: { data: { syncedCount: 15, deactivatedCount: 1 } } },
    { status: 502, json: { error: { code: 'HOLIDAY_SYNC_FAILED', message: 'upstream' } } },
  ];
  await page.route('**/api/v1/admin/holidays/sync', (route) => route.fulfill(syncResponses.shift()!));
  await page.goto('/settings?tab=holidays');
  await expect(page.getByTestId('holiday-admin-override')).toHaveCount(1);
  await expect(page.getByTestId('holiday-admin-override')).toHaveText('관리자 지정');
  // 활성 is a pill switch (role=switch), on = blue.
  await expect(page.getByTestId('holiday-active-2026-12-25')).not.toBeChecked();
  await expect(page.getByTestId('holiday-active-2026-10-03')).toBeChecked();
  await expect(page.getByTestId('holiday-active-2026-10-03')).toHaveAttribute('role', 'switch');
  expect(await page.getByTestId('holiday-active-2026-10-03').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(0, 122, 255)');
  const sync = page.getByRole('button', { name: '공휴일 API 동기화' });
  await sync.click();
  await expect(page.getByText('추가·갱신 15건, 비활성화 1건')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('holidays.png') });
  await sync.click();
  await expect(page.getByText('다음 정기 실행에서 자동으로 재시도')).toBeVisible();
});

test('slots tab: close warning with booked count, apply defaults to several branches, switch branch', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  const eff = (branchId: string, date: string, booked: number) => ({
    branchId,
    date,
    slots: [
      { slotTime: '12:00', effectiveCapacity: 1, bookedTeams: 0, source: 'DEFAULT', reason: null },
      { slotTime: '15:30', effectiveCapacity: 0, bookedTeams: 0, source: 'OPERATING_HOURS', reason: null },
      { slotTime: '18:00', effectiveCapacity: 2, bookedTeams: booked, source: branchId === BRANCH_2 ? 'OVERRIDE' : 'DEFAULT', reason: '단체' },
    ],
  });
  await page.route('**/api/v1/admin/slots/effective**', (route) => {
    const u = new URL(route.request().url());
    const ids = (u.searchParams.get('branchIds') ?? '').split(',');
    const date = u.searchParams.get('dateFrom')!;
    return route.fulfill({ json: { data: ids.map((id) => eff(id, date, id === BRANCH_1 ? 2 : 1)) } });
  });
  await page.goto('/settings?tab=slots');

  // Close warning: 18:00 holds 2 bookings at 명동중앙점; dismiss keeps the dialog and sends nothing.
  await page.getByTestId('open-batch-override-btn').click();
  const patchesBefore = calls.filter((c) => c.method === 'PATCH').length;
  await page.getByTestId('hour-toggle-18').click();
  await page.getByTestId('slot-cap-18:00').fill('0');
  await page.getByTestId('override-save-btn').click();
  const warning = page.getByTestId('confirm-dialog');
  await expect(warning).toContainText('기존 점유(확정 + 결제 진행 중) 2건');
  await expect(warning).toContainText('18:00 — 2팀');
  await expect(warning).toContainText('자동 취소되지 않으며');
  await answerConfirm(page, false);
  await expect(page.getByTestId('override-dialog')).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH').length).toBe(patchesBefore);
  await page.getByTestId('override-save-btn').click();
  await answerConfirm(page, true);
  await expect(page.getByTestId('override-dialog')).toBeHidden();
  expect(calls.filter((c) => c.method === 'PATCH').length).toBe(patchesBefore + 1);

  // Defaults applied to the other branch too: one PUT per branch.
  await page.getByTestId('edit-defaults-btn').click();
  await page.getByTestId('apply-to-branches').getByLabel('왕비집 종로점').check();
  await page.getByTestId('save-defaults-btn').click();
  await answerConfirm(page, true, '왕비집 종로점');
  await expect(page.getByText('기본 슬롯을 저장했습니다 (2개 지점).')).toBeVisible();
  const puts = calls.filter((c) => c.method === 'PUT' && c.url.includes('/slots/defaults'));
  expect(puts.map((c) => new URL(c.url).searchParams.get('branchId'))).toEqual([BRANCH_1, BRANCH_2]);
  expect(puts[0]!.body).toEqual(puts[1]!.body);

  // Switching branch with an unsaved draft asks first; cancel keeps the branch, confirm shows the other one.
  const branchSelect = page.getByTestId('slots-branch-select');
  await page.getByTestId('edit-defaults-btn').click();
  await branchSelect.click();
  await openList(branchSelect).getByRole('option', { name: '왕비집 종로점' }).click();
  await answerConfirm(page, false);
  await expect(branchSelect).toHaveText('왕비집 명동중앙점');
  await expect(page.getByTestId('save-defaults-btn')).toBeVisible();
  const loaded = page.waitForRequest((r) => r.url().includes(`/slots/defaults?branchId=${BRANCH_2}`));
  await branchSelect.click();
  await openList(branchSelect).getByRole('option', { name: '왕비집 종로점' }).click();
  await answerConfirm(page, true);
  await loaded;
  await expect(branchSelect).toHaveText('왕비집 종로점');
  await expect(page.getByTestId('edit-defaults-btn')).toBeVisible();
  await page.getByTestId('open-batch-override-btn').click();
  await expect(page.getByTestId('override-target')).toContainText('왕비집 종로점');
});

test('slots tab: an account with no accessible branch gets a message, no editor', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [] });
  await mockSettingsApi(page);
  await page.goto('/settings?tab=slots');
  await expect(page.getByTestId('slots-no-branch')).toHaveText('접근할 수 있는 지점이 없습니다.');
  await expect(page.getByTestId('edit-defaults-btn')).toHaveCount(0);
  await expect(page.getByTestId('open-batch-override-btn')).toHaveCount(0);
});

test('MANAGER: only assigned branch is editable', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await mockSettingsApi(page);
  await page.goto('/settings?tab=branches');
  // Registering a branch and the booking-site order are ADMIN-only.
  await expect(page.getByTestId('create-branch-btn')).toHaveCount(0);
  await expect(page.getByTestId('branch-order-edit')).toHaveCount(0);
  await expect(page.getByTestId('branch-map-link')).toHaveCount(0);
  await page.getByTestId(`branch-row-${BRANCH_1}`).click();
  await expect(page.getByTestId(`branch-form-${BRANCH_1}`).getByRole('button', { name: '저장', exact: true })).toBeVisible();
  // One branch at a time: back to the list, open the unassigned branch.
  await page.getByTestId('branch-back-to-list').click();
  await page.getByTestId(`branch-row-${BRANCH_2}`).click();
  await expect(page.getByTestId(`branch-form-${BRANCH_1}`)).toHaveCount(0);
  await expect(page.getByTestId(`branch-form-${BRANCH_2}`).getByText('읽기 전용')).toBeVisible();
  await expect(page.getByTestId(`branch-form-${BRANCH_2}`).getByRole('button', { name: '저장', exact: true })).toHaveCount(0);

  await clickNav(page, 'settings-tab-slots');
  await expect(page.getByTestId('edit-defaults-btn')).toBeVisible();
  // Only assigned branches are offered.
  const branchSelect = page.getByTestId('slots-branch-select');
  await branchSelect.click();
  await expect(openList(branchSelect).getByRole('option')).toHaveText(['왕비집 명동중앙점']);
});

const LONG_DETAILS = `PayPal capture failed: ${'INSTRUMENT_DECLINED — the instrument presented was declined. '.repeat(12)}END-OF-DETAILS`;

test('activity logs: URL-synced filters, full detail dialog, reservation link', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const requests: string[] = [];
  await page.route('**/api/v1/admin/activity-logs**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({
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
            changesJson: { pax: { before: 4, after: 6 }, manageToken: { before: 'x', after: 'y' } },
            details: LONG_DETAILS,
            status: 'SUCCESS',
          },
        ],
        meta: { page: 1, pageSize: 50, total: 120, totalPages: 3 },
      },
    });
  });

  await page.goto('/activity-logs');
  await chooseOption(page.getByTestId('logs-actor-filter'), 'ADMIN');
  await expect(page).toHaveURL(/actorType=ADMIN/);
  await page.getByTestId('logs-action-filter').fill('reservation_update');
  await page.getByTestId('logs-action-filter').press('Enter');
  await expect(page).toHaveURL(/action=RESERVATION_UPDATE/);
  await page.getByTestId('logs-next-page').click();
  await expect(page).toHaveURL(/page=2/);
  await expect.poll(() => requests.at(-1)).toContain('page=2');
  const last = new URL(requests.at(-1)!);
  expect(last.searchParams.get('actorType')).toBe('ADMIN');
  expect(last.searchParams.get('action')).toBe('RESERVATION_UPDATE');
  expect(last.searchParams.get('page')).toBe('2');

  // reload keeps filters
  await page.reload();
  await expect(page.getByTestId('logs-actor-filter')).toHaveAttribute('data-value', 'ADMIN');

  // Detail dialog: full details text + diff, sensitive key hidden, ESC closes
  await page.getByTestId('log-row-log-1').locator('td').nth(2).click();
  const detail = page.getByTestId('log-detail');
  await expect(detail.getByTestId('log-detail-details')).toHaveText(LONG_DETAILS);
  const box = await detail.getByTestId('log-detail-details').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(box.sw).toBeLessThanOrEqual(box.cw + 1); // wrapped, not clipped horizontally
  await expect(detail.getByTestId('log-detail-changes')).toContainText('pax');
  await expect(detail.getByTestId('log-detail-changes')).not.toContainText('manageToken');
  await expect(detail).toContainText('203.0.113.10');
  await expect(detail).toContainText('2026-12-24 19:15:00');
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();

  // Reservation link opens the drawer over the logs; closing returns to the filtered logs
  await page.getByTestId('log-row-log-1').locator('td').nth(2).click();
  await detail.getByTestId('log-detail-reservation-link').click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}(\\?[^/]*)?$`));
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/activity-logs\?.*actorType=ADMIN/);
});

test('reservation drawer: full notification timeline with detail view', async ({ page }) => {
  const longError = `Brevo 400: ${'invalid recipient domain, message rejected by upstream relay; '.repeat(10)}TAIL`;
  const emailLogs = Array.from({ length: 7 }, (_, i) => ({
    id: `e${i}`,
    templateId: null,
    systemTemplateCode: 'BOOKING_CONFIRMED',
    recipientEmail: 'jane@example.com',
    subject: 'Your reservation',
    provider: 'brevo',
    status: i === 0 ? 'FAILED' : 'SENT',
    errorMessage: i === 0 ? longError : null,
    sentAt: null,
    bouncedAt: null,
    createdAt: `2026-12-0${i + 1}T00:00:00.000Z`,
  }));
  const telegramLogs = [
    { id: 't1', targetType: 'HQ', eventType: 'RESERVATION_CREATED', status: 'SENT', errorMessage: null, sentAt: null, createdAt: '2026-11-30T00:00:00.000Z' },
  ];
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true, reservationExtra: { emailLogs, telegramLogs } });
  await page.goto(`/reservations/${RES_1}`);
  const drawer = page.getByTestId('reservation-drawer');
  await expect(drawer.getByTestId('last-sent-summary')).toHaveCount(0);
  await expect(drawer.getByTestId('notification-log-item')).toHaveCount(5);
  await drawer.getByTestId('notification-log-toggle').click();
  await expect(drawer.getByTestId('notification-log-item')).toHaveCount(8);
  await expect(drawer.getByTestId('notification-log-item').last()).toContainText('[TG:HQ]');

  await drawer.getByTestId('notification-log-item').filter({ hasText: 'TAIL' }).click();
  const detail = page.getByTestId('notification-log-detail');
  await expect(detail.getByText(longError, { exact: true })).toBeVisible();
  await expect(detail.getByTestId('notification-log-detail-json')).toContainText('"provider": "brevo"');

  // ESC closes the detail first, then the drawer
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

for (const role of ['ADMIN', 'VIEWER'] as const) {
test(`reservation drawer: non-super ${role} sees the mail list (summary rows, no detail modal) and no Telegram rows`, async ({ page }) => {
  await mockConsoleApi(page, {
    authed: true,
    role,
    reservationExtra: {
      lastEmailSentAt: '2026-12-05T03:04:00.000Z',
      lastTelegramSentAt: null,
      // Non-super shape: summary fields only, no Telegram logs.
      emailLogs: [
        { id: 'm1', status: 'DELIVERED', systemTemplateCode: 'BOOKING_CONFIRMED', templateId: null, sentAt: '2026-12-05T03:04:00.000Z', createdAt: '2026-12-05T03:04:00.000Z' },
        { id: 'm0', status: 'SENT', systemTemplateCode: null, templateId: 'tpl-move', altBranchId: BRANCH_2, sentAt: '2026-12-05T02:00:00.000Z', createdAt: '2026-12-05T02:00:00.000Z' },
        { id: 'mx', status: 'SENT', systemTemplateCode: null, templateId: null, sentAt: '2026-12-05T01:00:00.000Z', createdAt: '2026-12-05T01:00:00.000Z' },
      ],
      telegramLogs: [],
    },
  });
  // Names come from the template lists, matched by system code / template id.
  await page.route('**/api/v1/admin/mail-templates', (r) => r.fulfill({ json: { data: [{ id: 'tpl-move', name: '지점 변경 문의' }] } }));
  await page.route('**/api/v1/admin/system-mail-templates', (r) =>
    r.fulfill({ json: { data: [{ id: 'sys-1', code: 'BOOKING_CONFIRMED', name: '예약 확정' }] } }),
  );
  await page.goto(`/reservations/${RES_1}`);
  const drawer = page.getByTestId('reservation-drawer');
  await expect(drawer.getByTestId('last-email-sent-at')).toHaveText('2026-12-05 12:04:00');
  // Telegram is automatic only: no manual resend, no Telegram status or last-sent line.
  await expect(drawer.getByTestId('last-sent-summary')).not.toContainText('텔레그램');
  await expect(drawer.getByTestId('tg-resend-btn')).toHaveCount(0);
  await expect(drawer.getByTestId('drawer-tg-status')).toHaveCount(0);
  await expect(drawer.getByTestId('notification-log-item')).toHaveCount(3);
  await expect(drawer.getByTestId('notification-log-item').nth(1)).toContainText('[메일] 지점 변경 문의 (대체 지점: 왕비집 종로점)');
  // A log whose custom template was deleted (templateId nulled) reads as 수동 메일.
  await expect(drawer.getByTestId('notification-log-item').last()).toContainText('[메일] 수동 메일');
  const item = drawer.getByTestId('notification-log-item').first();
  await expect(item).toContainText('[메일] 예약 확정');
  await expect(item).toContainText('DELIVERED');
  await expect(item).not.toContainText('→');
  await expect(drawer.getByTestId('notification-log-timeline').getByRole('button')).toHaveCount(0);
  await item.click();
  await expect(page.getByTestId('notification-log-detail')).toHaveCount(0);
  await expect(drawer.getByText('[TG:')).toHaveCount(0);
});
}

test('activity logs: default last-7-days period, target/status/search/date filters in URL and request', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const requests: URL[] = [];
  await page.route('**/api/v1/admin/activity-logs**', (route) => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: { data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } } });
  });
  await page.goto('/activity-logs');
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const first = requests.at(-1)!;
  const from = first.searchParams.get('dateFrom')!;
  const to = first.searchParams.get('dateTo')!;
  expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(6);

  // Keyboard type-ahead: "res" jumps to RESERVATION, Enter selects.
  await page.getByTestId('logs-target-filter').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('res');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('logs-target-filter')).toHaveAttribute('data-value', 'RESERVATION');
  await chooseOption(page.getByTestId('logs-status-filter'), 'FAILURE');
  // A fixed date that is never the rolling 7-day default (a default value is not written to the URL).
  await page.getByTestId('logs-date-from').fill('2026-11-01');
  await page.getByTestId('logs-search-filter').fill('jane');
  await page.getByTestId('logs-search-filter').press('Enter');
  await expect(page).toHaveURL(/targetType=RESERVATION/);
  await expect(page).toHaveURL(/status=FAILURE/);
  await expect(page).toHaveURL(/dateFrom=2026-11-01/);
  await expect(page).toHaveURL(/search=jane/);
  await expect.poll(() => requests.at(-1)!.searchParams.get('search')).toBe('jane');
  const q = requests.at(-1)!.searchParams;
  expect(q.get('targetType')).toBe('RESERVATION');
  expect(q.get('status')).toBe('FAILURE');
  expect(q.get('dateFrom')).toBe('2026-11-01');

  await page.getByTestId('logs-period-toggle').click();
  await expect(page).toHaveURL(/period=all/);
  await expect.poll(() => requests.at(-1)!.searchParams.has('dateFrom')).toBe(false);
});

test('settings: unsaved branch edit confirms before leaving; dismiss stays, accept leaves', async ({ page }) => {
  test.skip(test.info().project.name.startsWith('mobile'), 'top nav links are desktop-only');
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const form = page.getByTestId(`branch-form-${BRANCH_1}`);
  await form.locator('input[name="maxPax"]').fill('40');
  await expect(page.getByTestId('settings-page')).toHaveAttribute('data-dirty', 'true');

  await clickNav(page, 'nav-calendar');
  await answerConfirm(page, false, '저장하지 않은 변경 사항');
  await expect(page).toHaveURL(/\/settings/);

  // Switching settings tabs asks too.
  await clickNav(page, 'settings-tab-mail');
  await answerConfirm(page, false);
  await expect(page).toHaveURL(/\/settings\/branches/);
  // Focus goes back to the control that asked.
  await expect(page.getByTestId('settings-tab-mail')).toBeFocused();

  await clickNav(page, 'nav-calendar');
  await answerConfirm(page, true);
  await expect(page).toHaveURL(/\/calendar/);
});

test('settings: dirty override dialog confirms on ESC; mail draft confirms on tab switch', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  // An in-app history entry to go Back to.
  await page.goto('/settings?tab=holidays');
  await clickNav(page, 'settings-tab-slots');
  await page.getByTestId('open-batch-override-btn').click();
  const dialog = page.getByTestId('override-dialog');
  // Untouched dialog closes without asking.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByTestId('open-batch-override-btn').click();
  // The top names the branch and date, and follows the range picked inside.
  await dialog.getByLabel('시작 날짜').fill('2026-12-29');
  await dialog.getByLabel('종료 날짜').fill('2026-12-29');
  await expect(dialog.getByTestId('override-target')).toHaveText('왕비집 명동중앙점 · 2026-12-29 (화)');
  await dialog.getByLabel('종료 날짜').fill('2026-12-31');
  await expect(dialog.getByTestId('override-target')).toHaveText('왕비집 명동중앙점 · 2026-12-29 (화) ~ 2026-12-31 (목)');
  await page.screenshot({ path: test.info().outputPath('override-target.png') });
  await dialog.getByLabel('종료 날짜').fill('2026-12-01');
  await expect(dialog.getByTestId('override-target')).toHaveText('왕비집 명동중앙점 · 날짜 범위를 확인해 주세요');
  await page.getByTestId('override-capacity').fill('3');
  await page.keyboard.press('Escape');
  await answerConfirm(page, false);
  await expect(dialog).toBeVisible();
  // ESC on the confirm itself cancels it and leaves the override dialog open.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  // A destructive ask starts on cancel, so a held Enter keeps editing; confirming takes an explicit choice.
  await expect(page.getByTestId('confirm-dialog-cancel')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  // ESC on the dialog asks, then Back asks the same question: one dialog, one answer for both.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(1);
  await answerConfirm(page, true);
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/settings\/holidays/);

  await clickNav(page, 'settings-tab-mail');
  await page.getByTestId('mail-template-new').click();
  await page.getByPlaceholder('템플릿 이름 (예: 대체 지점 안내)').fill('초안');
  await clickNav(page, 'settings-tab-holidays');
  await answerConfirm(page, false);
  await expect(page).toHaveURL(/\/settings\/mail/);
  await clickNav(page, 'settings-tab-holidays');
  await answerConfirm(page, true);
  await expect(page).toHaveURL(/\/settings\/holidays/);
  await clickNav(page, 'settings-tab-mail');
  // The discarded draft is gone: back on the first template, and a new form starts empty.
  await expect(page.getByTestId('mail-system-info')).toBeVisible();
  await page.getByTestId('mail-template-new').click();
  await expect(page.getByPlaceholder('템플릿 이름 (예: 대체 지점 안내)')).toHaveValue('');
});

const editorBody = (page: Page) => page.locator('[data-testid="rich-editor"] .jodit-wysiwyg');
const sourceArea = (page: Page) => page.locator('[data-testid="rich-editor"] .jodit-source textarea');
const sourceToggle = (page: Page) => page.locator('[data-testid="rich-editor"] .jodit-toolbar-button_source button');
const insertPreset = async (page: Page, key: string) => {
  await page.locator('[data-testid="rich-editor"] .jodit-toolbar-button_presets button').click();
  await page.locator(`[data-preset="${key}"]`).click();
};
const NO_EDITOR_MARKUP = /data-var|contenteditable|data-if-hint|title=/;
const subject = (page: Page) => page.getByTestId('mail-subject');
const openVars = (page: Page) => page.getByTestId('mail-var-add').click();
/** Open the variable picker and insert one variable at the caret. */
const pickVar = async (page: Page, key: string) => {
  await openVars(page);
  await page.getByTestId(`mail-var-${key}`).click();
  await expect(page.getByTestId('mail-template-vars')).toHaveCount(0);
};
const cellMenu = async (page: Page, cell: string, button: 'addcolumn' | 'addrow', item: string) => {
  const td = editorBody(page).locator('td', { hasText: cell });
  // Centre it so the mobile bottom nav can't cover it; force: the previous cell popup may overlap the cell.
  await td.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await td.click({ force: true });
  await page.locator(`.jodit-popup .jodit-toolbar-button_${button} button`).first().click();
  await page.getByText(item, { exact: true }).click();
};

test('mail templates: variable panel (subject/body), presets, live preview, alt-branch auto flag, edit and confirmed delete', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  await page.goto('/settings?tab=mail');
  const editor = page.getByTestId('mail-template-editor');
  // First visit shows the first template in the list; a new one starts from the button beside the dropdown.
  await expect(page.getByTestId('mail-system-info')).toBeVisible();
  await page.getByTestId('mail-template-new').click();
  await expect(editor.getByText('새 수동 메일 템플릿 추가')).toBeVisible();
  await expect(editorBody(page)).toBeVisible();
  // Placeholder is drawn inside the body (CSS) only while it is empty — no Jodit overlay.
  await expect(editorBody(page)).toHaveAttribute('data-empty');
  await expect(page.locator('.jodit-placeholder')).toHaveCount(0);

  await page.getByPlaceholder('템플릿 이름 (예: 대체 지점 안내)').fill('지점 변경 문의');
  // The caret is in the template name: variables cannot be added there.
  await expect(page.getByTestId('mail-var-add')).toBeDisabled();
  // Subject: one-line plain text; variables show as badges, Enter is ignored, & and < stay characters.
  await subject(page).click();
  await page.keyboard.type('Hi & <b> ');
  await page.keyboard.press('Enter');
  await openVars(page);
  await expect(page.getByTestId('mail-var-customer_name')).toHaveText('customer_name');
  await expect(page.getByTestId('mail-var-customer_name')).toHaveAttribute('title', '고객명');
  await page.getByTestId('mail-var-customer_name').click(); // caret is in the subject
  await expect(page.getByTestId('mail-template-vars')).toHaveCount(0); // closes after inserting
  await expect(subject(page).locator('span[data-var="customer_name"]')).toHaveText('customer_name');
  await expect(subject(page)).toHaveText('Hi & <b> customer_name');
  // Legacy block tokens and system-only computed paragraphs are not offered for manual templates.
  await openVars(page);
  for (const key of ['reservation_details', 'manage_button', 'deposit_notice', 'cancel_reason', 'change_summary']) {
    await expect(page.getByTestId(`mail-var-${key}`)).toHaveCount(0);
  }
  await page.getByTestId('mail-var-search').fill('alt_');
  await expect(page.getByTestId('mail-var-customer_name')).toHaveCount(0);
  await expect(page.getByTestId('mail-var-alt_branch_name_en')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mail-template-vars')).toHaveCount(0);

  await editorBody(page).click({ position: { x: 5, y: 5 } });
  await page.keyboard.type('Try ');
  await pickVar(page, 'alt_branch_name_en'); // caret is in the body
  await expect(editorBody(page).locator('span[data-var="alt_branch_name_en"]')).toHaveText('alt_branch_name_en');
  await expect(subject(page)).toHaveText('Hi & <b> customer_name');
  // No "alt branch required" checkbox: it is derived from the alt-branch variable on save (asserted on the POST below).
  await expect(editor.getByRole('checkbox', { name: /대체 지점/ })).toHaveCount(0);

  // 블록 preset inserts editable HTML; the href token stays raw (no badge inside attributes).
  await insertPreset(page, 'manage_button');
  const button = editorBody(page).locator('a', { hasText: 'Manage / Modify Reservation' });
  await expect(button).toHaveAttribute('href', '[[manage_url]]');

  await expect(page.getByTestId('mail-preview-subject')).toHaveText('Hi & <b> Jane Doe');
  await expect(page.getByTestId('mail-preview-frame')).toHaveAttribute('sandbox', '');
  await expect(page.frameLocator('[data-testid="mail-preview-frame"]').getByText(/\[\[alt_branch_name_en\]\]/)).toBeVisible();

  await editor.getByRole('button', { name: '등록' }).click();
  await expect(page.getByText('메일 템플릿을 등록했습니다.')).toBeVisible();
  const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/mail-templates'))!.body as Record<string, string>;
  expect(post).toMatchObject({ name: '지점 변경 문의', subject: 'Hi & <b> [[customer_name]]', requiresAltBranch: true });
  expect(post.bodyHtml).toMatch(/Try(&nbsp;| )\[\[alt_branch_name_en\]\]/);
  expect(post.bodyHtml).toContain('href="[[manage_url]]"');
  expect(post.bodyHtml).not.toMatch(NO_EDITOR_MARKUP);

  // Source view shows raw tokens; a variable click inserts the raw token at the textarea caret.
  await sourceToggle(page).click();
  await expect(sourceArea(page)).toHaveValue(/\[\[alt_branch_name_en\]\]/);
  await expect(sourceArea(page)).not.toHaveValue(NO_EDITOR_MARKUP);
  await sourceArea(page).fill('<p>Raw </p>');
  await pickVar(page, 'pax');
  await expect(sourceArea(page)).toHaveValue('<p>Raw </p>[[pax]]');
  await sourceToggle(page).click();
  await expect(editorBody(page).locator('span[data-var="pax"]')).toBeVisible();

  const templateSelect = page.getByTestId('mail-template-select');
  await templateSelect.click();
  await openList(templateSelect).locator('[role="option"][data-value="t1"]').click();
  await answerConfirm(page, true); // discard the unsaved source edit
  await expect(templateSelect).toHaveAttribute('data-value', 't1');
  await expect(editorBody(page)).toHaveText('Hello');
  await expect(editorBody(page)).not.toHaveAttribute('data-empty');
  await expect(editor.getByRole('button', { name: '저장' })).toBeDisabled();
  await page.getByTestId('mail-template-active').uncheck();
  await editor.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('메일 템플릿을 저장했습니다.')).toBeVisible();
  expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ isActive: false, bodyHtml: '<p>Hello</p>' });

  await editor.getByRole('button', { name: '삭제' }).click();
  const dialog = page.getByTestId('mail-template-delete-dialog');
  await expect(dialog).toContainText('대체 지점 안내');
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  await page.getByTestId('mail-template-delete-confirm').click();
  await expect(dialog).toBeHidden();
  expect(calls.find((c) => c.method === 'DELETE')!.url).toContain('/mail-templates/t1');
});

test('mail templates: system templates edit subject/body only, data-if rows kept, load defaults, PUT', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await mockSettingsApi(page);
  await page.goto('/settings?tab=mail');
  await expect(page.getByText('수정됨')).toHaveCount(0); // one DB copy: no default/customized state any more
  await chooseOption(page.getByTestId('mail-template-select'), 'sys:BOOKING_CONFIRMED');
  await expect(page.getByTestId('mail-template-select')).toContainText('자동');

  const editor = page.getByTestId('mail-template-editor');
  await expect(page.getByTestId('mail-system-info')).toContainText('예약이 확정되면');
  await expect(page.getByPlaceholder('템플릿 이름 (예: 대체 지점 안내)')).toHaveCount(0);
  await expect(editor.getByRole('button', { name: '삭제' })).toHaveCount(0);
  // Automatic mails can be switched off: on by default, sent along with the subject/body on save.
  await expect(page.getByTestId('mail-template-active')).toBeChecked();
  await page.getByTestId('mail-template-active').uncheck();
  await expect(editor.getByRole('checkbox', { name: /대체 지점/ })).toHaveCount(0);
  // Picker: only this template's variables; computed paragraph offered, legacy blocks hidden.
  await subject(page).click();
  await openVars(page);
  await expect(page.getByTestId('mail-var-deposit_notice')).toHaveAttribute('title', '예약금 안내 문단 (본문 전용)');
  await expect(page.getByTestId('mail-var-reservation_details')).toHaveCount(0);
  await expect(page.getByTestId('mail-var-manage_button')).toHaveCount(0);
  await expect(page.getByTestId('mail-var-pax')).toHaveCount(0);
  // cancel_reason is computed too and only offered where the template lists it (BOOKING_CANCELLED).
  await expect(page.getByTestId('mail-var-cancel_reason')).toHaveCount(0);
  // change_summary likewise only on BOOKING_MODIFIED.
  await expect(page.getByTestId('mail-var-change_summary')).toHaveCount(0);
  // Subject focused: a computed paragraph still goes to the body.
  await page.getByTestId('mail-var-deposit_notice').click();
  await expect(subject(page)).toHaveText('Booking confirmed');
  await expect(editorBody(page).locator('span[data-var="deposit_notice"]')).toBeVisible();

  const row = editorBody(page).locator('tr[data-if="notes"]');
  await expect(row).toHaveAttribute('title', 'notes 값이 없으면 메일에서 숨김');
  await expect(editorBody(page).locator('span[data-var="reservation_code"]')).toBeVisible();

  // Preview renders with the system code.
  await expect.poll(() => calls.some((c) => c.url.endsWith('/preview') && (c.body as { systemCode?: string }).systemCode === 'BOOKING_CONFIRMED')).toBe(true);

  // Table tools: clicking a cell opens the cell popup; new column/row keep the row's inline style, data-if stays put.
  await cellMenu(page, 'Reservation Code', 'addcolumn', '다음 열에 삽입');
  await cellMenu(page, 'Reservation Code', 'addrow', '아래 행에 삽입');
  await expect(editorBody(page).locator('tr')).toHaveCount(3);
  await expect(editorBody(page).locator('tr').first().locator('td')).toHaveCount(3);
  // 값 없으면 숨김: a row toggle; the condition is the variables the row shows. Rows without variables can't use it.
  const toggleHide = async (cell: string) => {
    await editorBody(page).locator('h2').click(); // leave the table so the previous cell popup closes
    const td = editorBody(page).locator('td', { hasText: cell });
    await td.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await td.click({ force: true });
    await page.locator('.jodit-popup .jodit-toolbar-button_hideIfEmpty button').first().click();
  };
  await toggleHide('Reservation Code');
  await expect(editorBody(page).locator('tr[data-if="reservation_code"]')).toHaveAttribute('title', 'reservation_code 값이 없으면 메일에서 숨김');
  await toggleHide('Special Request'); // was on (preset): off
  await expect(editorBody(page).locator('tr[data-if="notes"]')).toHaveCount(0);
  await toggleHide('Special Request'); // on again, from the row's own variable
  await expect(editorBody(page).locator('tr[data-if="notes"]')).toHaveCount(1);
  // The new (empty) row has no variable: the toggle is disabled there.
  await editorBody(page).locator('h2').click();
  await editorBody(page).locator('tr').nth(1).locator('td').first().click({ force: true });
  await expect(page.locator('.jodit-popup .jodit-toolbar-button_hideIfEmpty button').first()).toBeDisabled();
  await page.keyboard.press('Escape');

  await editorBody(page).locator('h2').click({ position: { x: 3, y: 10 } });
  await page.keyboard.press('Home');
  await page.keyboard.type('Big ');
  // Subject badge round-trip: add a variable at the end of the subject.
  await subject(page).click();
  await page.keyboard.press('End');
  await pickVar(page, 'customer_name');
  await editor.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('자동 발송 메일을 저장했습니다.')).toBeVisible();
  const first = calls.find((c) => c.method === 'PUT')!;
  expect(first.url).toContain('/system-mail-templates/BOOKING_CONFIRMED');
  const body = (first.body as { bodyHtml: string }).bodyHtml;
  expect(body).toContain('Big Thanks [[customer_name]]');
  expect(body.match(/<tr/g)).toHaveLength(3);
  expect(body.match(/data-if="notes"/g)).toHaveLength(1); // the new row is not conditional
  expect(body).toContain('<tr data-if="reservation_code">'); // set from the cell menu, tooltip not saved
  expect(body).toContain('<tr data-if="notes">');
  expect(body).toContain('<td style="padding:8px 12px"><br></td>'); // new column cell copied its neighbour's style
  expect((first.body as { subject: string }).subject).toBe('Booking confirmed[[customer_name]]');
  expect((first.body as { isActive: boolean }).isActive).toBe(false);
  // Saved as inactive: "비활성 포함" ticks itself so the template stays in the dropdown (dimmed, with a badge).
  await expect(page.getByTestId('mail-template-show-inactive')).toBeChecked();
  await expect(page.getByTestId('mail-template-select')).toContainText('비활성');
  expect(body).toContain('[[reservation_code]]');
  expect(body).toContain('[[deposit_notice]]');
  expect(body).not.toMatch(NO_EDITOR_MARKUP);

  // No 기본값 불러오기 any more; 되돌리기 restores the saved copy without a request.
  await expect(page.getByTestId('mail-system-load-default')).toHaveCount(0);
  await expect(editor.getByRole('button', { name: '저장' })).toBeDisabled();
  await editorBody(page).locator('h2').click({ position: { x: 3, y: 10 } });
  await page.keyboard.press('Home');
  await page.keyboard.type('Oops ');
  await editor.getByRole('button', { name: '되돌리기' }).click();
  await expect(editorBody(page).locator('h2')).toHaveText('Big Thanks customer_name');
  await expect(editor.getByRole('button', { name: '저장' })).toBeDisabled();
  expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
});

test('mail templates: MANAGER sees system templates read-only', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER' });
  await mockSettingsApi(page);
  await page.goto('/settings?tab=mail');
  await chooseOption(page.getByTestId('mail-template-select'), 'sys:VISIT_REMINDER');
  const editor = page.getByTestId('mail-template-editor');
  await expect(editor.getByText('읽기 전용')).toBeVisible();
  await expect(editor.getByRole('button', { name: '저장' })).toHaveCount(0);
  await expect(page.getByTestId('mail-var-add')).toHaveCount(0);
  await expect(editorBody(page)).not.toHaveAttribute('contenteditable', 'true');
});

test('branches tab: pasting the Google Maps embed HTML keeps only the embed URL; tab names end with 관리', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const input = page.getByTestId(`branch-form-${BRANCH_1}`).locator('input[name="googleMapEmbedUrl"]');
  await input.fill('<iframe src="https://www.google.com/maps/embed?pb=!1m18&amp;hl=ko" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy"></iframe>');
  await expect(input).toHaveValue('https://www.google.com/maps/embed?pb=!1m18&hl=ko');
  await input.fill('https://www.google.com/maps/embed?pb=plain');
  await expect(input).toHaveValue('https://www.google.com/maps/embed?pb=plain');

  await expect(page.getByTestId('settings-tab-users')).toHaveText('사용자 관리');
  for (const tab of await page.locator('[data-testid^="settings-tab-"]:not([data-testid$="-migration"])').all()) await expect(tab).toHaveText(/ 관리$/);
});

test('payments tab (ADMIN): switching to Stripe needs a passing check and turns PayPal off; the active one has no off button', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const state = { paypal: true, stripe: false };
  let stripeCheckOk = false;
  const list = () => [
    { code: 'paypal', configured: true, enabled: state.paypal, checkedAt: null },
    { code: 'stripe', configured: true, enabled: state.stripe, checkedAt: state.stripe ? '2026-12-14T01:00:00.000Z' : null },
  ];
  await page.route('**/api/v1/admin/payment-providers', (r) => r.fulfill({ json: { data: list() } }));
  await page.route('**/api/v1/admin/payment-providers/*', async (r) => {
    const code = r.request().url().split('/').pop() as 'paypal' | 'stripe';
    const { enabled } = r.request().postDataJSON() as { enabled: boolean };
    if (code === 'stripe' && enabled && !stripeCheckOk) {
      await r.fulfill({ status: 422, json: { error: { code: 'PROVIDER_CHECK_FAILED', message: 'Connection check failed: Invalid API Key' } } });
      return;
    }
    state.paypal = code === 'paypal';
    state.stripe = code === 'stripe';
    await r.fulfill({ json: { data: list().find((p) => p.code === code) } });
  });

  await page.goto('/settings?tab=payments');
  await expect(page.getByTestId('payment-provider-state-paypal')).toHaveText('사용 중');
  await expect(page.getByTestId('payment-provider-state-stripe')).toHaveText('꺼짐');
  // The active provider cannot be switched off, only replaced.
  await expect(page.getByTestId('payment-provider-toggle-paypal')).toBeDisabled();
  await expect(page.getByTestId('payment-provider-paypal').getByRole('img', { name: 'PayPal' })).toHaveAttribute('src', '/brand/paypal.svg');

  await page.getByTestId('payment-provider-toggle-stripe').click();
  await expect(page.getByText('연동 확인에 실패해 켜지 않았습니다. 서버의 API 키를 확인해 주세요. (Connection check failed: Invalid API Key)')).toBeVisible();
  await expect(page.getByTestId('payment-provider-state-stripe')).toHaveText('꺼짐');

  stripeCheckOk = true;
  await page.getByTestId('payment-provider-toggle-stripe').click();
  await expect(page.getByTestId('payment-provider-state-stripe')).toHaveText('사용 중');
  await expect(page.getByTestId('payment-provider-stripe')).toContainText('마지막 연동 확인: 2026-12-14 10:00:00');
  // One at a time: PayPal went off with the switch, and Stripe is now the one without an off button.
  await expect(page.getByTestId('payment-provider-state-paypal')).toHaveText('꺼짐');
  await expect(page.getByTestId('payment-provider-toggle-stripe')).toBeDisabled();
  await page.getByTestId('payment-provider-toggle-paypal').click();
  await expect(page.getByTestId('payment-provider-state-paypal')).toHaveText('사용 중');
  await expect(page.getByTestId('payment-provider-state-stripe')).toHaveText('꺼짐');
});

test('PayPal guard: turning PayPal on while the global booking window is over 21 days is refused with a pointer to the booking policy', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.route('**/api/v1/admin/payment-providers/*', (r) =>
    r.fulfill({
      status: 409,
      json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED', maxAdvanceDays: 21 } } },
    }),
  );
  await page.goto('/settings?tab=payments');
  await page.getByTestId('payment-provider-toggle-paypal').click();
  await expect(
    page.getByText(
      'PayPal 은 예약 가능 기간(전 지점 공통)이 21일 이하일 때만 켤 수 있습니다. 지점 목록 화면의 예약 정책에서 먼저 21일 이하로 낮춰 주세요.',
    ),
  ).toBeVisible();
  await expect(page.getByTestId('payment-provider-state-paypal')).toHaveText('꺼짐');
});

test('booking policy (ADMIN): global cutoffs and window; [저장] only when changed; sends only the changed fields', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  let policy = { bookingCutoffHours: 6, modifyCutoffMinutes: 30, cancelCutoffMinutes: 1, maxAdvanceDays: 21, depositTiers: DEFAULT_DEPOSIT_TIERS };
  const patches: unknown[] = [];
  await page.route('**/api/v1/public/booking-policy', (r) => r.fulfill({ json: { data: policy } }));
  await page.route('**/api/v1/admin/booking-policy', async (r) => {
    const body = r.request().postDataJSON() as typeof policy;
    patches.push(body);
    policy = { ...policy, ...body };
    await r.fulfill({ json: { data: policy } });
  });
  await page.goto('/settings?tab=branches');
  const form = page.getByTestId('booking-policy');
  await expect(form).toContainText('예약 정책 (전 지점 공통)');
  const save = form.getByTestId('booking-policy-save');
  await expect(save).toBeDisabled();
  await expect(form.getByLabel('예약 요청 마감')).toHaveValue('6');
  await form.getByLabel('고객 변경 마감').fill('120');
  await expect(save).toBeEnabled();
  await expect(page.getByTestId('unsaved-banner')).toBeVisible();
  await form.getByLabel('고객 변경 마감').fill('030');
  await expect(save).toBeDisabled();
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
  await form.getByLabel('고객 변경 마감').fill('120');
  await form.getByLabel('고객 취소 마감').fill('60');
  await save.click();
  await expect(page.getByText('예약 정책을 저장했습니다. 모든 지점에 적용됩니다.')).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
  expect(patches).toEqual([{ modifyCutoffMinutes: 120, cancelCutoffMinutes: 60 }]);
  await expect(form.getByLabel('고객 취소 마감')).toHaveValue('60');

  // Deposit tier table (2026.12.26): every tier editable, one [저장] for the whole card, full replacement in the PATCH.
  const tiers = page.getByTestId('deposit-tiers');
  await expect(form.getByTestId('booking-policy-deposit-help')).toHaveText(
    '구간 밖 인원은 예약금이 없습니다. 변경은 이후 새 예약·인원 변경부터 적용되며, 기존 예약의 예약금은 그대로입니다.',
  );
  await expect(tiers.getByTestId('deposit-tier-row')).toHaveCount(8);
  await expect(tiers.getByLabel('1번째 구간 시작 인원')).toHaveValue('5');
  await expect(tiers.getByLabel('8번째 구간 끝 인원')).toHaveValue('79');
  const add = tiers.getByTestId('deposit-tier-add');
  await expect(add).toBeDisabled(); // last tier already ends at 79

  // Overlap: inline error, save disabled, no PATCH.
  await tiers.getByLabel('1번째 구간 끝 인원').fill('9');
  await expect(tiers.getByTestId('deposit-tier-error')).toHaveText(['앞 구간(5~9명)과 겹칩니다.']);
  await expect(save).toBeDisabled();
  await expect(page.getByTestId('unsaved-banner')).toBeVisible();
  await tiers.getByLabel('1번째 구간 끝 인원').fill('8');
  await expect(save).toBeDisabled(); // back to the server value = clean
  await tiers.getByLabel('2번째 구간 금액(USD)').fill('12.5');
  await expect(tiers.getByTestId('deposit-tier-error')).toHaveText(['금액은 $1~$10,000 사이 정수로 입력하세요.']);
  await expect(save).toBeDisabled();

  // Delete the last tier (70–79), raise 9–19 to $120, add a row: it starts after the last row and needs an amount.
  await tiers.getByLabel('2번째 구간 금액(USD)').fill('120');
  await tiers.getByLabel('8번째 구간 삭제').click();
  await expect(add).toBeEnabled();
  await add.click();
  await expect(tiers.getByLabel('8번째 구간 시작 인원')).toHaveValue('70');
  await expect(tiers.getByLabel('8번째 구간 끝 인원')).toHaveValue('79');
  await expect(tiers.getByTestId('deposit-tier-error')).toHaveText(['금액은 $1~$10,000 사이 정수로 입력하세요.']);
  await expect(save).toBeDisabled();
  // A row typed out of order moves into place once its start field is left.
  await tiers.getByLabel('8번째 구간 끝 인원').fill('2');
  await tiers.getByLabel('8번째 구간 금액(USD)').fill('10');
  await tiers.getByLabel('8번째 구간 시작 인원').fill('1');
  await tiers.getByLabel('8번째 구간 시작 인원').blur();
  await expect(tiers.getByLabel('1번째 구간 시작 인원')).toHaveValue('1');
  await expect(tiers.getByLabel('2번째 구간 시작 인원')).toHaveValue('5');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(save).toBeDisabled();
  expect(patches[1]).toEqual({
    depositTiers: [
      { minPax: 1, maxPax: 2, amountUsd: 10 },
      { minPax: 5, maxPax: 8, amountUsd: 50 },
      { minPax: 9, maxPax: 19, amountUsd: 120 },
      ...[2, 3, 4, 5, 6].map((k) => ({ minPax: k * 10, maxPax: k * 10 + 9, amountUsd: k * 100 })),
    ],
  });
  await expect(tiers.getByLabel('1번째 구간 끝 인원')).toHaveValue('2');

  // [되돌리기]: off when clean; resets the four fields and the tier table to the server values and clears the banner.
  const revert = form.getByTestId('booking-policy-revert');
  await expect(revert).toBeDisabled();
  await form.getByLabel('예약 요청 마감').fill('12');
  await tiers.getByLabel('1번째 구간 금액(USD)').fill('999');
  await tiers.getByLabel('2번째 구간 삭제').click();
  await expect(revert).toBeEnabled();
  await expect(page.getByTestId('unsaved-banner')).toBeVisible();
  await revert.click();
  await expect(form.getByLabel('예약 요청 마감')).toHaveValue('6');
  await expect(tiers.getByTestId('deposit-tier-row')).toHaveCount(8);
  await expect(tiers.getByLabel('1번째 구간 금액(USD)')).toHaveValue('10');
  await expect(tiers.getByLabel('2번째 구간 시작 인원')).toHaveValue('5');
  await expect(save).toBeDisabled();
  await expect(revert).toBeDisabled();
  await expect(page.getByTestId('unsaved-banner')).toHaveCount(0);
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');

  // Removing every tier is allowed (no deposit for anyone).
  for (let i = 8; i >= 1; i--) await tiers.getByLabel(`${i}번째 구간 삭제`).click();
  await expect(tiers).toContainText('설정된 구간이 없습니다.');
  await save.click();
  await expect(save).toBeDisabled();
  expect(patches[2]).toEqual({ depositTiers: [] });
});

test('booking policy: warns (without blocking save) when the biggest branch maxPax is outside every deposit tier', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const branch = (id: string, ko: string, maxPax: number) => ({ id, slug: ko, nameI18n: { ko, en: ko }, bookingMode: 'ONLINE', maxPax, operatingHours: hours() });
  await page.route('**/api/v1/admin/branches', (r) =>
    r.fulfill({ json: { data: [branch(BRANCH_1, '왕비집 명동중앙점', 38), branch(BRANCH_2, '왕비집 종로점', 79)] } }),
  );
  await page.route('**/api/v1/public/booking-policy', (r) =>
    r.fulfill({ json: { data: { bookingCutoffHours: 6, modifyCutoffMinutes: 30, cancelCutoffMinutes: 1, maxAdvanceDays: 21, depositTiers: DEFAULT_DEPOSIT_TIERS } } }),
  );
  await page.goto('/settings?tab=branches');
  const form = page.getByTestId('booking-policy');
  const tiers = form.getByTestId('deposit-tiers');
  const warning = tiers.getByTestId('deposit-tier-max-pax-warning');
  const save = form.getByTestId('booking-policy-save');
  await expect(tiers.getByTestId('deposit-tier-row')).toHaveCount(8);
  await expect(warning).toHaveCount(0); // 70~79 covers 79

  // Deleting 70~79 leaves 79 outside every tier: warning, but save stays enabled.
  await tiers.getByLabel('8번째 구간 삭제').click();
  await expect(warning).toHaveText('지점 최대 인원 79명(왕비집 종로점)이 예약금 구간에 포함되지 않습니다. 구간 밖 인원은 예약금 없이 예약됩니다.');
  await expect(save).toBeEnabled();
  await form.getByTestId('booking-policy-revert').click();
  await expect(warning).toHaveCount(0);

  // Live as typed: the last tier ending below the max warns; covering it again clears the warning.
  await tiers.getByLabel('8번째 구간 끝 인원').fill('78');
  await expect(warning).toBeVisible();
  await expect(save).toBeEnabled();
  await tiers.getByLabel('8번째 구간 끝 인원').fill('79');
  await expect(warning).toHaveCount(0);

  // Gaps between rows warn too (below the first row is intentional, so 1~4 never warns); save stays enabled.
  const gap = tiers.getByTestId('deposit-tier-gap-warning');
  await expect(gap).toHaveCount(0);
  await tiers.getByLabel('2번째 구간 시작 인원').fill('10');
  await expect(gap).toHaveText('9명은 예약금 구간이 없어 예약금 없이 예약됩니다.');
  await expect(save).toBeEnabled();
  await tiers.getByLabel('3번째 구간 삭제').click(); // 20~29
  await expect(gap).toHaveText('9명, 20~29명은 예약금 구간이 없어 예약금 없이 예약됩니다.');
  await expect(save).toBeEnabled();
  await tiers.getByLabel('2번째 구간 시작 인원').fill('9');
  await expect(gap).toHaveText('20~29명은 예약금 구간이 없어 예약금 없이 예약됩니다.');
  await tiers.getByLabel('2번째 구간 끝 인원').fill('29');
  await expect(gap).toHaveCount(0);

  // An empty table warns too (nobody pays).
  for (let i = 7; i >= 1; i--) await tiers.getByLabel(`${i}번째 구간 삭제`).click();
  await expect(warning).toBeVisible();
  await expect(save).toBeEnabled();
});

test('booking policy: while PayPal is on a window over 21 cannot be saved (red border, no PATCH); with Stripe it goes to 30; a 400 shows the PayPal message', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  let paypal = true;
  let providerFetches = 0;
  await page.route('**/api/v1/admin/payment-providers', (r) => {
    providerFetches++;
    return r.fulfill({
      json: {
        data: [
          { code: 'paypal', configured: true, enabled: paypal, checkedAt: null },
          { code: 'stripe', configured: true, enabled: !paypal, checkedAt: null },
        ],
      },
    });
  });
  let patches = 0;
  await page.route('**/api/v1/admin/booking-policy', (r) => {
    patches++;
    return r.fulfill({
      status: 400,
      json: { error: { code: 'VALIDATION_ERROR', message: 'x', details: { reason: 'PAYPAL_MAX_ADVANCE_DAYS_EXCEEDED', maxAdvanceDays: 21 } } },
    });
  });
  await page.goto('/settings?tab=branches');
  const form = page.getByTestId('booking-policy');
  const days = form.getByLabel('예약 가능 기간');
  await expect(days).toHaveAttribute('min', '1');
  await expect(days).toHaveAttribute('max', '21');
  await expect(form.getByTestId('booking-policy-paypal-note')).toHaveText(
    'PayPal 사용 중에는 가승인 유지기간(약 29일) 때문에 예약 가능 기간을 최대 21일까지만 설정할 수 있습니다.',
  );
  // Over the limit: the save is blocked by the field's max, the field turns red, nothing is sent.
  await days.fill('25');
  await form.getByTestId('booking-policy-save').click();
  await expect(days).toHaveAttribute('data-invalid', '');
  expect(patches).toBe(0);
  await days.fill('20');
  await expect(days).not.toHaveAttribute('data-invalid');
  // The API is the final guard (e.g. PayPal was switched on in another tab).
  const fetchesBefore = providerFetches;
  await form.getByTestId('booking-policy-save').click();
  await expect(page.getByText('PayPal 사용 중에는 예약 가능 기간을 21일 넘게 설정할 수 없습니다.')).toBeVisible();
  // The 400 refetches the provider list so the limit and note are current.
  await expect.poll(() => providerFetches).toBeGreaterThan(fetchesBefore);

  paypal = false;
  await page.reload();
  await expect(days).toHaveAttribute('max', '30');
  await expect(form.getByTestId('booking-policy-paypal-note')).toHaveCount(0);
  await days.fill('28');
  await expect(days).toHaveValue('28');
  await days.fill('45');
  await form.getByTestId('booking-policy-save').click();
  await expect(days).toHaveAttribute('data-invalid', '');
});

test('booking policy: a stored window over 21 with PayPal on can be kept (PATCH sends only the edited field) or lowered, never raised', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  let policy = { bookingCutoffHours: 6, modifyCutoffMinutes: 30, cancelCutoffMinutes: 1, maxAdvanceDays: 25, depositTiers: DEFAULT_DEPOSIT_TIERS };
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/payment-providers', (r) =>
    r.fulfill({
      json: {
        data: [
          { code: 'paypal', configured: true, enabled: true, checkedAt: null },
          { code: 'stripe', configured: true, enabled: false, checkedAt: null },
        ],
      },
    }),
  );
  await page.route('**/api/v1/public/booking-policy', (r) => r.fulfill({ json: { data: policy } }));
  await page.route('**/api/v1/admin/booking-policy', async (r) => {
    const body = r.request().postDataJSON() as Partial<typeof policy>;
    patches.push(body);
    policy = { ...policy, ...body };
    await r.fulfill({ json: { data: policy } });
  });
  await page.goto('/settings?tab=branches');
  const form = page.getByTestId('booking-policy');
  const days = form.getByLabel('예약 가능 기간');
  await expect(days).toHaveValue('25');
  await expect(days).toHaveAttribute('max', '25');
  await expect(form.getByTestId('booking-policy-paypal-note')).toBeVisible();
  await form.getByLabel('예약 요청 마감').fill('8');
  await form.getByTestId('booking-policy-save').click();
  await expect(page.getByText('예약 정책을 저장했습니다. 모든 지점에 적용됩니다.')).toBeVisible();
  expect(patches).toEqual([{ bookingCutoffHours: 8 }]);
  await expect(days).toHaveValue('25');
  await days.fill('26');
  await form.getByTestId('booking-policy-save').click();
  await expect(days).toHaveAttribute('data-invalid', '');
  expect(patches).toHaveLength(1);
  await days.fill('21');
  await expect(days).not.toHaveAttribute('data-invalid');
});

test('booking policy with motion on: saving 30 days while PayPal is on shakes the form, the field turns red, no PATCH', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('console-motion'));
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.route('**/api/v1/admin/payment-providers', (r) =>
    r.fulfill({ json: { data: [{ code: 'paypal', configured: true, enabled: true, checkedAt: null }] } }),
  );
  let patches = 0;
  await page.route('**/api/v1/admin/booking-policy', (r) => (patches++, r.fulfill({ json: { data: {} } })));
  await page.goto('/settings?tab=branches');
  const form = page.getByTestId('booking-policy');
  const days = form.getByLabel('예약 가능 기간');
  await days.fill('30');
  await form.getByTestId('booking-policy-save').click();
  await expect(form).toHaveClass(/motion-shake/);
  await expect(days).toHaveAttribute('data-invalid', '');
  expect(await days.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--error)';
    const red = getComputedStyle(probe).color;
    probe.remove();
    return getComputedStyle(el).borderTopColor === red;
  })).toBe(true); // the error red
  expect(patches).toBe(0);
});

for (const role of ['MANAGER'] as const) {
  test(`booking policy is read-only for a ${role}: values shown, inputs locked, no save button`, async ({ page }) => {
    await mockConsoleApi(page, { authed: true, role });
    await mockSettingsApi(page);
    let providerCalls = 0;
    await page.route('**/api/v1/admin/payment-providers', (r) => {
      providerCalls++;
      return r.fulfill({ status: 403, json: {} });
    });
    await page.goto('/settings?tab=branches');
    await expect(page.getByTestId('branch-list')).toBeVisible();
    const form = page.getByTestId('booking-policy');
    await expect(form).toBeVisible();
    await expect(form).toContainText('읽기 전용 — ADMIN 만 수정');
    await expect(form.locator('input').first()).toBeDisabled();
    await expect(form.locator('input').first()).not.toHaveValue('');
    const tiers = form.getByTestId('deposit-tiers');
    await expect(tiers.getByTestId('deposit-tier-row')).toHaveCount(8);
    await expect(tiers.getByLabel('1번째 구간 금액(USD)')).toHaveValue('50');
    await expect(tiers.getByLabel('1번째 구간 시작 인원')).toBeDisabled();
    await expect(tiers.getByTestId('deposit-tier-add')).toHaveCount(0);
    await expect(tiers.getByTestId('deposit-tier-delete')).toHaveCount(0);
    await expect(page.getByTestId('booking-policy-save')).toHaveCount(0);
    await expect(page.getByTestId('booking-policy-revert')).toHaveCount(0);
    expect(providerCalls).toBe(0);
  });
}

test('branches tab (ADMIN): the all-branches map switch turns the booking-site map on and off', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  let on = false;
  await page.route('**/api/v1/public/site-settings', (r) => r.fulfill({ json: { data: { allLocationsMap: on } } }));
  await page.route('**/api/v1/admin/site-settings', async (r) => {
    on = (r.request().postDataJSON() as { allLocationsMap: boolean }).allLocationsMap;
    await r.fulfill({ json: { data: { allLocationsMap: on } } });
  });

  await page.goto('/settings?tab=branches');
  await expect(page.getByTestId('all-locations-map-state')).toHaveText('꺼짐');
  await page.getByTestId('all-locations-map-toggle').click();
  await expect(page.getByTestId('all-locations-map-state')).toHaveText('표시 중');
  await expect(page.getByText('예약 사이트의 전 지점 지도를 켰습니다.')).toBeVisible();
  await page.getByTestId('all-locations-map-toggle').click();
  await expect(page.getByTestId('all-locations-map-state')).toHaveText('꺼짐');
});

test('branches tab (ADMIN): reorder the list with ↑↓ and drag, cancel restores, stale list error, save sends the whole order', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const BRANCH_3 = '11111111-1111-4111-8111-111111111109';
  const branch = (id: string, ko: string, slug: string) => ({
    id,
    slug,
    nameI18n: { ko, en: slug },
    bookingMode: 'ONLINE',
    maxPax: 38,
    operatingHours: hours(),
  });
  let list = [branch(BRANCH_1, '명동중앙점', 'myeongdong-central'), branch(BRANCH_2, '종로점', 'jongno'), { ...branch(BRANCH_3, '홍대점', 'hongdae'), isNew: true }];
  await page.route('**/api/v1/admin/branches', (r) => r.fulfill({ json: { data: list } }));
  const puts: unknown[] = [];
  let stale = true;
  await page.route('**/api/v1/admin/branches/order', async (r) => {
    const { branchIds } = r.request().postDataJSON() as { branchIds: string[] };
    puts.push(branchIds);
    if (stale) {
      stale = false;
      return r.fulfill({ status: 400, json: { error: { code: 'VALIDATION_ERROR', message: 'x', details: { reason: 'BRANCH_LIST_MISMATCH' } } } });
    }
    list = branchIds.map((id) => list.find((b) => b.id === id)!);
    await r.fulfill({ json: { data: { ok: true } } });
  });
  const rowOrder = () => page.getByTestId('branch-rows').locator('li').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));

  await page.goto('/settings?tab=branches');
  await expect(page.getByTestId(`branch-row-${BRANCH_3}`)).toBeVisible();
  // isNew badge reads 신규오픈 (not NEW) in the console.
  await expect(page.getByTestId(`branch-row-${BRANCH_3}`)).toContainText('신규오픈');
  await expect(page.getByTestId(`branch-row-${BRANCH_1}`)).not.toContainText('신규오픈');
  // The hand-numbered booking-site map is linked from the 전 지점 지도 card and opens in a new tab.
  const mapLink = page.getByTestId('site-settings').getByTestId('branch-map-link');
  await expect(mapLink).toHaveAttribute('href', 'https://www.google.com/maps/d/edit?mid=1vjNaSvfDteXNHsUTlmXeglI28ymmclg');
  await expect(mapLink).toHaveAttribute('target', '_blank');
  await expect(mapLink).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByTestId('branch-map-notice')).toHaveCount(0);
  await page.getByTestId('branch-order-edit').click();
  await expect(page.getByTestId('branch-order-save')).toBeDisabled();
  await page.getByRole('button', { name: '홍대점 위로' }).click();
  await expect(page.getByTestId('branch-order-save')).toBeEnabled();
  await expect(page.getByTestId('settings-page')).toHaveAttribute('data-dirty', 'true');
  // Cancel drops the local order and goes back to the server order.
  await page.getByTestId('branch-order-cancel').click();
  expect(await rowOrder()).toEqual([`branch-row-${BRANCH_1}`, `branch-row-${BRANCH_2}`, `branch-row-${BRANCH_3}`]);
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');

  await page.getByTestId('branch-order-edit').click();
  await page.getByRole('button', { name: '명동중앙점 아래로' }).click(); // 종로, 명동, 홍대
  await page.getByRole('button', { name: '홍대점 위로' }).click(); // 종로, 홍대, 명동
  await page.getByTestId(`branch-row-${BRANCH_1}`).dragTo(page.getByTestId(`branch-row-${BRANCH_2}`)); // 명동, 종로, 홍대
  expect(await rowOrder()).toEqual([`branch-row-${BRANCH_1}`, `branch-row-${BRANCH_2}`, `branch-row-${BRANCH_3}`]);
  await page.getByRole('button', { name: '홍대점 위로' }).click(); // 명동, 홍대, 종로
  // A list changed elsewhere meanwhile: the API refuses, the edit stays open for a retry.
  await page.getByTestId('branch-order-save').click();
  await expect(page.getByText('그사이 지점 목록이 바뀌었습니다. [취소] 후 최신 목록에서 다시 정렬해 주세요.')).toBeVisible();
  await expect(page.getByTestId('branch-map-notice')).toHaveCount(0);
  await expect(page.getByTestId('branch-order-save')).toBeEnabled();
  await page.getByTestId('branch-order-save').click();
  await expect(page.getByText('지점 노출 순서를 저장했습니다.')).toBeVisible();
  // Only a successful save reminds the admin to renumber the map pins by hand.
  await expect(page.getByTestId('branch-map-notice')).toContainText('구글맵 커스텀 지도의 지점 핀 순서(번호)');
  await expect(page.getByTestId('branch-map-notice').getByRole('link')).toHaveAttribute(
    'href',
    'https://www.google.com/maps/d/edit?mid=1vjNaSvfDteXNHsUTlmXeglI28ymmclg',
  );
  expect(puts).toEqual([
    [BRANCH_1, BRANCH_3, BRANCH_2],
    [BRANCH_1, BRANCH_3, BRANCH_2],
  ]);
  await expect(page.getByTestId('branch-order-save')).toHaveCount(0);
  expect(await rowOrder()).toEqual([`branch-row-${BRANCH_1}`, `branch-row-${BRANCH_3}`, `branch-row-${BRANCH_2}`]);
});

test('branches tab: browser Back while editing the order asks first; leaving clears the dirty flag and banner', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.goto('/settings?tab=slots');
  await clickNav(page, 'settings-tab-branches');
  await expect(page).toHaveURL(/\/settings\/branches/);
  const rowOrder = () => page.getByTestId('branch-rows').locator('li').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  // Outside order editing a drag does not reorder the list.
  await page.getByTestId(`branch-row-${BRANCH_1}`).dragTo(page.getByTestId(`branch-row-${BRANCH_2}`));
  expect(await rowOrder()).toEqual([`branch-row-${BRANCH_1}`, `branch-row-${BRANCH_2}`]);

  await page.getByTestId('branch-order-edit').click();
  await page.getByRole('button', { name: '왕비집 종로점 위로' }).click();
  await expect(page.getByTestId('unsaved-banner')).toBeVisible();

  await page.goBack();
  await answerConfirm(page, false, '저장하지 않은 변경 사항');
  await expect(page).toHaveURL(/\/settings\/branches/);
  await expect(page.getByTestId('branch-order-save')).toBeEnabled();

  await page.goBack();
  await answerConfirm(page, true);
  await expect(page).toHaveURL(/\/settings\/slots/);
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
  await expect(page.getByTestId('unsaved-banner')).toHaveCount(0);
  // No stale flag: the next tab switch does not ask.
  await clickNav(page, 'settings-tab-holidays');
  await expect(page).toHaveURL(/\/settings\/holidays/);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
});

test('branches tab (ADMIN): edit names, promo, address; [저장] only when changed; add a branch', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const BRANCH_3 = '11111111-1111-4111-8111-111111111109';
  const list: Array<Record<string, unknown>> = [
    {
      id: BRANCH_1,
      slug: 'myeongdong-central',
      nameI18n: { ko: '왕비집 명동중앙점', en: 'Myeongdong Central', ja: 'ワンビジプ 明洞中央店', zh: '王妃家 明洞中央店' },
      descriptionI18n: { en: 'Old intro' },
      promoTextI18n: { en: 'Free cheese' },
      address: 'Seoul',
      isNew: false,
      displayOrder: 1,
      bookingMode: 'ONLINE',
      maxPax: 38,
      googleMapLink: null,
      googleMapEmbedUrl: null,
      telegramChatId: null,
      operatingHours: hours(),
    },
  ];
  const posts: unknown[] = [];
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/branches', async (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: { data: list } });
    const body = r.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    if (body.slug === 'jongno')
      return r.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Branch slug already exists.', details: { reason: 'SLUG_ALREADY_EXISTS' } } } });
    const created = { ...list[0], ...body, id: BRANCH_3, descriptionI18n: {}, promoTextI18n: null };
    list.push(created);
    return r.fulfill({ status: 201, json: { data: created } });
  });
  await page.route('**/api/v1/admin/branches/*', async (r) => {
    patches.push(r.request().postDataJSON());
    await r.fulfill({ json: { data: {} } });
  });

  await page.goto(`/settings?tab=branches&branch=${BRANCH_1}`);
  const form = page.getByTestId(`branch-form-${BRANCH_1}`);
  await expect(form.getByTestId(`branch-slug-${BRANCH_1}`)).toHaveText('/myeongdong-central');
  // The order is set on the list (PUT /admin/branches/order), not in the detail form.
  await expect(form.locator('input[name="displayOrder"]')).toHaveCount(0);
  await expect(form.getByLabel('영어 (필수)').first()).toHaveValue('Myeongdong Central');
  // ja/zh branch names have no inputs (kept in the API); promo keeps all four languages; no 지점 소개 at all.
  await expect(form.locator('input[name="nameI18n.ja"], input[name="nameI18n.zh"]')).toHaveCount(0);
  await expect(form.locator('input[name="promoTextI18n.ja"]')).toHaveCount(1);
  await expect(form.locator('[name^="descriptionI18n."]')).toHaveCount(0);
  await expect(form.getByText('지점 소개')).toHaveCount(0);
  // [저장] follows a real comparison with the server values: off on load, on after an edit, off again once reverted.
  const save = form.getByTestId(`branch-save-${BRANCH_1}`);
  await expect(save).toBeDisabled();
  await form.locator('input[name="maxPax"]').fill('40');
  await expect(save).toBeEnabled();
  await expect(page.getByTestId('settings-page')).toHaveAttribute('data-dirty', 'true');
  await form.locator('input[name="maxPax"]').fill('38');
  await expect(save).toBeDisabled();
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
  // Compared the way the save normalizes: trimmed text and numeric values are not changes.
  await form.locator('input[name="address"]').fill('Seoul ');
  await form.locator('input[name="maxPax"]').fill('038');
  await expect(save).toBeDisabled();
  await expect(page.getByTestId('settings-page')).not.toHaveAttribute('data-dirty', 'true');
  await form.locator('input[name="address"]').fill('Seoul');
  await form.locator('input[name="maxPax"]').fill('38');
  await form.getByLabel('신규 오픈 배지').check();
  await expect(save).toBeEnabled();
  await form.getByLabel('신규 오픈 배지').uncheck();
  await expect(save).toBeDisabled();
  await form.locator('input[name="nameI18n.ko"]').fill('왕비집 명동중앙본점');
  await form.locator('input[name="promoTextI18n.en"]').fill('');
  await form.locator('input[name="address"]').fill('Seoul, Jung-gu');
  await form.locator('input[name="googleMapLink"]').fill('https://maps.app.goo.gl/abc');
  // The booking cutoffs and window are global now (booking policy on the list), not per branch.
  for (const name of ['bookingCutoffHours', 'modifyCutoffMinutes', 'cancelCutoffMinutes', 'maxAdvanceDays'])
    await expect(form.locator(`input[name="${name}"]`)).toHaveCount(0);
  await form.getByLabel('신규 오픈 배지').check();
  await save.click();
  await expect(page.getByText('왕비집 명동중앙점 설정을 저장했습니다.')).toBeVisible();
  await expect(save).toBeDisabled();
  // The stored ja/zh names ride along, so the whole-object replace does not wipe them.
  expect((patches[0] as { nameI18n: unknown }).nameI18n).toEqual({
    ko: '왕비집 명동중앙본점',
    en: 'Myeongdong Central',
    ja: 'ワンビジプ 明洞中央店',
    zh: '王妃家 明洞中央店',
  });
  // descriptionI18n is not sent, so the API keeps the stored intro.
  expect(patches[0]).not.toHaveProperty('descriptionI18n');
  expect(patches[0]).toMatchObject({
    promoTextI18n: null,
    address: 'Seoul, Jung-gu',
    googleMapLink: 'https://maps.app.goo.gl/abc',
    isNew: true,
  });
  for (const key of ['bookingCutoffHours', 'modifyCutoffMinutes', 'cancelCutoffMinutes', 'maxAdvanceDays']) expect(patches[0]).not.toHaveProperty(key);

  await page.getByTestId('branch-back-to-list').click();
  await page.getByTestId('create-branch-btn').click();
  const dialog = page.getByTestId('create-branch-dialog');
  await expect(dialog).toBeVisible();
  // Korean and English names only.
  await expect(dialog.locator('input[name^="nameI18n."]')).toHaveCount(2);
  // An invalid slug is stopped by the browser before any request.
  await dialog.getByTestId('create-branch-slug').fill('Bad Slug');
  await dialog.getByLabel('지점명 (한국어) *').fill('왕비집 홍대점');
  await dialog.getByLabel('지점명 (영어) *').fill('Hongdae');
  await dialog.getByTestId('create-branch-confirm').click();
  expect(posts).toHaveLength(0);
  await dialog.getByTestId('create-branch-slug').fill('jongno');
  await dialog.getByTestId('create-branch-confirm').click();
  await expect(dialog.getByTestId('create-branch-error')).toHaveText('이미 사용 중인 슬러그입니다. 다른 슬러그를 입력해 주세요.');
  await dialog.getByTestId('create-branch-slug').fill('hongdae');
  await dialog.getByLabel('주소').fill('Seoul, Mapo-gu');
  await dialog.getByLabel('최대 인원').fill('20');
  await dialog.getByTestId('create-branch-confirm').click();
  await expect(dialog).toHaveCount(0);
  expect(posts[1]).toEqual({
    slug: 'hongdae',
    nameI18n: { ko: '왕비집 홍대점', en: 'Hongdae' },
    address: 'Seoul, Mapo-gu',
    googleMapLink: null,
    maxPax: 20,
    bookingMode: 'HIDDEN',
  });
  await expect(page.getByText('왕비집 홍대점 지점을 등록했습니다. 노출 상태는 숨김입니다.')).toBeVisible();
  await expect(page.getByTestId(`branch-slug-${BRANCH_3}`)).toHaveText('/hongdae');
  await page.getByTestId('branch-back-to-list').click();
  await expect(page.getByTestId(`branch-row-${BRANCH_3}`)).toContainText('왕비집 홍대점');
  await expect(page.getByTestId(`branch-row-${BRANCH_3}`)).toContainText('숨김');
});

test('holidays tab (ADMIN): rename a manual holiday with Enter, Escape cancels; API rows cannot be renamed', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  const patches: unknown[] = [];
  await page.route('**/api/v1/admin/holidays?year=*', (r) =>
    r.fulfill({
      json: {
        data: [
          { holidayDate: '2026-12-25', name: '성탄절', source: 'API', isActive: true, adminOverride: false },
          { holidayDate: '2026-12-31', name: '임시 휴무', source: 'MANUAL', isActive: true, adminOverride: false },
        ],
      },
    }),
  );
  await page.route('**/api/v1/admin/holidays/2026-*', async (r) => {
    patches.push(r.request().postDataJSON());
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto('/settings?tab=holidays');
  await expect(page.getByTestId('holiday-rename-2026-12-25')).toHaveCount(0);

  await page.getByTestId('holiday-rename-2026-12-31').click();
  const name = page.getByLabel('2026-12-31 공휴일 이름');
  await expect(name).toBeFocused();
  await name.fill('연말 휴무');
  await name.press('Escape');
  await expect(name).toHaveCount(0);
  expect(patches).toHaveLength(0);

  await page.getByTestId('holiday-rename-2026-12-31').click();
  await page.getByLabel('2026-12-31 공휴일 이름').fill('연말 휴무');
  await page.getByLabel('2026-12-31 공휴일 이름').press('Enter');
  await expect(page.getByText('공휴일 이름을 수정했습니다.')).toBeVisible();
  expect(patches).toEqual([{ name: '연말 휴무' }]);
});

test('booking policy layout: 2 per row in owner order, units beside the input, PayPal note under 예약 가능 기간', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  await page.route('**/api/v1/admin/payment-providers', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ json: { data: [{ code: 'paypal', configured: true, enabled: true, checkedAt: null }, { code: 'stripe', configured: true, enabled: false, checkedAt: null }] } })
      : r.fallback(),
  );
  await page.route('**/api/v1/public/booking-policy', (r) =>
    r.fulfill({ json: { data: { bookingCutoffHours: 6, modifyCutoffMinutes: 30, cancelCutoffMinutes: 1, maxAdvanceDays: 21, depositTiers: DEFAULT_DEPOSIT_TIERS } } }),
  );
  await page.goto('/settings/branches');
  const form = page.getByTestId('booking-policy');
  const labels = form.locator('fieldset label');
  await expect(labels).toHaveText(['예약 요청 마감', '예약 가능 기간', '고객 변경 마감', '고객 취소 마감']);
  // Tier table: column headers 인원 / 예약금 (USD), rows "[시작] ~ [끝] 명 | $ [금액] | [X 삭제]" on one line, also on mobile.
  const tierTable = form.getByTestId('deposit-tiers').locator('table');
  await expect(tierTable.locator('thead th')).toHaveText(['인원', '예약금 (USD)', '삭제']);
  const row = form.getByTestId('deposit-tier-row').first();
  await expect(row).toHaveText(/^\s*~\s*명\s*\$\s*$/);
  // The amount input fits "10000" ($10,000) without clipping.
  const amount = row.getByLabel('1번째 구간 금액(USD)');
  await amount.fill('10000');
  expect(await amount.evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // Columns line up: every row's amount input starts at the same x.
  const xs = await form.getByLabel(/번째 구간 금액\(USD\)/).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
  expect(new Set(xs).size).toBe(1);
  const tierBox = async (n: string) => (await row.getByLabel(n).boundingBox())!;
  expect(Math.abs((await tierBox('1번째 구간 시작 인원')).y - (await tierBox('1번째 구간 금액(USD)')).y)).toBeLessThan(4);
  expect(Math.abs((await tierBox('1번째 구간 시작 인원')).y - (await row.getByLabel('1번째 구간 삭제').boundingBox())!.y)).toBeLessThan(8);
  await expect(form.getByLabel('예약 가능 기간').locator('..')).toHaveText(/^오늘부터\s*일 후까지$/);
  await expect(form.getByLabel('예약 요청 마감').locator('..')).toHaveText(/^방문\s*시간 전$/);
  const note = form.getByTestId('booking-policy-paypal-note');
  await expect(form.getByLabel('예약 가능 기간')).toHaveAttribute('aria-describedby', 'booking-policy-paypal-note');
  await expect(note).toContainText('예약 가능 기간을 최대 21일');
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    const box = async (n: string) => (await form.getByLabel(n).boundingBox())!;
    expect(Math.abs((await box('예약 요청 마감')).y - (await box('예약 가능 기간')).y)).toBeLessThan(4); // same row
    expect((await box('고객 변경 마감')).y).toBeGreaterThan((await box('예약 요청 마감')).y + 20); // next row
  }
});

test('서명 관리: submenu after 메일 템플릿, editor + live preview, no variable chips, PUT on save; mail templates offer [[signature]]', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockSettingsApi(page);
  let signature = { bodyHtml: '<p>Wangbijib</p><img src="/api/v1/assets/brand/signature-logo.png" alt="logo">', updatedAt: null as string | null };
  const puts: unknown[] = [];
  await page.route('**/api/v1/admin/mail-signature', async (r) => {
    if (r.request().method() === 'PUT') {
      const body = r.request().postDataJSON() as { bodyHtml: string };
      puts.push(body);
      signature = { ...signature, bodyHtml: body.bodyHtml, updatedAt: '2026-12-18T06:00:00.000Z' };
    }
    await r.fulfill({ json: { data: signature } });
  });
  await page.goto('/settings/mail');
  const mailItem = page.getByTestId('settings-tab-mail');
  expect(await mailItem.evaluate((el) => el.closest('li')?.nextElementSibling?.querySelector('a')?.getAttribute('data-testid'))).toBe(
    'settings-tab-signature',
  );
  // Mail template editor: the [[signature]] chip shows its English key, Korean on hover, and inserts a badge.
  await page.getByTestId('mail-template-new').click();
  await subject(page).click(); // body-only: picked from the subject, it still goes to the body
  await openVars(page);
  await expect(page.getByTestId('mail-var-signature')).toHaveText('signature');
  await expect(page.getByTestId('mail-var-signature')).toHaveAttribute('title', '서명');
  await page.getByTestId('mail-var-signature').click();
  await expect(editorBody(page).locator('span[data-var="signature"]')).toHaveText('signature');
  await expect(subject(page).locator('span[data-var="signature"]')).toHaveCount(0);
  await page.getByPlaceholder('템플릿 이름 (예: 대체 지점 안내)').fill(''); // keep the draft clean enough to leave
  await page.goto('/settings/signature');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('시스템 설정 · 서명 관리');
  const save = page.getByTestId('signature-save');
  await expect(save).toBeDisabled();
  await expect(save).toHaveClass(/bg-\[#8B2635\]/); // the page's key action
  await expect(page.frameLocator('[data-testid="signature-preview-frame"]').getByText('Wangbijib')).toBeVisible();
  await expect(page.locator('[data-testid^="signature-var-"]')).toHaveCount(0); // no variable insertion in the signature (1.2.1)
  // API asset images display from the API host (the console is another origin; CSP img-src allows the API hosts).
  await expect(page.frameLocator('[data-testid="signature-preview-frame"]').locator('img')).toHaveAttribute('src', /^https?:\/\/[^/]+\/api\/v1\/assets\/brand\/signature-logo\.png$/);
  await editorBody(page).getByText('Wangbijib').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Seoul');
  await expect(page.frameLocator('[data-testid="signature-preview-frame"]').getByText('Wangbijib Seoul')).toBeVisible();
  await save.click();
  await expect(page.getByText(/서명을 저장했습니다/)).toBeVisible();
  const sent = (puts[0] as { bodyHtml: string }).bodyHtml;
  expect(sent).toContain('Wangbijib Seoul');
  expect(sent).toContain('src="/api/v1/assets/brand/signature-logo.png"'); // stored relative again
  await expect(save).toBeDisabled();
});
