import { ADMIN, SETTINGS_BR, admin, branchId, expect, idem, json, kstDate, loginContext, test, uniq } from './live';

// Mutates only myeongdong-2nd / hansik-myeongdong and restores every change.
test.describe.configure({ mode: 'serial' });
test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

test('operating hours: edit Monday on the branches tab, public API reflects it, then restore', async ({ page }) => {
  const id = await branchId(SETTINGS_BR.m2);
  const req = await admin();
  const before = (await json<any[]>(await req.get('admin/branches'))).find((b) => b.id === id).operatingHours;
  try {
    await page.goto(`/settings?tab=branches&branch=${id}`);
    const editor = page.getByTestId(`hours-${id}`);
    const mondayOpen = editor.getByLabel('월요일 영업 시작');
    // [저장] only enables on a real change, so pick a time that differs from the current one.
    const target = (await mondayOpen.inputValue()) === '12:00' ? '12:30' : '12:00';
    await mondayOpen.fill(target);
    await page.getByTestId(`branch-form-${id}`).getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByText(/설정을 저장했습니다/)).toBeVisible();
    await expect
      .poll(async () => (await json<any[]>(await req.get('admin/branches'))).find((b) => b.id === id).operatingHours[1].openTime)
      .toBe(target);
  } finally {
    await json(await req.put(`admin/branches/${id}/operating-hours`, { data: { hours: before } }));
  }
});

test('slots: add a default slot, close one date with an override, clear it, restore defaults', async ({ page }) => {
  const id = await branchId(SETTINGS_BR.hm);
  const req = await admin();
  const defaults = await json<Array<{ slotTime: string; capacity: number }>>(await req.get(`admin/slots/defaults?branchId=${id}`));
  const date = kstDate(15);
  const effective = async (time: string) => {
    const rows = await json<any>(await req.get(`admin/slots/effective?branchIds=${id}&dateFrom=${date}&dateTo=${date}`));
    return JSON.stringify(rows).includes(time) ? rows : null;
  };
  try {
    await page.goto('/settings?tab=slots');
    // Shared branch dropdown: clear the default branch, then check only this one.
    await page.getByLabel('지점 선택 초기화').click();
    await page.getByTestId('branch-multiselect-trigger').click();
    await page.getByTestId(`branch-opt-${SETTINGS_BR.hm}`).check();
    await page.keyboard.press('Escape');
    await page.getByTestId('edit-defaults-btn').click();
    await page.getByTestId('new-slot-time').fill('21:50');
    await page.getByTestId('add-slot-btn').click();
    await page.getByTestId('save-defaults-btn').click();
    await expect(page.getByText('기본 슬롯을 저장했습니다.')).toBeVisible();
    await expect
      .poll(async () => (await json<any[]>(await req.get(`admin/slots/defaults?branchId=${id}`))).map((s) => s.slotTime))
      .toContain('21:50');

    // Custom slot dialog: close 12:00 on the date
    await page.getByTestId('slots-date').fill(date);
    await page.getByTestId('open-batch-override-btn').click();
    await expect(page.getByTestId('override-dialog')).toBeVisible();
    await page.getByTestId('slot-cap-12:00').fill('0');
    await page.getByTestId('override-save-btn').click();
    await expect(page.getByTestId('override-dialog')).toBeHidden();
    const ov = await json<any[]>(await req.get(`admin/slots/overrides?branchId=${id}&dateFrom=${date}&dateTo=${date}`));
    expect(ov.some((o) => o.slotTime === '12:00' && o.capacity === 0)).toBe(true);
    expect(await effective('12:00')).not.toBeNull();

    // ESC closes the dialog; reset + saving the default value removes the override
    await page.getByTestId('open-batch-override-btn').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('override-dialog')).toBeHidden();
    await page.getByTestId('open-batch-override-btn').click();
    await page.getByTestId('reset-caps-btn').click();
    await page.getByTestId('hour-toggle-12').click();
    await page.getByTestId('override-save-btn').click();
    await expect(page.getByTestId('override-dialog')).toBeHidden();
    await expect
      .poll(async () => (await json<any[]>(await req.get(`admin/slots/overrides?branchId=${id}&dateFrom=${date}&dateTo=${date}`))).length)
      .toBe(0);
  } finally {
    await req.patch('admin/slots/overrides', { data: { items: [{ branchId: id, dates: [date], slotTime: '12:00', capacity: null }] } });
    await json(await req.put(`admin/slots/defaults?branchId=${id}`, { data: { slots: defaults } }));
  }
});

