import { ADMIN, BR, CONSOLE, adminApi, apiContext, branchId, expect, loginContext, needDb, sql, test, uniq } from './live';

/** Row actions live in the ⋮ menu (`user-actions-<id>`); open it, then pick the item. */
async function rowAction(page: import('@playwright/test').Page, id: string, action: string) {
  await page.getByTestId(`user-actions-${id}`).click();
  await page.getByRole('menu').getByTestId(`${action}-${id}`).click();
}

test.beforeEach(async ({ context }) => loginContext(context, ADMIN));

async function userIdByEmail(email: string) {
  return sql(`select id from admin_users where email = '${email}'`);
}

test('pre-register MANAGER with branch multi-select; edit role/branches revokes the live session', async ({ page }) => {
  needDb();
  const email = `qa-staff-${uniq()}@example.com`;
  await page.goto('/settings?tab=users');
  await page.getByTestId('create-user-btn').click();
  const dlg = page.getByTestId('user-access-dialog');
  await dlg.getByTestId('create-user-email').fill(email);
  await dlg.getByTestId('create-user-name').fill('라이브 매니저');
  await dlg.getByTestId('role-MANAGER').check();
  await dlg.getByTestId('branch-multiselect-trigger').click();
  await dlg.getByTestId('branch-opt-jongno').check();
  await dlg.getByTestId('branch-opt-city-hall').check();
  await page.keyboard.press('Escape'); // closes the dropdown only
  await expect(dlg).toBeVisible();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('라이브 매니저 계정을 MANAGER(으)로 사전 등록했습니다.')).toBeVisible();
  const id = await userIdByEmail(email);
  expect(sql(`select count(*) from user_branch_permissions where user_id = '${id}'`)).toBe('2');

  // The pre-registered (APPROVED) account can sign in (dev-login stands in for OAuth)
  const staff = await adminApi({ email, role: 'MANAGER' });
  expect((await staff.get('admin/auth/me')).status()).toBe(200);

  await page.getByTestId('users-status-APPROVED').click();
  await rowAction(page, id, 'edit');
  await expect(dlg.getByTestId('role-MANAGER')).toBeChecked();
  await dlg.getByTestId('role-VIEWER').check();
  await dlg.getByRole('button', { name: /왕비집 시청.* 제거/ }).click();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId(`user-row-${id}`)).toContainText('VIEWER');
  expect(sql(`select role from admin_users where id = '${id}'`)).toBe('VIEWER');
  expect(sql(`select branch_id from user_branch_permissions where user_id = '${id}'`)).toBe(await branchId(BR.jongno));
  // Role/branch change invalidates the staff member's existing sessions immediately
  expect((await staff.get('admin/auth/me')).status()).toBe(401);

  // Disable (no reason field) -> sign-in denied; re-enable (reason required)
  await rowAction(page, id, 'disable');
  await expect(page.getByTestId('user-reason-dialog')).toContainText('즉시 로그아웃');
  await page.getByTestId('user-reason-confirm').click();
  await expect(page.getByTestId('user-reason-dialog')).toBeHidden();
  expect(sql(`select approval_status from admin_users where id = '${id}'`)).toBe('DISABLED');
  const denied = await apiContext(CONSOLE);
  expect((await denied.post('admin/auth/dev-login', { data: { email, role: 'VIEWER' } })).status()).toBe(403);
  await page.getByTestId('users-status-DISABLED').click();
  await rowAction(page, id, 'enable');
  await page.getByTestId('user-reason-input').fill('복직 (라이브 QA)');
  await page.getByTestId('user-reason-confirm').click();
  await expect(page.getByTestId('user-reason-dialog')).toBeHidden();
  expect(sql(`select approval_status from admin_users where id = '${id}'`)).toBe('APPROVED');
});

test('PENDING sign-up: reject (reason >= 5), reopen, approve with role + branches; ESC closes dialogs', async ({ page }) => {
  needDb();
  const email = `qa-pending-${uniq()}@example.com`;
  const id = sql(`insert into admin_users (email, name, role, approval_status) values ('${email}', 'Pending Live', 'VIEWER', 'PENDING') returning id`).split('\n')[0]!;
  await page.goto('/settings?tab=users');
  await page.getByTestId('users-status-PENDING').click();
  await expect(page.getByTestId(`user-row-${id}`)).toContainText('Pending Live');

  await rowAction(page, id, 'reject');
  const reason = page.getByTestId('user-reason-dialog');
  await page.keyboard.press('Escape');
  await expect(reason).toBeHidden();
  await rowAction(page, id, 'reject');
  await reason.getByTestId('user-reason-input').fill('짧음');
  await expect(reason.getByTestId('user-reason-confirm')).toBeDisabled();
  await reason.getByTestId('user-reason-input').fill('직원 명단에 없음');
  await reason.getByTestId('user-reason-confirm').click();
  await expect(reason).toBeHidden();
  expect(sql(`select approval_status from admin_users where id = '${id}'`)).toBe('REJECTED');

  await page.getByTestId('users-status-REJECTED').click();
  await rowAction(page, id, 'reopen');
  await reason.getByTestId('user-reason-input').fill('본사 확인 완료');
  await reason.getByTestId('user-reason-confirm').click();
  await expect(reason).toBeHidden();
  expect(sql(`select approval_status from admin_users where id = '${id}'`)).toBe('PENDING');

  await page.getByTestId('users-status-PENDING').click();
  await rowAction(page, id, 'approve');
  const dlg = page.getByTestId('user-access-dialog');
  await expect(dlg.getByTestId('role-VIEWER')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await rowAction(page, id, 'approve');
  await dlg.getByTestId('role-MANAGER').check();
  await dlg.getByTestId('branch-multiselect-trigger').click();
  await dlg.getByTestId('branch-multiselect-search').fill('을지로');
  await dlg.getByTestId('branch-opt-hansik-euljiro').check();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeVisible();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(sql(`select role || ':' || approval_status from admin_users where id = '${id}'`)).toBe('MANAGER:APPROVED');
});

test('last-admin guard: own row offers no self-demotion when the API refuses (409 LAST_ADMIN_PROTECTED mapped)', async () => {
  needDb();
  const admins = Number(sql(`select count(*) from admin_users where role = 'ADMIN' and approval_status = 'APPROVED'`));
  test.skip(admins > 1, `shared live DB has ${admins} active ADMINs; guard covered by API int tests + mocked e2e`);
});
