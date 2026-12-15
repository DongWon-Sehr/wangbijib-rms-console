import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, mockConsoleApi, RES_1 } from './mock-api';

const CHANGED = `event: RESERVATION_CHANGED\ndata: ${JSON.stringify({
  branchId: BRANCH_1,
  reservationId: RES_1,
  changeType: 'UPDATED',
  occurredAt: '2026-12-05T00:00:00.000Z',
})}\n\n`;

/** Desktop table row or mobile card, whichever is shown. */
const row = (p: Page) => p.locator('[data-testid="res-row-WBJ-8K3P2M"]:visible, [data-testid="res-card-WBJ-8K3P2M"]:visible');

/** SSE mock: reconnects every 300ms; sends RESERVATION_CHANGED while `state.send` is true. Counts streams per page. */
async function mockEvents(page: Page, state: { send: boolean }, counter: Map<Page, number>) {
  await page.route('**/api/v1/admin/events', (route) => {
    counter.set(page, (counter.get(page) ?? 0) + 1);
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `retry: 300\n\n${state.send ? CHANGED : ': ok\n\n'}`,
    });
  });
}

test('SSE RESERVATION_CHANGED highlights the row; one stream shared across tabs, next tab takes over', async ({
  context,
}) => {
  const state = { send: false };
  const streams = new Map<Page, number>();
  const a = await context.newPage();
  const b = await context.newPage();
  for (const p of [a, b]) {
    await mockConsoleApi(p, { authed: true });
    await mockEvents(p, state, streams);
  }
  await a.goto('/reservations');
  await expect(row(a)).toBeVisible();
  await b.goto('/reservations');
  await expect(row(b)).toBeVisible();
  await expect.poll(() => streams.get(a) ?? 0).toBeGreaterThan(1);
  // Only the leader tab (a) opens the stream.
  expect(streams.get(b) ?? 0).toBe(0);

  state.send = true;
  await expect(row(a)).toHaveAttribute('data-highlight', 'UPDATED');
  // Relayed over BroadcastChannel to the follower tab.
  await expect(row(b)).toHaveAttribute('data-highlight', 'UPDATED');
  await expect(row(b)).toHaveClass(/row-flash-updated/);
  await b.screenshot({ path: test.info().outputPath('row-highlight.png') });

  state.send = false;
  await a.close();
  await expect.poll(() => streams.get(b) ?? 0).toBeGreaterThan(0);
  await expect(b.locator('[data-testid="sse-status-dot"][data-status="limited"]')).toHaveCount(0);
});

test('SSE reconnect after a drop refetches the console data (events sent while it was down are lost)', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let lists = 0;
  page.on('request', (r) => {
    if (r.method() === 'GET' && /\/api\/v1\/admin\/reservations(\?|$)/.test(r.url())) lists += 1;
  });
  const streams = new Map<Page, number>();
  await mockEvents(page, { send: false }, streams);
  await page.goto('/reservations');
  await expect(row(page)).toBeVisible();
  await expect.poll(() => streams.get(page) ?? 0).toBeGreaterThan(2);
  const seen = lists;
  await expect.poll(() => lists).toBeGreaterThan(seen);
});
