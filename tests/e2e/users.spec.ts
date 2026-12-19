import { expect, test, type Page } from '@playwright/test';
import { BRANCH_1, BRANCH_2, mockConsoleApi } from './mock-api';

const ME = '22222222-2222-4222-8222-222222222201';
const PENDING = '22222222-2222-4222-8222-222222222202';
const MANAGER = '22222222-2222-4222-8222-222222222203';
const REJECTED = '22222222-2222-4222-8222-222222222204';
const DISABLED = '22222222-2222-4222-8222-222222222205';

/** Row actions live in the ⋮ menu (`user-actions-<id>`); open it, then pick the item. */
async function rowAction(page: Page, id: string, action: string) {
  await page.getByTestId(`user-actions-${id}`).click();
  await page.getByRole('menu').getByTestId(`${action}-${id}`).click();
}

async function mockUsersApi(page: Page) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const users = [
    { id: ME, email: 'owner@wangbijib.com', name: '왕비집 관리자', role: 'ADMIN', approvalStatus: 'APPROVED', branchIds: [BRANCH_1, BRANCH_2] },
    { id: PENDING, email: null, name: '카카오 신청자', role: 'VIEWER', approvalStatus: 'PENDING', branchIds: [], createdAt: '2026-12-04T00:00:00.000Z' },
    { id: MANAGER, email: 'm@wangbijib.com', name: '김매니저', role: 'MANAGER', approvalStatus: 'APPROVED', branchIds: [BRANCH_1] },
    { id: REJECTED, email: 'r@x.com', name: '거절자', role: 'VIEWER', approvalStatus: 'REJECTED', branchIds: [], rejectedReason: '사내 인사 정보 없음', rejectedAt: '2026-12-01T00:00:00.000Z' },
    { id: DISABLED, email: 'd@x.com', name: '퇴사자', role: 'VIEWER', approvalStatus: 'DISABLED', branchIds: [BRANCH_2] },
  ];
  await page.route('**/api/v1/admin/branches', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: BRANCH_1, slug: 'myeongdong-central', nameI18n: { ko: '왕비집 명동중앙점', en: 'Myeongdong Central' }, operatingHours: [] },
          { id: BRANCH_2, slug: 'jongno', nameI18n: { ko: '왕비집 종로점', en: 'Jongno' }, operatingHours: [] },
        ],
      },
    }),
  );
  await page.route('**/api/v1/admin/users**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (req.method() === 'GET') return route.fulfill({ json: { data: users } });
    calls.push({ method: req.method(), path, body: req.postDataJSON() });
    return route.fulfill({ json: { data: users[0], ok: true } });
  });
  return calls;
}

test.beforeEach(async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
});

test('approve dialog defaults to VIEWER, validates branches, sends role + branch ids', async ({ page }) => {
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await expect(page.getByTestId('users-status-PENDING')).toContainText('1');
  await page.getByTestId('users-status-PENDING').click();
  await expect(page.getByTestId(`user-row-${PENDING}`)).toContainText('Kakao · 이메일 미제공');

  await rowAction(page, PENDING, 'approve');
  const dlg = page.getByTestId('user-access-dialog');
  await expect(dlg.getByTestId('role-VIEWER')).toBeChecked();

  // no branch -> validation, no request
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toContainText('지점을 1개 이상');
  expect(calls).toHaveLength(0);

  // MANAGER + Jongno via searchable dropdown, chip shown
  await dlg.getByTestId('role-MANAGER').check();
  await dlg.getByTestId('branch-multiselect-trigger').click();
  await dlg.getByTestId('branch-multiselect-search').fill('종로');
  await dlg.getByTestId('branch-opt-jongno').check();
  await page.keyboard.press('Escape'); // closes the dropdown only
  await expect(dlg).toBeVisible();
  await expect(dlg.getByTestId('selected-branch-chips')).toContainText('왕비집 종로점');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)).toEqual({ method: 'POST', path: `/admin/users/${PENDING}/approve`, body: { role: 'MANAGER', branchIds: [BRANCH_2] } });
});

test('telegram deep link ?status=PENDING opens the pending list; tab clicks keep the URL in sync', async ({ page }) => {
  await mockUsersApi(page);
  await page.goto('/settings?tab=users&status=PENDING');
  await expect(page.getByTestId(`user-row-${PENDING}`)).toBeVisible();
  await expect(page.getByTestId('users-status-PENDING')).toHaveClass(/bg-\(--select-bg\)/);
  await page.getByTestId('users-status-ALL').click();
  await expect(page).toHaveURL(/\/settings\/users$/);
  await page.getByTestId('users-status-REJECTED').click();
  await expect(page).toHaveURL(/status=REJECTED/);
});