test('holidays: add + delete a manual holiday; API sync without DATA_GO_KR key fails cleanly', async ({ page }) => {
  const date = kstDate(80);
  const name = `QA 임시휴일 ${uniq()}`;
  const req = await admin();
  try {
    await page.goto('/settings?tab=holidays');
    await page.getByLabel('연도').fill(date.slice(0, 4)).catch(() => page.getByLabel('연도').selectOption(date.slice(0, 4)));
    await page.locator('input[type="date"]').fill(date);
    await page.getByPlaceholder('수동 공휴일명').fill(name);
    await page.getByRole('button', { name: /추가/ }).click();
    await expect(page.getByText(name)).toBeVisible();
    // Manual holiday delete has no confirm step.
    await page.locator('div').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: '삭제' }) }).last().getByRole('button', { name: '삭제' }).click();
    await expect(page.getByText(name)).toBeHidden();

    // Sync needs the data.go.kr key (blocked locally): expect a handled error, not a crash.
    const syncRes = page.waitForResponse((r) => r.url().includes('/admin/holidays/sync'));
    await page.getByRole('button', { name: '공휴일 API 동기화' }).click().catch(() => {});
    const res = await syncRes;
    if (res.ok()) await expect(page.getByText(/공휴일 동기화 완료/)).toBeVisible();
    // Local stack has no data.go.kr key: 400 "not configured" (502 HOLIDAY_SYNC_FAILED for provider errors); shown in Korean UI.
    else expect([400, 502]).toContain(res.status());
  } finally {
    await req.delete(`admin/holidays/${date}`);
  }
});

test('mail templates: create and delete a manual template', async ({ page }) => {
  const name = `QA 템플릿 ${uniq()}`;
  await page.goto('/settings?tab=mail');
  await page.getByTestId('mail-template-new').click();
  await page.getByPlaceholder(/템플릿 이름/).fill(name);
  await page.getByTestId('mail-subject').fill('Notice for [[customer_name]]');
  await page.locator('[data-testid="rich-editor"] .jodit-toolbar-button_source button').click();
  await page.locator('[data-testid="rich-editor"] .jodit-source textarea').fill('<p>Dear [[customer_name]], live QA.</p>');
  await expect(page.getByTestId('mail-preview-subject')).toHaveText(/^Notice for /);
  await page.getByRole('button', { name: '등록' }).click();
  await expect(page.getByTestId('mail-template-select')).toContainText(name);
  await page.getByTestId('mail-template-editor').getByRole('button', { name: '삭제' }).click();
  await page.getByTestId('mail-template-delete-confirm').click();
  await expect(page.getByTestId('mail-template-select')).not.toContainText(name);
});

test('telegram channels: saving HQ hides the ADMIN banner; restore to empty', async ({ page }) => {
  const req = await admin();
  const before = await json<Array<{ code: string; chatId: string | null }>>(await req.get('admin/telegram-channels'));
  try {
    await page.goto('/settings?tab=telegram');
    const hq = page.locator('form').filter({ hasText: '통합 예약알림' });
    await hq.locator('input[name="chatId"]').fill('-1009999999999');
    await hq.getByRole('button', { name: '저장' }).click();
    await expect(page.getByText('통합 예약알림 텔레그램 채널을 저장했습니다.')).toBeVisible();
    await page.goto('/reservations');
    await expect(page.getByTestId('telegram-missing-banner')).toBeHidden();
  } finally {
    for (const c of before) await req.patch(`admin/telegram-channels/${c.code}`, { data: { chatId: c.chatId }, headers: idem() });
  }
});
