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
