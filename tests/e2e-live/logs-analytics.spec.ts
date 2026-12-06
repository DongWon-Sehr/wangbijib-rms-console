import { ADMIN, BR, admin, detail, drawer, expect, json, kstDate, loginContext, seedAdmin, test } from './live';

test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

test('activity logs: search by code, filters in URL, detail dialog shows full text + diff, link opens reservation', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.jongno, daysAhead: 8 });
  const longMemo = `long internal memo ${'x'.repeat(400)} end`;
  const d = await detail(r.id);
  await json(await (await admin()).patch(`admin/reservations/${r.id}`, { data: { version: d.version, pax: 6, internalNotes: longMemo } }));

  await page.goto('/activity-logs');
  await page.getByTestId('logs-search-filter').fill(r.code);
  await page.getByTestId('logs-search-filter').press('Enter');
  await expect(page).toHaveURL(new RegExp(`search=${r.code}`));
  await page.getByTestId('logs-target-filter').selectOption('RESERVATION');
  await expect(page).toHaveURL(/targetType=RESERVATION|target=RESERVATION/);
  const rows = page.locator('[data-testid^="log-row-"]');
  await expect(rows.first()).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`search=${r.code}`));
  await expect(page.getByTestId('logs-search-filter')).toHaveValue(r.code);

  const update = rows.filter({ hasText: /UPDATE|수정/ }).first();
  await update.locator('td').nth(2).click();
  const dlg = page.getByTestId('log-detail');
  await expect(dlg).toBeVisible();
  await expect(dlg.getByTestId('log-detail-changes')).toContainText('pax');
  await expect(dlg.getByTestId('log-detail-changes')).toContainText(' end');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();

  await update.locator('td').nth(2).click();
  await dlg.getByTestId('log-detail-reservation-link').click();
  await expect(drawer(page)).toContainText(r.code);
});

test('analytics overview loads KPIs for presets and custom ranges', async ({ page }) => {
  await seedAdmin({ branch: BR.cityHall, daysAhead: 2 });
  await page.goto('/analytics');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  await expect(page.getByTestId('analytics-error')).toHaveCount(0);
  await page.getByTestId('analytics-date-from').fill(kstDate(-30));
  await page.getByTestId('analytics-date-to').fill(kstDate(21));
  await page.getByTestId('analytics-group-by').selectOption({ index: 1 });
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  await expect(page.getByTestId('analytics-error')).toHaveCount(0);
});
