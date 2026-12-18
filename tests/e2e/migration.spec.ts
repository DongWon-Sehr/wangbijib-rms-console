import { clickNav } from './layout';
import { expect, test, type Page } from '@playwright/test';
import { mockConsoleApi } from './mock-api';

const CSV = 'id,branch_id,reservation_date,customer_name,pax,status,created_at\n';
const ID_A = 'aaaaaaaa-0000-4000-8000-000000000005';
const ID_B = 'aaaaaaaa-0000-4000-8000-000000000008';
const ID_KRW = 'aaaaaaaa-0000-4000-8000-000000000004';
const ID_PAX = 'aaaaaaaa-0000-4000-8000-000000000006';

type Body = { mode: 'preview' | 'apply'; csv: string; krwPerUsd?: number; paxOverrides?: Record<string, number> };
const result = (mode: 'preview' | 'apply', inserted: number, existing: number, krwPerUsd?: number, paxOverrides?: Record<string, number>) => ({
  mode,
  rows: 9,
  inserted,
  existing,
  rejected: [{ row: 6, id: ID_A, reasons: ['unknown branch_id "00000000-0000-4000-8000-000000000999"'] }],
  paymentsInserted: inserted ? 2 : 0,
  byStatus: { CONFIRMED: 4, CANCELLED: 1 },
  depositAmounts: krwPerUsd ? { count: 3, min: 100, max: 120, sum: 327.14 } : { count: 3, min: 100, max: 150000, sum: 150220 },
  krwSuspects: [{ row: 5, id: ID_KRW, amount: 150000, ...(krwPerUsd ? { usd: Math.round((150000 / krwPerUsd) * 100) / 100 } : {}) }],
  krwRateRequired: !krwPerUsd,
  krwConverted: krwPerUsd ? 1 : 0,
  paxNeedsInput: paxOverrides?.[ID_PAX] ? [] : [{ row: 7, id: ID_PAX, value: '9064206576' }],
  corrected: [{ row: 9, id: ID_B, from: '18:15', to: '18:00' }],
  phoneUnparsed: 1,
  depositCorrections: [{ id: ID_B, reservationCode: 'WBJ-LEG001', branch: 'myeongdong-central', visitDate: '2026-12-28', amount: 120 }],
  pastVisitDepositConfirm: 3,
  privateNoteMarkers: existing ? [{ id: ID_B, reservationCode: 'WBJ-LEG001' }, { id: ID_KRW, reservationCode: 'WBJ-LEG002' }] : [],
  legacyDepositPending: existing ? [] : [{ id: ID_KRW, reservationCode: 'WBJ-LEG003', branch: 'myeongdong-central', visitDate: '2027-01-20', amount: 100, existing: false }],
  legacyDepositManual: existing ? [] : [{ id: ID_PAX, reservationCode: 'WBJ-LEG004', branch: 'myeongdong-central', visitDate: '2026-12-25', reason: 'DEADLINE_PASSED' }],
});

/** Stateful mock: apply inserts once, so a re-run reports inserted 0 / existing N.
 * Apply needs krwPerUsd (one KRW suspect) and paxOverrides[ID_PAX] (one phone number in pax). */
async function mockMigration(page: Page) {
  const bodies: Body[] = [];
  let imported = false;
  await page.route('**/api/v1/admin/migration/reservations', (route) => {
    const body = route.request().postDataJSON() as Body;
    bodies.push(body);
    if (!body.csv.includes('created_at')) {
      return route.fulfill({
        status: 400,
        json: { error: { code: 'LEGACY_CSV_MISSING_COLUMNS', message: 'missing', details: { missingColumns: ['pax', 'booking_request_date|created_at'] } } },
      });
    }
    if (body.mode === 'apply' && !body.krwPerUsd) {
      return route.fulfill({ status: 400, json: { error: { code: 'LEGACY_KRW_RATE_REQUIRED', message: 'rate', details: { count: 1 } } } });
    }
    if (body.mode === 'apply' && !body.paxOverrides?.[ID_PAX]) {
      return route.fulfill({ status: 400, json: { error: { code: 'LEGACY_PAX_INPUT_REQUIRED', message: 'pax', details: { ids: [ID_PAX] } } } });
    }
    const [ins, ex] = imported ? [0, 5] : [5, 0];
    const r = result(body.mode, ins, ex, body.krwPerUsd, body.paxOverrides);
    if (body.mode === 'apply') imported = true;
    return route.fulfill({ json: { data: r } });
  });
  return bodies;
}