test('approve with all branches and ADMIN role bodies; ESC closes dialog', async ({ page }) => {
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await rowAction(page, PENDING, 'approve');
  const dlg = page.getByTestId('user-access-dialog');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();

  await rowAction(page, PENDING, 'approve');
  await dlg.getByTestId('all-branches-checkbox').check();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)!.body).toEqual({ role: 'VIEWER', allBranches: true });

  await rowAction(page, PENDING, 'approve');
  await dlg.getByTestId('role-ADMIN').check();
  await expect(dlg.getByTestId('admin-all-branches-note')).toBeVisible();
  await expect(dlg.getByTestId('branch-multiselect-trigger')).toHaveCount(0);
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)!.body).toEqual({ role: 'ADMIN' });
});

test('edit role and branch access of an approved user; last ADMIN is guarded', async ({ page }) => {
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await expect(page.getByTestId(`user-access-${MANAGER}`)).toContainText('왕비집 명동중앙점');

  await rowAction(page, MANAGER, 'edit');
  const dlg = page.getByTestId('user-access-dialog');
  await expect(dlg.getByTestId('role-MANAGER')).toBeChecked();
  await expect(dlg.getByTestId('selected-branch-chips')).toContainText('왕비집 명동중앙점');
  await expect(dlg).toContainText('모든 기기에서 즉시 로그아웃');
  await dlg.getByTestId('role-VIEWER').check();
  await dlg.getByRole('button', { name: '왕비집 명동중앙점 제거' }).click();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toBeVisible(); // no branch left
  await dlg.getByTestId('branch-multiselect-trigger').click();
  await dlg.getByTestId('branch-opt-jongno').check();
  await dlg.getByTestId('branch-opt-myeongdong-central').check();
  await page.keyboard.press('Escape');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)).toEqual({
    method: 'PATCH',
    path: `/admin/users/${MANAGER}`,
    body: { role: 'VIEWER', branchIds: [BRANCH_2, BRANCH_1] },
  });

  // Only active ADMIN: disable is blocked and role is locked
  await expect(page.getByTestId(`user-row-${ME}`)).toContainText('최소 1명의 활성 ADMIN');
  await page.getByTestId(`user-actions-${ME}`).click();
  await expect(page.getByTestId(`disable-${ME}`)).toBeDisabled();
  await page.getByTestId(`edit-${ME}`).click();
  await expect(dlg.getByTestId('role-VIEWER')).toBeDisabled();
});

test('reject (reason >= 5), reopen, direct approve, disable and re-enable', async ({ page }) => {
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  const reason = page.getByTestId('user-reason-dialog');

  await rowAction(page, PENDING, 'reject');
  await reason.getByTestId('user-reason-input').fill('짧음');
  await expect(reason.getByTestId('user-reason-confirm')).toBeDisabled();
  await reason.getByTestId('user-reason-input').fill('직원 명단에 없음');
  await reason.getByTestId('user-reason-confirm').click();
  await expect(reason).toBeHidden();
  await expect.poll(() => calls.at(-1)).toEqual({ method: 'POST', path: `/admin/users/${PENDING}/reject`, body: { reason: '직원 명단에 없음' } });

  await page.getByTestId('users-status-REJECTED').click();
  await expect(page.getByTestId(`user-row-${REJECTED}`)).toContainText('사내 인사 정보 없음');
  await rowAction(page, REJECTED, 'reopen');
  await reason.getByTestId('user-reason-input').fill('본사 확인 완료');
  await reason.getByTestId('user-reason-confirm').click();
  await expect.poll(() => calls.at(-1)).toEqual({ method: 'POST', path: `/admin/users/${REJECTED}/reopen`, body: { reason: '본사 확인 완료' } });

  await rowAction(page, REJECTED, 'approve');
  const dlg = page.getByTestId('user-access-dialog');
  await dlg.getByTestId('all-branches-checkbox').check();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toContainText('사유');
  await dlg.getByTestId('approve-reason-input').fill('재입사');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => calls.at(-1)?.body).toEqual({ role: 'VIEWER', allBranches: true, reason: '재입사' });

  await page.getByTestId('users-status-APPROVED').click();
  await rowAction(page, MANAGER, 'disable');
  await expect(reason).toContainText('즉시 로그아웃');
  await page.keyboard.press('Escape');
  await expect(reason).toBeHidden();
  await rowAction(page, MANAGER, 'disable');
  await reason.getByTestId('user-reason-confirm').click();
  await expect.poll(() => calls.at(-1)).toEqual({ method: 'PATCH', path: `/admin/users/${MANAGER}`, body: { approvalStatus: 'DISABLED' } });

  await page.getByTestId('users-status-DISABLED').click();
  await rowAction(page, DISABLED, 'enable');
  await reason.getByTestId('user-reason-input').fill('복직');
  await reason.getByTestId('user-reason-confirm').click();
  await expect.poll(() => calls.at(-1)).toEqual({ method: 'PATCH', path: `/admin/users/${DISABLED}`, body: { approvalStatus: 'APPROVED', reason: '복직' } });
});

