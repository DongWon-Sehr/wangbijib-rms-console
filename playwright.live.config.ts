import { defineConfig, devices } from '@playwright/test';

// Real-stack suite (no mocks): local API + Postgres + `pnpm dev` must already be running. See tests/e2e-live/README.md.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: './tests/e2e-live',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  globalSetup: './tests/e2e-live/global-setup.ts',
  reporter: [['list']],
  use: {
    baseURL: process.env.LIVE_CONSOLE_URL ?? 'http://localhost:5173',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'retain-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    // Mobile layout smoke only (tests tagged @mobile).
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});
