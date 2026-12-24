import { expect, test } from '@playwright/test';
import { clickMy } from './layout';
import { mockConsoleApi } from './mock-api';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.0.0 Mobile/15E148 Safari/604.1';
const ANDROID_KAKAO =
  'Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36;KAKAOTALK 2511020';
const IPHONE_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36';

test('My → 앱 설치 is hidden when running as the installed app', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q === '(display-mode: standalone)' ? ({ ...real(q), matches: true } as MediaQueryList) : real(q));
  });
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.getByTestId('my-menu-btn').click();
  await expect(page.getByTestId('nav-account')).toBeVisible();
  await expect(page.getByTestId('install-app-btn')).toHaveCount(0);
});

test('Chromium: a captured beforeinstallprompt is shown by My → 앱 설치, and the item goes once installed', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/reservations');
  await page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        (window as unknown as { prompted: number }).prompted = 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(e);
  });
  await clickMy(page, 'install-app-btn');
  await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: number }).prompted)).toBe(1);
  await expect(page.locator('[data-testid^="install-dialog-"]')).toHaveCount(0);
  await page.getByTestId('my-menu-btn').click();
  await expect(page.getByTestId('nav-account')).toBeVisible();
  await expect(page.getByTestId('install-app-btn')).toHaveCount(0);
});

test.describe('iPhone Safari', () => {
  test.use({ userAgent: IPHONE_SAFARI });
  test('opens the 홈 화면에 추가 steps with the push note', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    await clickMy(page, 'install-app-btn');
    const dialog = page.getByTestId('install-dialog-ios-safari');
    await expect(dialog).toContainText('홈 화면에 추가');
    await expect(dialog).toContainText('웹 앱으로 열기');
    await expect(dialog.getByTestId('install-push-note')).toContainText('My → 푸시 알림');
    await expect(dialog.locator('svg')).not.toHaveCount(0);
    await dialog.getByRole('button', { name: '닫기' }).click();
    await expect(dialog).toHaveCount(0);
  });
});

test.describe('iPhone Chrome', () => {
  test.use({ userAgent: IPHONE_CHROME });
  test('offers the share-menu steps, or reopening in Safari', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    await clickMy(page, 'install-app-btn');
    const dialog = page.getByTestId('install-dialog-ios-other');
    await expect(dialog).toContainText('Safari');
  });
});

test.describe('Android KakaoTalk in-app browser', () => {
  test.use({ userAgent: ANDROID_KAKAO });
  test('asks to copy the address into a phone browser and install there, with 주소 복사', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    await clickMy(page, 'install-app-btn');
    const dialog = page.getByTestId('install-dialog-in-app');
    await expect(dialog).toContainText('앱 안에서는 앱 설치가 되지 않습니다');
    await expect(dialog).toContainText('Safari·삼성 인터넷·Chrome');
    await expect(dialog).not.toContainText('페이지를 앱으로 설치'); // not the Chrome-menu steps it used to show
    await dialog.getByTestId('install-copy-url-btn').click();
    await expect(dialog.getByTestId('install-copy-url-btn')).toHaveText('복사됨');
  });
});

test.describe('iPhone Instagram in-app browser', () => {
  test.use({ userAgent: IPHONE_INSTAGRAM });
  test('iPhone in-app browsers get the same copy-and-reopen dialog', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    await clickMy(page, 'install-app-btn');
    const dialog = page.getByTestId('install-dialog-in-app');
    await expect(dialog.getByTestId('install-copy-url-btn')).toBeVisible();
  });
});

test.describe('Android without an install prompt', () => {
  test.use({ userAgent: ANDROID_CHROME });
  test('shows the Chrome menu fallback', async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await page.goto('/reservations');
    await clickMy(page, 'install-app-btn');
    await expect(page.getByTestId('install-dialog-android')).toContainText('페이지를 앱으로 설치');
  });
});