test('API error (last ADMIN) is shown in Korean inside the dialog', async ({ page }) => {
  await mockUsersApi(page);
  await page.route('**/api/v1/admin/users/*', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 409, json: { error: { code: 'LAST_ADMIN_PROTECTED', message: 'last admin' } } })
      : route.fallback(),
  );
  await page.goto('/settings?tab=users');
  await rowAction(page, MANAGER, 'disable');
  await page.getByTestId('user-reason-confirm').click();
  await expect(page.getByTestId('user-reason-dialog')).toContainText('최소 1명의 활성 ADMIN 계정이 유지되어야 합니다.');
});

test('pre-register: validates email/name/branches, sends lowercased body', async ({ page }) => {
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await page.getByTestId('create-user-btn').click();
  const dlg = page.getByTestId('user-access-dialog');
  await expect(dlg).toContainText('사전 계정 등록');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toHaveText('올바른 이메일 주소를 입력해 주세요.');
  await dlg.getByTestId('create-user-email').fill(' New.Staff@Wangbijib.com ');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toHaveText('이름을 입력해 주세요.');
  await dlg.getByTestId('create-user-name').fill('신입 매니저');
  await dlg.getByTestId('role-MANAGER').check();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toContainText('지점을 1개 이상');
  expect(calls).toHaveLength(0);
  await dlg.getByTestId('branch-multiselect-trigger').click();
  await dlg.getByTestId('branch-opt-jongno').check();
  await page.keyboard.press('Escape');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)).toEqual({
    method: 'POST',
    path: '/admin/users',
    body: { email: 'new.staff@wangbijib.com', name: '신입 매니저', role: 'MANAGER', branchIds: [BRANCH_2] },
  });
  await expect(page.getByText('신입 매니저 계정을 MANAGER(으)로 사전 등록했습니다.')).toBeVisible();

  await page.getByTestId('create-user-btn').click();
  await dlg.getByTestId('create-user-email').fill('boss@wangbijib.com');
  await dlg.getByTestId('create-user-name').fill('본사');
  await dlg.getByTestId('role-ADMIN').check();
  await dlg.getByTestId('user-access-confirm').click();
  expect(calls.at(-1)!.body).toEqual({ email: 'boss@wangbijib.com', name: '본사', role: 'ADMIN' });
});

test('pre-register 409 EMAIL_ALREADY_REGISTERED and unknown branch / account state errors', async ({ page }) => {
  await mockUsersApi(page);
  let gets = 0;
  await page.route('**/api/v1/admin/users', (route) => {
    if (route.request().method() === 'GET') {
      gets += 1;
      return route.fallback();
    }
    return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'EMAIL_ALREADY_REGISTERED' } } } });
  });
  await page.route(`**/api/v1/admin/users/${MANAGER}`, (route) =>
    route.fulfill({ status: 400, json: { error: { code: 'VALIDATION_ERROR', message: 'x', details: { unknownBranchIds: ['zzz'] } } } }),
  );
  await page.route(`**/api/v1/admin/users/${REJECTED}/reopen`, (route) =>
    route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'INVALID_ACCOUNT_STATE' } } } }),
  );
  await page.goto('/settings?tab=users');
  await expect.poll(() => gets).toBe(1);

  await page.getByTestId('create-user-btn').click();
  const dlg = page.getByTestId('user-access-dialog');
  await dlg.getByTestId('create-user-email').fill('owner@wangbijib.com');
  await dlg.getByTestId('create-user-name').fill('중복');
  await dlg.getByTestId('role-ADMIN').check();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toHaveText('이미 등록된 이메일입니다. 목록에서 해당 계정을 확인하세요.');
  await expect.poll(() => gets).toBe(2);
  await page.keyboard.press('Escape');

  await rowAction(page, MANAGER, 'edit');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('user-access-error')).toContainText('존재하지 않는 지점이 포함되어 있습니다');
  await page.keyboard.press('Escape');

  await rowAction(page, REJECTED, 'reopen');
  await page.getByTestId('user-reason-input').fill('재검토');
  await page.getByTestId('user-reason-confirm').click();
  await expect(page.getByTestId('user-reason-dialog')).toContainText('현재 계정 상태에서는 처리할 수 없습니다');
  await expect.poll(() => gets).toBe(3);
});

