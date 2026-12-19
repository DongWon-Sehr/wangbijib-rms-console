import { expect, test } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

// The service worker turns a push from the API ({ title, body, url, count }) into a system notification.
// Full Chromium: the headless shell crashes on a delivered push.
test.use({ channel: 'chromium' });

test('a push shows a system notification with the title, body and link', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications'], { origin: baseURL! });
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((res) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && res(e.registrations[0].registrationId)),
  );
  await cdp.send('ServiceWorker.enable');
  // The API's Telegram-like text: emoji title, dash lines in the body (reservation-api.md 6.14).
  const payload = {
    title: '🟢 [중앙점] 신규 예약',
    body: '- 예약번호: WBJ-1\n- 방문일: 2026-12-21 (월) 6:30 PM\n- 이름: Guest\n- 인원: 2명',
    url: '/reservations/r1',
    count: 3,
  };
  const registrationId = await registered;
  // Delivered again until one lands: right after registration the worker may still be starting.
  await expect
    .poll(async () => {
      await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId, data: JSON.stringify(payload) });
      return page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data])[0]);
    })
    .toEqual([payload.title, payload.body, { url: payload.url }]);
});
