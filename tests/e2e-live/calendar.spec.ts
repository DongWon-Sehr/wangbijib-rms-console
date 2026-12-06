import { ADMIN, BR, branchId, drawer, expect, loginContext, seedAdmin, test } from './live';

test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

test('calendar month -> day drill-down, week view, chip opens drawer over the calendar @mobile', async ({ page }) => {
  const r = await seedAdmin({ branch: BR.jongno, daysAhead: 3 });
  const id = await branchId(BR.jongno);
  await page.goto(`/calendar?branchIds=${id}&date=${r.date}`);
  await expect(page.getByTestId(`cal-day-${r.date}`)).toBeVisible();
  await page.getByTestId(`cal-day-${r.date}`).click();
  await expect(page).toHaveURL(new RegExp(`view=day`));
  const chip = page.getByTestId(`cal-chip-${r.code}`);
  await expect(chip).toBeVisible();

  await page.getByTestId('cal-view-week').click();
  await expect(page).toHaveURL(/view=week/);
  await expect(chip).toBeVisible();

  await chip.click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${r.id}$`));
  await expect(drawer(page)).toContainText(r.code);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/calendar\?.*view=week/);
  await expect(chip).toBeVisible();

  // Cancelled reservations are hidden unless toggled
  await page.goto(`/reservations/${r.id}`);
  await page.getByTestId('mark-cancelled-btn').click();
  await page.getByTestId('confirm-status-submit').click();
  await expect(page.getByTestId('drawer-status-badge')).toHaveText('취소');
  await page.goto(`/calendar?view=day&date=${r.date}&branchIds=${id}`);
  await expect(page.getByTestId(`cal-chip-${r.code}`)).toBeHidden();
  await page.getByTestId('cal-show-cancelled').click();
  await expect(page.getByTestId(`cal-chip-${r.code}`)).toBeVisible();
  await page.getByTestId('cal-view-month').click();
  await expect(page).not.toHaveURL(/view=/);
});