test('super admin: SUPER ADMIN role choice sends role ADMIN + isSuperAdmin; plain ADMIN cannot edit a super admin', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, isSuperAdmin: true });
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await rowAction(page, MANAGER, 'edit');
  const dlg = page.getByTestId('user-access-dialog');
  await dlg.getByTestId('role-SUPER_ADMIN').check();
  await expect(dlg.getByTestId('admin-all-branches-note')).toBeVisible();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toBeHidden();
  expect(calls.at(-1)!.body).toEqual({ role: 'ADMIN', isSuperAdmin: true });
});

test('plain ADMIN: no SUPER ADMIN choice, super admin rows are locked', async ({ page }) => {
  await page.route('**/api/v1/admin/users**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            data: [
              { id: ME, email: 'owner@wangbijib.com', name: '왕비집 관리자', role: 'ADMIN', approvalStatus: 'APPROVED', branchIds: [] },
              { id: MANAGER, email: 'boss@wangbijib.com', name: '대표', role: 'ADMIN', isSuperAdmin: true, approvalStatus: 'APPROVED', branchIds: [] },
            ],
          },
        })
      : route.fallback(),
  );
  await page.goto('/settings?tab=users');
  await expect(page.getByTestId(`user-role-${MANAGER}`)).toContainText('슈퍼관리자');
  await expect(page.getByTestId(`user-role-${MANAGER}`)).toHaveClass(/bg-slate-200/); // not sand, not wine
  await page.getByTestId(`user-actions-${MANAGER}`).click();
  await expect(page.getByTestId(`edit-${MANAGER}`)).toBeDisabled();
  await expect(page.getByTestId(`disable-${MANAGER}`)).toBeDisabled();
  await page.keyboard.press('Escape');
  await rowAction(page, ME, 'edit');
  await expect(page.getByTestId('user-access-dialog').getByTestId('role-SUPER_ADMIN')).toHaveCount(0);
});

test('user list is a one-line table; ⋮ menu: aria, arrow keys, Esc back to the button, outside click, red destructive items', async ({ page }) => {
  await mockUsersApi(page);
  await page.goto('/settings/users');
  const row = page.getByTestId(`user-row-${MANAGER}`);
  await expect(row).toBeVisible();
  expect((await row.boundingBox())!.height).toBeLessThanOrEqual(48);
  await expect(page.getByTestId('users-table').locator('th')).toHaveText(['이름', '이메일', '상태', '역할', '지점', '가입 신청', '작업']);
  // Role badges: neither sand (selection) nor wine (actions)
  await expect(page.getByTestId(`user-role-${MANAGER}`)).not.toHaveClass(/select-bg|8B2635/);

  const kebab = page.getByTestId(`user-actions-${MANAGER}`);
  await expect(kebab).toHaveAttribute('aria-label', '사용자 작업');
  await expect(kebab).toHaveAttribute('aria-haspopup', 'menu');
  await expect(kebab).toHaveAttribute('aria-expanded', 'false');
  await kebab.click();
  await expect(kebab).toHaveAttribute('aria-expanded', 'true');
  const menu = page.getByRole('menu', { name: '사용자 작업' });
  await expect(menu.getByTestId(`edit-${MANAGER}`)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByTestId(`disable-${MANAGER}`)).toBeFocused();
  await expect(menu.getByTestId(`disable-${MANAGER}`)).toHaveClass(/text-rose-700/);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByTestId(`edit-${MANAGER}`)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(kebab).toBeFocused();

  await kebab.click();
  await page.getByTestId('users-tab').click({ position: { x: 5, y: 5 } });
  await expect(menu).toHaveCount(0);
});

test('pre-register with motion on: a blocked save shakes the dialog and marks the field at fault red', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('console-motion'));
  const calls = await mockUsersApi(page);
  await page.goto('/settings?tab=users');
  await page.getByTestId('create-user-btn').click();
  const dlg = page.getByTestId('user-access-dialog');
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg).toHaveClass(/motion-shake/);
  const email = dlg.getByTestId('create-user-email');
  await expect(email).toHaveAttribute('data-invalid', '');
  expect(await email.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--error)';
    const red = getComputedStyle(probe).color;
    probe.remove();
    return getComputedStyle(el).borderTopColor === red;
  })).toBe(true); // the error red
  await expect(dlg).not.toHaveClass(/motion-shake/); // ends after the shake
  await email.fill('a@b.com');
  await expect(email).not.toHaveAttribute('data-invalid');
  await dlg.getByTestId('create-user-name').fill('n');
  await dlg.getByTestId('role-MANAGER').check();
  await dlg.getByTestId('user-access-confirm').click();
  await expect(dlg.getByTestId('branch-multiselect-trigger')).toHaveAttribute('data-invalid', '');
  expect(calls).toHaveLength(0);
});