const pickCsv = (page: Page, text: string) =>
  page.getByTestId('migration-file').setInputFiles({ name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });

test('migration tab is hidden for a non-super-admin ADMIN and the URL falls back', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settings?tab=migration');
  await expect(page).toHaveURL(/\/settings\/slots$/);
  await expect(page.getByTestId('settings-tab-users')).toHaveCount(1);
  await expect(page.getByTestId('settings-tab-migration')).toHaveCount(0);
  await expect(page.getByTestId('migration-tab')).toHaveCount(0);
});

test('super admin: preview summary and tables, confirm apply, re-run shows existing only', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  const bodies = await mockMigration(page);
  await page.goto('/settings');
  await clickNav(page, 'settings-tab-migration');
  await expect(page).toHaveURL(/\/settings\/migration/);
  await expect(page.getByTestId('migration-preview')).toBeDisabled();
  await expect(page.getByTestId('migration-apply')).toBeDisabled();

  await pickCsv(page, CSV + 'row');
  await page.getByTestId('migration-preview').click();
  const preview = page.getByTestId('migration-result-preview');
  await expect(preview.getByTestId('migration-stat-rows')).toContainText('9');
  await expect(preview.getByTestId('migration-stat-inserted')).toContainText('5');
  await expect(preview.getByTestId('migration-stat-rejected')).toContainText('1');
  await expect(preview.getByTestId('migration-stat-krw')).toContainText('1');
  await expect(preview.getByTestId('migration-rejected')).toContainText(ID_A);
  await expect(preview.getByTestId('migration-rejected')).toContainText('unknown branch_id');
  await expect(preview.getByTestId('migration-corrected')).toContainText('18:15 → 18:00');
  await expect(preview.getByTestId('migration-captured-corrections')).toContainText('환불 필요 (1건)');
  await expect(preview.getByTestId('migration-captured-corrections')).toContainText('WBJ-LEG001');
  await expect(preview.getByTestId('migration-captured-corrections')).toContainText('$120.00');
  await expect(preview.getByTestId('migration-past-confirm')).toContainText('확정(confirm) 행 3건은 변경하지 않습니다');
  await expect(preview.getByTestId('migration-private-note-markers')).toContainText('추가할 기존 예약 0건');
  await expect(preview.getByTestId('migration-legacy-pending')).toContainText('결제 링크 메일 발송 예정 (1건)');
  await expect(preview.getByTestId('migration-legacy-pending')).toContainText('WBJ-LEG003');
  await expect(preview.getByTestId('migration-legacy-manual')).toContainText('결제 기한 지남');
  expect(bodies[0]).toEqual({ mode: 'preview', csv: CSV + 'row' });
  expect(page.url()).not.toContain('row');

  // KRW suspects: listed unconverted, rate required, apply blocked until a preview with the rate.
  await expect(preview.getByTestId('migration-krw')).toContainText('원화 의심 금액 (1건)');
  await expect(preview.getByTestId('migration-krw')).toContainText('₩150,000');
  await expect(preview.getByTestId('migration-krw')).toContainText('환율 입력 필요');
  await expect(page.getByTestId('migration-rate')).toContainText('적용 환율 (실행일 기준, 원/USD)');
  await expect(page.getByTestId('migration-apply')).toBeDisabled();
  await page.getByTestId('migration-rate-input').fill('0');
  await expect(page.getByTestId('migration-rate').getByRole('alert')).toContainText('0보다 큰 숫자');
  await expect(page.getByTestId('migration-preview')).toBeDisabled();
  await page.getByTestId('migration-rate-input').fill('1400');
  await expect(page.getByTestId('migration-apply')).toBeDisabled(); // rate not previewed yet

  // Phone number in pax: listed with a required input; still blocks apply until filled and previewed.
  const pax = page.getByTestId('migration-pax');
  await expect(pax).toContainText('인원 입력 필요 (1건)');
  await expect(pax).toContainText('9064206576');
  await expect(page.getByTestId('migration-hint')).toContainText('인원을 입력한 뒤');
  await page.getByTestId('migration-pax-input-7').fill('101');
  await expect(pax.getByRole('alert')).toContainText('1~100');
  await page.getByTestId('migration-pax-input-7').fill('12');
  await expect(page.getByTestId('migration-apply')).toBeDisabled();
  await page.getByTestId('migration-preview').click();
  await expect(preview.getByTestId('migration-krw')).toContainText('$107.14');
  expect(bodies[1]).toEqual({ mode: 'preview', csv: CSV + 'row', krwPerUsd: 1400, paxOverrides: { [ID_PAX]: 12 } });
  await expect(pax).toBeVisible(); // stays listed (with the entered value) after the re-preview
  await expect(page.getByTestId('migration-hint')).toHaveCount(0);
  await expect(page.getByTestId('migration-apply')).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('migration-krw.png'), fullPage: true });

  await page.getByTestId('migration-apply').click();
  await expect(page.getByTestId('migration-confirm')).toContainText('신규 5건');
  await expect(page.getByTestId('migration-confirm-rate')).toContainText('₩1,400/USD');
  await expect(page.getByTestId('migration-confirm-pax')).toContainText('1건');
  await expect(page.getByTestId('migration-confirm-captured')).toContainText('1건의 예약금을 승인(환불 필요)으로 보정');
  await expect(page.getByTestId('migration-confirm-markers')).toHaveCount(0); // nothing to mark on a first import
  await expect(page.getByTestId('migration-confirm-legacy-pending')).toContainText('1건을 결제 대기로 바꾸고');
  await expect(page.getByTestId('migration-confirm-legacy-manual')).toContainText('1건은 메일 없이');
  await page.getByTestId('migration-confirm-apply').click();
  await expect(page.getByTestId('migration-confirm')).toHaveCount(0);
  await expect(page.getByTestId('migration-result-apply').getByTestId('migration-stat-inserted')).toContainText('5');
  await expect(page.getByText('가져오기 완료: 신규 5건 적재')).toBeVisible();
  expect(bodies).toHaveLength(3);
  expect(bodies[2]).toMatchObject({ mode: 'apply', krwPerUsd: 1400, paxOverrides: { [ID_PAX]: 12 } });
  // CSV is cleared after apply: no re-submit without picking the file again.
  await expect(page.getByTestId('migration-preview')).toBeDisabled();
  await expect(page.getByTestId('migration-apply')).toBeDisabled();

  await pickCsv(page, CSV + 'row');
  await page.getByTestId('migration-preview').click();
  const rerun = page.getByTestId('migration-result-preview');
  await expect(rerun.getByTestId('migration-stat-inserted')).toContainText('0');
  await expect(rerun.getByTestId('migration-stat-existing')).toContainText('5');
  // Re-upload: existing reservations without the private-note marker get it once.
  await expect(rerun.getByTestId('migration-private-note-markers')).toContainText('[이관] 레거시 예약');
  await expect(rerun.getByTestId('migration-private-note-markers')).toContainText('추가할 기존 예약 2건');
  await expect(rerun.getByTestId('migration-legacy-pending')).toHaveCount(0); // converted once only
});

test('missing columns error lists the column names', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  await mockMigration(page);
  await page.goto('/settings?tab=migration');
  await pickCsv(page, 'id,branch_id\nx,y');
  await page.getByTestId('migration-preview').click();
  await expect(page.getByRole('alert')).toContainText('필수 컬럼이 없습니다: pax, booking_request_date 또는 created_at');
  await expect(page.getByTestId('migration-apply')).toBeDisabled();
});

test('migration tab fits a 390px screen without sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  await mockMigration(page);
  await page.goto('/settings?tab=migration');
  await pickCsv(page, CSV + 'row');
  await page.getByTestId('migration-preview').click();
  await expect(page.getByTestId('migration-rejected')).toBeVisible();
  await page.getByTestId('migration-rate-input').fill('1400');
  await page.getByTestId('migration-pax-input-7').fill('12');
  await page.getByTestId('migration-preview').click();
  await expect(page.getByTestId('migration-krw')).toContainText('$107.14');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
