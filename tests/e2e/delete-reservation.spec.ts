import { expect, test, type Page, type Request } from '@playwright/test';
import { BRANCH_1, mockConsoleApi, RES_1 } from './mock-api';

// Danger Zone 「예약 삭제」 (ADMIN only): typed-code confirm, 409 reason in the dialog, close + toast on success.
async function openDrawer(page: Page) {
  await page.goto(`/reservations/${RES_1}`);
  await expect(page.getByTestId('reservation-drawer')).toContainText('WBJ-8K3P2M');
}

async function routeDelete(page: Page, respond: { status: number; json?: unknown }) {
  const calls: Request[] = [];
  await page.route('**/api/v1/admin/reservations/*', (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    calls.push(route.request());
    return respond.status === 204 ? route.fulfill({ status: 204, body: '' }) : route.fulfill(respond);
  });
  return calls;
}

test('ADMIN deletes after typing the reservation code: drawer closes with a toast', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const calls = await routeDelete(page, { status: 204 });
  await openDrawer(page);

  await page.getByTestId('delete-reservation-btn').click();
  const dialog = page.getByTestId('delete-reservation-dialog');
  await expect(page.getByTestId('delete-reservation-effect')).toContainText('통계에서 빠집니다');
  const confirm = page.getByTestId('delete-reservation-confirm');
  await expect(confirm).toBeDisabled();
  await page.getByTestId('delete-reservation-code-input').fill('WBJ-8K3P2');
  await expect(confirm).toBeDisabled();
  await page.getByTestId('delete-reservation-code-input').fill('wbj-8k3p2m');
  await confirm.click();

  await expect(dialog).toBeHidden();
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url()).toContain(`/api/v1/admin/reservations/${RES_1}`);
  await expect(page.getByTestId('reservation-drawer')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('WBJ-8K3P2M');
  await expect(page).toHaveURL(/\/reservations(\?|$)/);
});

for (const [reason, message] of [
  ['DEPOSIT_HELD', '예약금 가승인(또는 저장 카드)이 남아 있어 삭제할 수 없습니다'],
  ['SETTLEMENT_PENDING', '확정되지 않은 정산 금액이 있어 삭제할 수 없습니다. 정산에서 해당 금액을 확정한 후 삭제해 주세요.'],
] as const) {
  test(`409 ${reason} shows inside the dialog and nothing closes`, async ({ page }) => {
    await mockConsoleApi(page, { authed: true });
    await routeDelete(page, {
      status: 409,
      json: { error: { code: 'CONFLICT', message: 'held', details: { reason } } },
    });
    await openDrawer(page);

    await page.getByTestId('delete-reservation-btn').click();
    await page.getByTestId('delete-reservation-code-input').fill('WBJ-8K3P2M');
    await page.getByTestId('delete-reservation-confirm').click();
    const dialog = page.getByTestId('delete-reservation-dialog');
    await expect(dialog.getByRole('alert')).toContainText(message);
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('reservation-drawer')).toBeVisible();
  });
}

for (const role of ['MANAGER', 'VIEWER'] as const) {
  test(`${role} does not see 「예약 삭제」`, async ({ page }) => {
    await mockConsoleApi(page, { authed: true, role, branchIds: [BRANCH_1] });
    await openDrawer(page);
    await expect(page.getByTestId('delete-reservation-btn')).toHaveCount(0);
  });
}
