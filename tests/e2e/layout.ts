import { expect, type Locator, type Page } from '@playwright/test';

/** The overlay's bounding box lies fully inside the viewport (nothing off-screen or cut off). */
export async function expectInViewport(page: Page, el: Locator) {
  await expect(el).toBeVisible();
  const vp = page.viewportSize()!;
  // Poll: open animations/layout can settle a frame later.
  await expect
    .poll(async () => {
      const b = (await el.boundingBox())!;
      return b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= vp.width + 0.5 && b.y + b.height <= vp.height + 0.5;
    }, { message: `${el} must fit the ${vp.width}x${vp.height} viewport` })
    .toBe(true);
}

/** Overflowing content scrolls inside the overlay: some scroll container in it actually moves. */
export async function expectScrollsInternally(el: Locator) {
  const moved = await el.evaluate((root) => {
    const nodes = [root, ...root.querySelectorAll<HTMLElement>('*')] as HTMLElement[];
    const box = nodes.find(
      (n) => /(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1,
    );
    if (!box) return false;
    box.scrollTop = box.scrollHeight;
    return box.scrollTop > 0;
  });
  expect(moved, 'overlay content must scroll inside the overlay').toBe(true);
}

/** The page behind a modal overlay cannot scroll. */
export async function expectPageScrollLocked(page: Page, locked = true) {
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflow))
    .toBe(locked ? 'hidden' : 'visible');
}

/** No horizontal page overflow (e.g. a select or date input wider than the screen). */
export async function expectNoHorizontalOverflow(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw, 'page must not scroll horizontally').toBeLessThanOrEqual(cw);
}

/** Clicks a left-GNB item (menu, 시스템 설정 submenu); below md it opens the menu drawer first. */
export async function clickNav(page: Page, testId: string) {
  // The shell renders after the session check; only then is the menu button's visibility meaningful.
  await page.getByTestId('topbar').waitFor();
  const closed = (await page.getByTestId('gnb').getAttribute('data-open')) !== 'true';
  if (closed && (await page.getByTestId('gnb-drawer-btn').isVisible())) await page.getByTestId('gnb-drawer-btn').click();
  await page.getByTestId(testId).click();
}

/** Clicks an item of the top bar's My menu (계정 설정, 로그아웃). */
export async function clickMy(page: Page, testId: string) {
  await page.getByTestId('my-menu-btn').click();
  await page.getByTestId(testId).click();
}

/** Opens a parent's submenu if needed (parents only toggle, never navigate), then clicks the submenu item. */
export async function clickSubNav(page: Page, parentId: string, childId: string) {
  await clickNav(page, parentId);
  if ((await page.getByTestId(parentId).getAttribute('aria-expanded')) !== 'true') await page.getByTestId(parentId).click();
  await page.getByTestId(childId).click();
}

/** Unfold the reservation list's search/filter block (folded on mobile only; desktop has no toggle). */
export async function showListFilters(page: Page) {
  const toggle = page.getByTestId('filters-toggle');
  await expect(page.getByTestId('list-total')).toBeVisible();
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(page.getByTestId('status-filter-trigger')).toBeVisible();
}
