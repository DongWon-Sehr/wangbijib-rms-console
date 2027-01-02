import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { answerConfirm } from './confirm';
import { clickNav, expectInViewport, expectNoHorizontalOverflow } from './layout';
import { BRANCH_1, BRANCH_2, CHARGE_EXCLUDED, CHARGE_HQ, CHARGE_KRW, CHARGE_LINKED, CHARGE_PAID, CHARGE_PENDING, CHARGE_UNMAPPED, inPeriod, mockConsoleApi, RES_1, settlementBoard, settlements } from './mock-api';
import { chooseOption, openList } from './select';

// Phones only get a notice: mobile-layout.spec.ts.
test.skip(({ isMobile }) => isMobile, 'PC only');

const charges = (page: Page) => page.getByTestId('settlements-rows');
const linkButton = (page: Page, chargeId: string) => page.getByTestId(`settlement-link-${chargeId}`);

/** Answers PATCH /admin/settlements/charges/:id and records each call; also counts settlement GETs. */
async function track(page: Page, status = 200) {
  const patches: Array<{ id: string; body: unknown }> = [];
  const gets: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.endsWith('/admin/settlements')) gets.push(u);
  });
  await page.route('**/api/v1/admin/settlements/charges/*', (route) => {
    patches.push({ id: route.request().url().split('/').pop()!, body: route.request().postDataJSON() });
    return status === 200
      ? route.fulfill({ json: { data: {} } })
      : route.fulfill({ status, json: { error: { code: 'INTERNAL_ERROR', message: 'x' } } });
  });
  return { patches, gets };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T03:00:00Z'));
});

test('ADMIN: menu, totals per currency, 미확인 fees, provider, customer and mapping columns', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { gets } = await track(page);
  await page.goto('/reservations');
  await clickNav(page, 'nav-settlements');
  await expect(page).toHaveURL(/\/settlements$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('정산');
  await expect.poll(() => gets.at(-1)?.search).toBe('?from=2026-11-01&to=2026-11-30');

  const totals = page.getByTestId('settlements-totals').locator('tbody tr');
  await expect(page.getByTestId('settlements-totals').locator('tr:last-child th')).toHaveText(['지점', '통화', '건수', '결제금액', '환불금액', '수수료', '지점이 받을 정산액', '지점이 낼 수수료액', '지점이 받을 정산액', '지점이 낼 수수료액', '상태', '관리']);
  await expect(totals).toHaveCount(4);
  // KRW stays on its own line; its fee is unknown, so no amount is claimed.
  await expect(totals.nth(0).locator('td')).toHaveText(['왕비집 명동중앙점', 'KRW', '1', '140,000', '0', '미확인', '미확인', '미확인', '—', '—', '미확정', '확정']);
  // Legacy and new charges of one currency share a line.
  await expect(totals.nth(1).locator('td')).toHaveText(['USD', '2', '300.00', '100.00', '12.20', '190.90', '3.10']);
  await expect(totals.nth(2).locator('td')).toHaveText(['왕비집 종로점', 'USD', '3', '300.00', '0.00', '8.60지점 부담 아님 4.00 별도', '100.00', '8.60', '—', '—', '미확정', '확정']);
  await expect(totals.nth(3)).toContainText('지점 미연결');

  await expect(page.locator('main')).toContainText('방문일 기준으로 집계하며, 방문일이 없는 결제는 매입일을 기준으로 합니다.');
  await expect(charges(page)).toContainText('Alex Example');
  await expect(charges(page)).toContainText('PayPal');
  await expect(charges(page)).toContainText('취소(100%)');
  await expect(charges(page)).toContainText('미확인');
  await expect(charges(page)).toContainText('EXIMBAY');
  const item = (id: string) => charges(page).locator('tr').filter({ has: linkButton(page, id) });
  await expect(item(CHARGE_LINKED)).toContainText('3.10'); // fee 4.70 less the 1.60 returned
  await expect(item(CHARGE_LINKED)).not.toContainText('4.70');
  await expect(item(CHARGE_LINKED)).toContainText('—'); // nothing to pay the branch
  await expect(item(CHARGE_PAID)).toContainText('지급 완료');
  // Visit date, then the capture and refund dates (KST); — when the visit date is not known.
  const dates = (id: string) => item(id).locator('td:nth-child(-n+2)');
  await expect(dates(CHARGE_LINKED)).toHaveText(['2026-11-01', '2026-11-212026-11-25']);
  await expect(dates(CHARGE_UNMAPPED)).toHaveText(['—', '2026-11-212026-11-25'])
  await expect(dates(CHARGE_PAID)).toHaveText(['—', '2026-11-21—']); // not refunded
  // Fee, its bearer and the two owed amounts, in that order.
  const amounts = (id: string) => item(id).locator('td:nth-child(n+7):nth-child(-n+12)');
  await expect(amounts(CHARGE_LINKED)).toHaveText(['100.00', '100.00', '3.10', 'Y', '—', '3.10']);
  await expect(amounts(CHARGE_HQ)).toHaveText(['100.00', '0.00', '4.00', 'N', '100.00', '—']);
  await expect(amounts(CHARGE_PENDING)).toHaveText(['100.00', '0.00환불 예정', '4.70', 'Y', '—', '4.70']);
  await expect(amounts(CHARGE_EXCLUDED)).toHaveText(['100.00', '0.00', '4.20', '—', '—', '—']);
  await expect(page.locator('main')).not.toContainText(/본점|본사/);
  await expectNoHorizontalOverflow(page);
  // The last column ([연결]) is reachable without scrolling the table sideways.
  expect(await charges(page).evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath('settlements.png'), fullPage: true });

  // 미연결만 보기 narrows the list only and lives in the URL.
  await page.getByTestId('settlements-unmapped-only').click();
  await expect(page).toHaveURL(/unmapped=1/);
  await expect(linkButton(page, CHARGE_UNMAPPED)).toBeVisible();
  await expect(linkButton(page, CHARGE_LINKED)).toHaveCount(0);
  await expect(totals).toHaveCount(4);
});

test('MANAGER: own branches only, no 지점 미연결, provider, customer or mapping controls; VIEWER has no page', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await page.goto('/settlements?unmapped=1');
  await expect(page.getByTestId('settlements-totals').locator('tbody tr')).toHaveCount(2);
  await expect(charges(page)).toContainText('WBJ-9NEW22'); // ?unmapped=1 is ignored
  for (const text of ['지점 미연결', '결제사', '고객명', '연결 상태', 'Mina Sample', 'Stripe', 'EXIMBAY']) {
    await expect(page.locator('main')).not.toContainText(text);
  }
  await expect(page.getByTestId('settlements-unmapped-only')).toHaveCount(0);
  await expect(linkButton(page, CHARGE_LINKED)).toHaveCount(0);
});

test('건별 내역 지점 filter: 전체 지점, several branches, 지점 미연결, with 미연결만 보기; totals and request stay', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { gets } = await track(page);
  await page.goto('/settlements');
  const title = (n: number) => page.getByRole('heading', { name: `건별 내역 (${n}건)` });
  const trigger = page.getByTestId('settlements-list-branch-trigger');
  await expect(title(8)).toBeVisible();
  await expect(trigger).toHaveText('전체 지점');
  await trigger.click();
  await expectInViewport(page, page.getByTestId('settlements-list-branch-panel'));
  await page.getByTestId('branch-opt-unassigned').click();
  await expect(title(6)).toBeVisible(); // two branches
  await expect(trigger).toHaveText('지점 (2/3)');
  await page.getByTestId('branch-opt-jongno').click();
  await expect(title(3)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`listBranchIds=${BRANCH_1}`));
  await expect(page.getByTestId('settlements-totals').locator('tbody tr')).toHaveCount(4);
  expect(gets).toHaveLength(1);

  await page.reload(); // the URL keeps it
  await expect(title(3)).toBeVisible();
  await page.getByTestId('settlements-unmapped-only').click();
  await expect(title(0)).toBeVisible();
  await expect(page.getByText('조건에 맞는 결제가 없습니다.')).toBeVisible();
  await trigger.click();
  await page.getByTestId('branch-opt-unassigned').click();
  await expect(title(1)).toBeVisible();
  await page.getByRole('button', { name: '전체 선택', exact: true }).click();
  await expect(trigger).toHaveText('전체 지점');
  await expect(page).not.toHaveURL(/listBranchIds/);
  await expect(title(1)).toBeVisible();
});

test('MANAGER list filter has no 지점 미연결', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await page.goto('/settlements');
  await page.getByTestId('settlements-list-branch-trigger').click();
  await expect(page.getByTestId('branch-opt-myeongdong-central')).toBeVisible();
  await expect(page.getByTestId('branch-opt-unassigned')).toHaveCount(0);
});

test('fee breakdown, and an editable fee for EXIMBAY only', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches } = await track(page);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_LINKED).click();
  await expect(page.getByTestId('mapping-charge')).toContainText('결제 수수료 USD 4.70 − 환급 수수료 USD 1.60 = 최종 수수료 USD 3.10');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);

  await linkButton(page, CHARGE_KRW).click();
  await expect(page.getByTestId('mapping-charge')).toContainText('미확인');
  await expect(page.getByTestId('mapping-fee')).toHaveValue('');
  await page.getByTestId('mapping-fee').fill('200000');
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('mapping-error')).toContainText('수수료');
  await page.getByTestId('mapping-fee').fill('4900');
  await page.getByTestId('mapping-branch-paid').check();
  await page.screenshot({ path: test.info().outputPath('mapping-eximbay.png') });
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
  expect(patches).toEqual([
    { id: CHARGE_KRW, body: { mapping: 'LINKED', reservationId: RES_1, note: '확인함', feeBearer: 'BRANCH', branchPaid: true, refundPending: false, manualRefund: null, fee: 4900 } },
  ]);
});

test('환불 예정: only with money left to refund, never together with 이미 지급함', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches } = await track(page);
  await page.goto('/settlements');
  const pending = page.getByTestId('mapping-refund-pending');
  const paid = page.getByTestId('mapping-branch-paid');
  await linkButton(page, CHARGE_LINKED).click(); // refunded in full
  await expect(paid).toBeVisible();
  await expect(pending).toHaveCount(0);
  await page.keyboard.press('Escape');

  await linkButton(page, CHARGE_PENDING).click();
  await expect(pending).toBeChecked();
  await expect(page.getByText('고객에게 환불할 예정인 예약금입니다. 환불 후 최종 수수료만 산정합니다.')).toBeVisible();
  await expect(paid).toBeDisabled();
  await pending.uncheck();
  // Only the box toggles, not its text.
  await page.getByText('지점에 이미 지급함', { exact: true }).click();
  await page.getByText('환불 예정', { exact: true }).last().click();
  await expect(paid).not.toBeChecked();
  await expect(pending).not.toBeChecked();
  await page.getByRole('checkbox', { name: '지점에 이미 지급함' }).check();
  await expect(pending).toBeDisabled();
  await paid.uncheck();
  await pending.check();
  await pending.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('mapping-pending.png') });
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({ id: CHARGE_PENDING, body: { mapping: 'MANUAL', refundPending: true, branchPaid: false } });
});

/** The header copy is right under the top bar, opaque, on top of the rows and aligned with the real columns. */
async function expectStuckHead(page: Page, testId: string) {
  const headCopy = page.getByTestId(`${testId}-head`);
  await expect(headCopy).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => {
    const bar = (await page.getByTestId('topbar').boundingBox())!;
    return Math.abs((await headCopy.boundingBox())!.y - (bar.y + bar.height));
  }).toBeLessThanOrEqual(1);
  const state = await headCopy.evaluate((el, id) => {
    const xs = (root: Element) => [...root.querySelectorAll('th')].map((th) => th.getBoundingClientRect()).flatMap((b) => [b.left, b.right]);
    const real = xs(document.querySelector(`[data-testid="${id}"]`)!);
    const b = el.getBoundingClientRect();
    return {
      background: getComputedStyle(el).backgroundColor,
      onTop: el.contains(document.elementFromPoint(b.x + 5, b.y + b.height / 2)),
      offset: Math.max(...xs(el).map((x, i) => Math.abs(x - real[i]!))),
    };
  }, testId);
  expect(state.background).toMatch(/^rgb\(/);
  expect(state.onTop).toBe(true);
  expect(state.offset).toBeLessThanOrEqual(1);
}
/** Scrolls the page so that the body row `n` of the table sits at `y`. */
const scrollRowTo = (page: Page, testId: string, n: number, y: number) =>
  page.getByTestId(testId).locator('tbody tr').nth(n).evaluate((tr, top) => window.scrollBy(0, tr.getBoundingClientRect().top - top), y);

for (const width of [1280, 1024, 800]) {
  test(`column headers stay below the top bar while their table is on screen (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 480 });
    await mockConsoleApi(page, { authed: true });
    const data = settlements('ADMIN');
    const rows = Array.from({ length: 10 }, (_, n) => data.rows.map((r) => ({ ...r, chargeId: r.chargeId && `${r.chargeId}-${n}` }))).flat();
    await page.route('**/api/v1/admin/settlements?**', (route) => route.fulfill({ json: { data: { ...data, rows } } }));
    await page.goto('/settlements');
    await expect(page.getByTestId('settlements-rows').locator('tbody tr')).toHaveCount(80);

    await scrollRowTo(page, 'settlements-totals', 1, 80);
    await expectStuckHead(page, 'settlements-totals');
    await page.screenshot({ path: test.info().outputPath(`sticky-totals-${width}.png`) });

    for (const n of [10, 60]) {
      await scrollRowTo(page, 'settlements-rows', n, 80);
      await expectStuckHead(page, 'settlements-rows');
      await expect(page.getByTestId('settlements-totals-head')).not.toBeInViewport(); // gave way
    }
    // Sideways, where the table is wider than its card.
    await page.getByTestId('settlements-rows').evaluate((t) => (t.parentElement!.scrollLeft = 10_000));
    await expectStuckHead(page, 'settlements-rows');
    await page.screenshot({ path: test.info().outputPath(`sticky-rows-${width}.png`) });

    // An open dropdown and a dialog are above the header.
    await linkButton(page, `${CHARGE_UNMAPPED}-8`).click();
    await expect(page.getByTestId('settlement-mapping-dialog')).toBeVisible();
    expect(await page.getByTestId('settlements-rows-head').evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + 5, b.y + b.height / 2));
    })).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId('settlements-list-branch-trigger').click();
    const panel = page.getByTestId('settlements-list-branch-panel');
    await expectInViewport(page, panel);
    expect(await panel.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((f) => el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height * f)));
    })).toBe(true);
    await expectNoHorizontalOverflow(page);
  });
}

/** A confirmed settlement of BRANCH_1 for November (the default period of these tests). */
const statement = (p: Record<string, unknown> = {}) => ({
  id: '55555555-5555-4555-8555-555555555501',
  branchId: BRANCH_1,
  branchNameKo: '왕비집 명동중앙점',
  month: '2026-11',
  status: 'CONFIRMED',
  rates: { USD: 1450.5 },
  rateDate: '2026-11-30',
  amounts: [{ currency: 'USD', payToBranch: 190.9, dueFromBranch: 3.1 }],
  payToBranchKrw: 276900,
  dueFromBranchKrw: 4497,
  confirmedAt: '2026-12-01T03:00:00.000Z',
  confirmedByName: '왕비집 관리자',
  paidOn: null,
  paidNote: null,
  changedCount: 0,
  ...p,
});
type Post = { path: string; body: any };
/** GET /admin/settlements with `statements`, and every POST under it recorded and answered by `answer`. */
async function mockStatements(page: Page, role: 'ADMIN' | 'MANAGER', state: { statements: unknown[] } & Record<string, unknown>, answer: (p: Post) => { status?: number; json: unknown }) {
  const posts: Post[] = [];
  await page.route('**/api/v1/admin/settlements?**', (route) => route.fulfill({ json: { data: inPeriod(route.request().url(), { ...settlements(role), ...state }) } }));
  await page.route('**/api/v1/admin/settlements/{confirm,statements/**}', (route) => {
    const post = { path: new URL(route.request().url()).pathname.split('/settlements')[1]!, body: route.request().postDataJSON() };
    posts.push(post);
    return route.fulfill(answer(post));
  });
  return posts;
}
const confirmItem = (month: string, p: Record<string, unknown> = {}) => ({
  month, branchId: BRANCH_1, branchNameKo: '왕비집 명동중앙점', status: 'READY',
  amounts: [{ currency: 'USD', payToBranch: 100, dueFromBranch: 0 }],
  payToBranchKrw: null, dueFromBranchKrw: null, count: 2, adjustmentCount: 0, blockers: [], ...p,
});
/** Two clicks before React renders the first one: only one request may go out. */
const doubleClick = (l: Locator) => l.evaluate((el: HTMLElement) => [el.click(), el.click()]);
/** Dry run as the API answers it: KRW amounts only once the month has its rate. */
const dryRun = (body: any, months: string[], extra: Record<string, unknown> = {}) => {
  const sent = (m: string) => body.months?.find((x: any) => x.month === m);
  return {
    months: months.map((month) => ({ month, currencies: ['USD'], rateDate: sent(month)?.rateDate ?? null, rates: sent(month)?.rates ?? {}, unmappedCount: 0 })),
    items: months.map((month) => {
      const rate = sent(month)?.rates?.USD;
      return confirmItem(month, { ...(rate ? { payToBranchKrw: Math.round(100 * rate), dueFromBranchKrw: 0 } : {}), ...extra });
    }),
  };
};

/** Answers GET /admin/settlements/months from `answer` and counts the requests. */
async function mockBoard(page: Page, answer: () => { status?: number; json: unknown }) {
  const sent: string[] = [];
  await page.route('**/api/v1/admin/settlements/months', (route) => {
    sent.push(route.request().url());
    return route.fulfill(answer());
  });
  return sent;
}
const month = (page: Page, value: string) => page.getByTestId(`settlement-month-${value}`);
const ringed = (page: Page) =>
  page.locator('[data-testid^="settlement-month-"][aria-current]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!.slice(-7)).sort());

test('month board: every state by text and colour, names, links; 미연결 badge', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settlements');
  const board = page.getByTestId('settlement-board');
  await expect(board).toContainText('전체 지점 기준');
  await expect(page.getByTestId('unmapped-total')).toHaveText('미연결 12건');
  for (const [value, name, colour] of [
    ['2025-10', '2025년 10월 없음', /bg-stone-50/],
    ['2025-11', '2025년 11월 완료 결제 2건', /bg-emerald-100/],
    ['2025-12', '2025년 12월 미연결 10건 미확정 결제 11건', /bg-rose-100/], // every branch is paid
    ['2026-09', '2026년 9월 확정 결제 2건', /bg-blue-100/],
    ['2026-10', '2026년 10월 미연결 1건 미확정 결제 3건', /bg-rose-100/],
    ['2026-11', '2026년 11월 미확정 결제 3건', /bg-amber-100/],
    ['2026-12', '2026년 12월 미연결 1건 진행 중 결제 1건', /bg-rose-100/],
  ] as const) {
    await expect(month(page, value)).toHaveAccessibleName(name);
    await expect(month(page, value)).toHaveRole('link');
    await expect(month(page, value)).toHaveClass(colour);
  }
  await expect(page.locator('[data-testid^="settlement-year-"]')).toHaveText([/^2026년/, /^2025년/]);
  await expect(page.getByTestId('settlement-board-older')).toHaveCount(0);
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`).locator('span').first()).toHaveClass(/bg-amber-100/);
  // One look per word, wherever it stands, and readable on its cell.
  const look = (value: string, word: string) =>
    month(page, value).getByText(word).evaluate((el) => {
      const { color, fontSize, fontWeight, lineHeight } = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const luminance = (css: string) => {
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [hi, lo] = [luminance(color), luminance(getComputedStyle(el.parentElement!).backgroundColor)].sort((a, b) => b - a);
      return { style: { color, fontSize, fontWeight, lineHeight }, contrast: Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100 };
    });
  const [alone, inRed, running, none] = [await look('2026-11', '미확정'), await look('2026-10', '미확정'), await look('2026-12', '진행 중'), await look('2025-10', '없음')];
  expect(inRed.style).toEqual(alone.style);
  expect(running.style).toEqual(none.style); // 진행 중 is styled like every grey state
  for (const l of [alone, inRed, running, none]) expect(l.contrast).toBeGreaterThanOrEqual(4.5);
  // Unlinked rows of the list stay marked.
  await expect(charges(page).locator('tr').filter({ has: linkButton(page, CHARGE_UNMAPPED) })).toHaveClass(/bg-rose-50/);
  // No text leaves its cell, also in the narrowest PC layout.
  for (const width of [1440, 1280, 1180, 1024, 900, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.locator('[data-testid^="settlement-month-"]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight).length), `${width}`).toBe(0);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`board-${width}.png`) });
  }
});

test('month board: a cell opens its month with the branch filter; the ring follows month, half-year and year; nothing moves', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/settlements?branchIds=${BRANCH_1}`);
  await expect(month(page, '2026-11')).toContainText('미확정');
  const ids = ['settlement-board', 'settlement-board-fold', 'settlement-month-2025-01', 'settlement-month-2026-12', 'period-unit-month', 'period-prev', 'period-select', 'period-next', 'branch-multiselect-trigger', 'settlements-totals'];
  // `settlements-totals` is the full-width table: only its position counts.
  const places = () => Promise.all(ids.map(async (id) => { const b = (await page.getByTestId(id).boundingBox())!; return [id, b.x, b.y + (await page.evaluate(() => window.scrollY))]; }));
  const first = await places();
  await expect.poll(() => ringed(page)).toEqual(['2026-11']);
  await month(page, '2025-12').click();
  await expect(page.getByTestId('period-picker')).toHaveAttribute('aria-label', '조회 기간 2025년 12월');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ unit: 'month', period: '2025-12', branchIds: BRANCH_1 });
  await expect.poll(() => ringed(page)).toEqual(['2025-12']);
  await expect.poll(places).toEqual(first);
  await page.getByTestId('period-unit-half').click();
  await expect.poll(() => ringed(page)).toEqual(['07', '08', '09', '10', '11', '12'].map((m) => `2025-${m}`));
  await expect.poll(places).toEqual(first);
  await page.getByTestId('period-unit-year').click();
  await expect.poll(() => ringed(page)).toHaveLength(12);
  await expect.poll(places).toEqual(first);
  await month(page, '2026-10').click();
  await expect.poll(() => ringed(page)).toEqual(['2026-10']);
  await expect.poll(places).toEqual(first);
});

test('month board: dragging over cells selects those months, in either direction and over years; a click still opens one', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/settlements?branchIds=${BRANCH_1}`);
  await expect(month(page, '2026-11')).toContainText('미확정');
  const drag = async (from: string, to: string) => {
    await month(page, from).hover();
    await page.mouse.down();
    await month(page, to).hover();
  };
  const picked = () => page.getByTestId('period-picker').getAttribute('aria-label');
  await drag('2026-08', '2026-10');
  await expect.poll(() => ringed(page)).toEqual(['2026-08', '2026-09', '2026-10']); // before the release
  await expect(page.getByTestId('period-picker')).toHaveAttribute('aria-label', '조회 기간 2026년 11월');
  await page.mouse.up();
  await expect.poll(picked).toBe('조회 기간 2026년 8월 ~ 2026년 10월');
  expect(new URL(page.url()).searchParams.get('branchIds')).toBe(BRANCH_1);
  await drag('2026-02', '2025-11');
  await page.mouse.up();
  await expect.poll(picked).toBe('조회 기간 2025년 11월 ~ 2026년 2월');
  // Released outside the board: the last cell counts. Back on the first cell: a click.
  await drag('2026-03', '2026-05');
  await page.getByTestId('period-picker').hover(); // on screen: scrolling would put another month under the mouse
  await page.mouse.up();
  await expect.poll(picked).toBe('조회 기간 2026년 3월 ~ 2026년 5월');
  await drag('2026-09', '2026-10');
  await month(page, '2026-09').hover();
  await page.mouse.up();
  await expect.poll(picked).toBe('조회 기간 2026년 9월');
  await month(page, '2026-10').click();
  await expect.poll(picked).toBe('조회 기간 2026년 10월');
});

test('month board: folding is remembered, and never changes by itself', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settlements');
  const fold = page.getByTestId('settlement-board-fold');
  const at = await fold.boundingBox();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await fold.click();
  await expect(fold).toHaveText('펼치기');
  expect((await fold.boundingBox())!.y).toBe(at!.y);
  await page.reload();
  await expect(page.getByTestId('unmapped-total')).toHaveText('미연결 12건');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(month(page, '2026-11')).toHaveCount(0);
  await page.getByTestId('period-prev').click();
  await expect(month(page, '2026-10')).toHaveCount(0);
  await fold.click();
  await page.reload();
  await expect(month(page, '2026-11')).toBeVisible();
});

test('month board: loading and errors take the same room; retry', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let fail = true;
  await page.route('**/api/v1/admin/settlements/months', async (route) => {
    await held;
    return fail ? route.fulfill({ status: 400, json: { error: { code: 'VALIDATION_ERROR', message: 'x' } } }) : route.fulfill({ json: { data: settlementBoard('ADMIN') } });
  });
  await page.goto('/settlements');
  await expect(page.getByTestId('settlements-totals')).toBeVisible();
  const place = async () => [await page.getByTestId('settlement-board').boundingBox(), await page.getByTestId('period-select').boundingBox()];
  await expect(month(page, '2026-10')).toHaveAccessibleName('2026년 10월'); // no state is claimed yet
  const loading = await place();
  release();
  await expect(page.getByTestId('settlement-board-error')).toContainText('월별 정산 상태를 불러오지 못했습니다.', { timeout: 15_000 });
  await expect(page.getByTestId('unmapped-total')).toHaveCount(0);
  await expect(month(page, '2026-10')).toHaveAccessibleName('2026년 10월');
  expect(await place()).toEqual(loading);
  fail = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(month(page, '2026-10')).toContainText('미연결 1건');
  await expect(page.getByTestId('settlement-board-error')).toHaveCount(0);
  expect(await place()).toEqual(loading);
});

/** The sample board without 미연결, which would block 확정. */
const linkedBoard = () => {
  const data = settlementBoard('ADMIN');
  return { unmappedTotal: 0, months: data.months.map((m) => ({ ...m, unmapped: 0 })) };
};

test('unlinked payments of the period block 확정 and lead to the list; those of the current month do not', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto(`/settlements?unit=range&period=2026-10~2026-11&branchIds=${BRANCH_1}`);
  const block = page.getByTestId('settlement-unmapped-block');
  await expect(block).toHaveText('미연결 1건을 처리해야 확정할 수 있습니다');
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_1}`)).toBeDisabled();
  await expect(page.getByTestId('settlement-confirm-all')).toBeDisabled();
  await block.click();
  await expect(page.getByTestId('settlements-unmapped-only')).toBeChecked();
  await expect(page.getByTestId('settlements-unmapped-only')).toBeInViewport();
  await expect(linkButton(page, CHARGE_UNMAPPED)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('branchIds')).toBeNull();
  await page.goto('/settlements?unit=range&period=2026-11~2026-12'); // December has one, but has not ended
  await expect(page.getByTestId('settlement-confirm-all')).toBeEnabled();
  await expect(block).toHaveCount(0);
});

test('확정: a yen rate is typed per 100 as the bank quotes it and sent per 1', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const posts = await mockStatements(page, 'ADMIN', { statements: [] }, ({ body }) => {
    const data = dryRun(body, ['2026-11']);
    data.months[0]!.currencies = ['USD', 'JPY'];
    return { json: { data } };
  });
  await page.goto('/settlements');
  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('환율 (1 USD)');
  await expect(dialog).toContainText('환율 (100 JPY)');
  await page.getByTestId('confirm-rate-USD').fill('1450.5');
  await page.getByTestId('confirm-rate-JPY').fill('835.27');
  await expect(page.getByTestId('confirm-save')).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('confirm-yen.png') });
  await page.getByTestId('confirm-save').click();
  await expect(dialog).toHaveCount(0);
  expect(posts.find((p) => !p.body.dryRun)!.body.months[0].rates).toEqual({ USD: 1450.5, JPY: 8.3527 });
});

test('month board: refreshed after linking and after 확정; no badge at 0; current month 진행 중', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await track(page);
  const data = settlementBoard('ADMIN');
  const set = (value: string, over: object) => { data.months = data.months.map((m) => (m.month === value ? { ...m, ...over } : m)); };
  const sent = await mockBoard(page, () => ({ json: { data } }));
  await mockStatements(page, 'ADMIN', { statements: [] }, ({ body }) => {
    if (!body.dryRun) set('2026-11', { unconfirmed: 0, confirmed: 3 });
    return { json: { data: dryRun(body, ['2026-11']) } };
  });
  await page.goto('/settlements');
  await expect(month(page, '2026-12')).toContainText('미연결 1건');
  expect(sent).toHaveLength(1);
  await linkButton(page, CHARGE_UNMAPPED).click();
  await page.getByTestId('mapping-mode-EXCLUDED').click();
  await page.getByTestId('mapping-note').fill('시험 결제');
  for (const m of ['2025-12', '2026-10', '2026-12']) set(m, { unmapped: 0 });
  data.unmappedTotal = 0;
  await page.getByTestId('mapping-save').click();
  await expect(month(page, '2026-10')).toHaveAccessibleName(/^2026년 10월 미확정 결제/);
  await expect(page.getByTestId('unmapped-total')).toHaveCount(0);
  await expect(month(page, '2026-12')).toHaveAccessibleName(/^2026년 12월 진행 중 결제/);
  await expect(month(page, '2026-12')).toHaveAttribute('title', '당월 정산은 월 마감 후 확정할 수 있습니다');
  expect(sent).toHaveLength(2);

  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  await page.getByTestId('confirm-rate-USD').fill('1450');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩145,000');
  await page.getByTestId('confirm-save').click();
  await expect(month(page, '2026-11')).toHaveAccessibleName(/^2026년 11월 확정 결제/);
});

test('month board: an older year folds only when all its months are 완료; future months are no links unless they have unlinked payments', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-05T03:00:00Z'));
  await mockConsoleApi(page, { authed: true });
  const data = settlementBoard('ADMIN');
  const setOld = (m: object) => (data.months = [...data.months.filter((x) => !x.month.startsWith('2025')), { month: '2025-12', payments: 0, unmapped: 0, unconfirmed: 0, confirmed: 0, paid: 0, ended: true, ...m }].sort((a, b) => (a.month < b.month ? -1 : 1)));
  data.months.push({ month: '2027-04', payments: 0, unmapped: 1, unconfirmed: 0, confirmed: 0, paid: 0, ended: false });
  await mockBoard(page, () => ({ json: { data: { ...data, unmappedTotal: 13 } } }));
  const older = page.getByTestId('settlement-board-older');
  const rows = page.locator('[data-testid^="settlement-year-"]');
  for (const left of [{ unmapped: 10 }, { unconfirmed: 1 }, { confirmed: 1 }]) {
    setOld(left);
    await page.goto('/settlements');
    await expect(month(page, '2025-12')).toContainText(/미연결 10건|미확정|확정/);
    await expect(rows).toHaveText([/^2027년/, /^2026년/, /^2025년/]);
    await expect(older).toHaveCount(0);
  }
  setOld({ paid: 1 });
  await page.goto('/settlements');
  await expect(older).toHaveText('이전 연도 보기');
  await expect(rows).toHaveText([/^2027년/, /^2026년/]);
  await older.click();
  await expect(month(page, '2025-12')).toContainText('완료');
  await expect(older).toHaveAttribute('aria-expanded', 'true');
  await expect(month(page, '2027-03')).toHaveText('2027년 3월');
  await expect(month(page, '2027-03')).not.toHaveAttribute('href');
  await month(page, '2027-04').click();
  await expect(page.getByTestId('period-select')).toHaveText('2027년 4월');
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('진행 중');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveCount(0);
  await page.getByTestId('period-prev').click();
  await expect(page.getByTestId('period-next')).toBeDisabled();
});

test('month board: MANAGER sees no 미연결, even if the API sent it', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await mockBoard(page, () => ({ json: { data: settlementBoard('ADMIN') } }));
  await page.goto('/settlements');
  await expect(month(page, '2026-10')).toHaveAccessibleName(/^2026년 10월 미확정 결제/);
  await expect(month(page, '2026-12')).toHaveAccessibleName(/^2026년 12월 진행 중 결제/);
  await expect(page.getByTestId('settlement-board')).not.toContainText('미연결');
  await expect(page.getByTestId('settlement-board')).toContainText('담당 지점 기준');
  // The API counts the manager's own branches only: none of them waiting = 확정 or 완료, whatever other branches do.
  const data = settlementBoard('MANAGER');
  data.months = data.months.map((m) => ({ ...m, unconfirmed: 0, ...(m.month === '2026-10' ? { paid: 1 } : m.month === '2026-11' ? { confirmed: 1 } : {}) }));
  await mockBoard(page, () => ({ json: { data } }));
  await page.reload();
  await expect(month(page, '2026-10')).toHaveAccessibleName(/^2026년 10월 완료 결제/);
  await expect(month(page, '2026-11')).toHaveAccessibleName(/^2026년 11월 확정 결제/);
});

test('확정 of one branch: server preview with the typed rate, then the month is fixed', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const state: { statements: unknown[] } = { statements: [] };
  const posts = await mockStatements(page, 'ADMIN', state, ({ body }) => {
    if (!body.dryRun) state.statements = [statement({ changedCount: 2 })];
    return { json: { data: dryRun(body, ['2026-11']) } };
  });
  await page.goto('/settlements');
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('미확정');
  await expect(page.getByTestId(`statement-download-${BRANCH_1}`)).toHaveCount(0);
  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  const dialog = page.getByTestId('settlement-confirm-dialog');
  await expect(dialog).toContainText('2026년 11월 정산 확정');
  await expect(page.getByTestId('confirm-rate-date')).toHaveValue('2026-11-30'); // Monday
  await expect(page.getByTestId('confirm-save')).toBeDisabled();
  await page.getByTestId('confirm-rate-USD').fill('1450.5');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩145,050');
  await expectInViewport(page, dialog);
  await page.screenshot({ path: test.info().outputPath('confirm.png') });
  await doubleClick(page.getByTestId('confirm-save'));
  await expect(dialog).toHaveCount(0);
  expect(posts[0]).toEqual({ path: '/confirm', body: { dryRun: true, branchIds: [BRANCH_1], months: [{ month: '2026-11' }] } });
  expect(posts.filter((p) => !p.body.dryRun)).toEqual([
    { path: '/confirm', body: { dryRun: false, branchIds: [BRANCH_1], months: [{ month: '2026-11', rateDate: '2026-11-30', rates: { USD: 1450.5 } }], expected: [{ month: '2026-11', branchId: BRANCH_1, payToBranchKrw: 145050, dueFromBranchKrw: 0 }] } },
  ]);
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('확정다음 정산 조정 2건');
  await expect(page.getByTestId(`settlement-krw-pay-${BRANCH_1}`)).toHaveText('276,900');
  await expect(page.getByTestId(`settlement-krw-due-${BRANCH_1}`)).toHaveText('4,497');
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_1}`)).toHaveCount(0);
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_2}`)).toBeAttached();
  await page.screenshot({ path: test.info().outputPath('confirmed.png'), fullPage: true });
});

test('확정 blocked: the charges in the way are listed and nothing can be saved', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const blockers = [{ reason: 'FEE_UNKNOWN', reservationCode: 'WBJ-8K3P2M', chargeId: null }, { reason: 'REFUND_PENDING', reservationCode: null, chargeId: CHARGE_PENDING }];
  const posts = await mockStatements(page, 'ADMIN', { statements: [] }, ({ body }) => ({ json: { data: dryRun(body, ['2026-11'], { status: 'BLOCKED', blockers }) } }));
  await page.goto('/settlements');
  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  await expect(page.getByTestId('confirm-blocked').locator('li')).toHaveText([
    '왕비집 명동중앙점 · WBJ-8K3P2M · 수수료 미확인',
    '왕비집 명동중앙점 · 예약번호 없는 결제 · 환불 예정',
  ]);
  await page.getByTestId('confirm-rate-USD').fill('1450');
  await expect.poll(() => posts.at(-1)?.body.months?.[0].rates).toEqual({ USD: 1450 });
  await expect(page.getByTestId('confirm-save')).toBeDisabled();
});

test('11월 모두 확정: every open branch of that month; a failed save is sent once and keeps the dialog', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockBoard(page, () => ({ json: { data: linkedBoard() } }));
  const posts = await mockStatements(page, 'ADMIN', { statements: [] }, ({ body }) =>
    body.dryRun ? { json: { data: dryRun(body, ['2026-10']) } } : { status: 409, json: { error: { code: 'CONFLICT', message: 'x' } } },
  );
  await page.goto('/settlements');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('11월 모두 확정');
  await page.getByTestId('period-prev').click();
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('10월 모두 확정');
  await page.getByTestId('settlement-confirm-all').click();
  await expect(page.getByTestId('confirm-rate-date')).toHaveValue('2026-10-30'); // the 31st is a Saturday
  await page.getByTestId('confirm-rate-USD').fill('1400');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩140,000');
  await page.getByTestId('confirm-save').click();
  await expect(page.getByTestId('confirm-error')).toBeVisible();
  await expect(page.getByTestId('confirm-save')).toBeEnabled();
  expect(posts[0]!.body).toEqual({ dryRun: true, months: [{ month: '2026-10' }] });
  expect(posts.filter((p) => !p.body.dryRun).map((p) => p.body)).toEqual([
    { dryRun: false, months: [{ month: '2026-10', rateDate: '2026-10-30', rates: { USD: 1400 } }], expected: [{ month: '2026-10', branchId: BRANCH_1, payToBranchKrw: 140000, dueFromBranchKrw: 0 }] },
  ]);
});

test('narrowing the window: the page gives way to the notice, an open dialog keeps what was typed, nothing is requested', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { gets } = await track(page);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_UNMAPPED).click();
  await page.getByTestId('mapping-note').fill('확인 중');
  const before = gets.length;
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(page.getByTestId('settlements-pc-only')).toBeVisible();
  await expect(page.getByTestId('settlements-totals')).toHaveCount(0);
  await expect(page.getByTestId('mapping-note')).toHaveValue('확인 중');
  expect(gets).toHaveLength(before);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId('settlements-totals')).toBeVisible();
  await expect(page.getByTestId('mapping-note')).toHaveValue('확인 중');
});

test('half-year: the state of the month furthest behind; 정산 없음; an adjustment alone counts', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockBoard(page, () => ({ json: { data: linkedBoard() } }));
  const base = settlements('ADMIN');
  const row = (branchId: string, settlementDate: string) => ({ ...base.rows[3]!, branchId, settlementDate });
  const st = (branchId: string, value: string, status = 'CONFIRMED') => statement({ id: `${branchId}-${value}`, branchId, month: value, status });
  const state = {
    branches: base.branches as Array<{ branchId: string | null; branchNameKo: string; totals: unknown[] }>,
    pendingAdjustments: [] as unknown[],
    rows: ['2026-09-02', '2026-10-02', '2026-11-02', '2026-12-02'].map((d) => row(BRANCH_1, d)) as unknown[],
    statements: [st(BRANCH_1, '2026-09', 'PAID'), st(BRANCH_1, '2026-11')] as unknown[],
  };
  await mockStatements(page, 'ADMIN', state, () => ({ json: {} }));
  await page.goto('/settlements?unit=half&period=2026-H2');
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('미확정3개월 중 1개월 미확정'); // December has not ended
  await expect(page.getByTestId(`settlement-krw-pay-${BRANCH_1}`)).toHaveText('—');
  for (const id of ['download', 'pay', 'cancel', 'unpay']) await expect(page.getByTestId(`statement-${id}-${BRANCH_1}`)).toHaveCount(0);
  await expect(page.getByTestId(`settlement-status-${BRANCH_2}`)).toHaveText('정산 없음'); // payments, but nothing to settle
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('모두 확정');
  // Only an earlier-month adjustment waits, for a branch without payments.
  state.branches = base.branches.map((b) => (b.branchId === BRANCH_2 ? { ...b, totals: [] } : b));
  state.pendingAdjustments = [{ month: '2026-11', branchId: BRANCH_2, count: 2 }];
  await page.reload();
  await expect(page.getByTestId(`settlement-status-${BRANCH_2}`)).toHaveText('미확정이전 달 조정 2건');
});

test('확정 of several months: one rate per month, only the months still open, saved together', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockBoard(page, () => ({ json: { data: linkedBoard() } }));
  const base = settlements('ADMIN');
  const state = {
    rows: ['2026-09-02', '2026-10-02', '2026-11-02', '2026-12-02'].map((settlementDate) => ({ ...base.rows[3]!, branchId: BRANCH_1, settlementDate })),
    statements: [statement({ id: 'sep', month: '2026-09' })] as unknown[],
  };
  const posts = await mockStatements(page, 'ADMIN', state, ({ body }) => {
    if (!body.dryRun) state.statements = ['09', '10', '11'].map((m) => statement({ id: m, month: `2026-${m}` }));
    return { json: { data: dryRun(body, ['2026-10', '2026-11']) } };
  });
  await page.goto('/settlements?unit=half&period=2026-H2');
  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  const dialog = page.getByTestId('settlement-confirm-dialog');
  await expect(dialog).toContainText('2026년 10·11월 (2개월)');
  const [oct, nov] = ['2026-10', '2026-11'].map((m) => page.getByTestId(`confirm-month-${m}`));
  await expect(oct!.getByTestId('confirm-rate-date')).toHaveValue('2026-10-30');
  await oct!.getByTestId('confirm-rate-USD').fill('1400');
  await expect(page.getByTestId('confirm-save')).toBeDisabled(); // November has no rate yet
  await nov!.getByTestId('confirm-rate-USD').fill('1450');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩285,000');
  await page.screenshot({ path: test.info().outputPath('confirm-many.png') });
  await page.getByTestId('confirm-save').click();
  await expect(dialog).toHaveCount(0);
  expect(posts.filter((p) => !p.body.dryRun).map((p) => p.body)).toEqual([{
    dryRun: false,
    branchIds: [BRANCH_1],
    months: [{ month: '2026-10', rateDate: '2026-10-30', rates: { USD: 1400 } }, { month: '2026-11', rateDate: '2026-11-30', rates: { USD: 1450 } }],
    expected: [{ month: '2026-10', branchId: BRANCH_1, payToBranchKrw: 140000, dueFromBranchKrw: 0 }, { month: '2026-11', branchId: BRANCH_1, payToBranchKrw: 145000, dueFromBranchKrw: 0 }],
  }]);
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('확정');
  for (const id of ['download', 'pay', 'cancel']) await expect(page.getByTestId(`statement-${id}-${BRANCH_1}`)).toBeAttached();
  await expect(page.getByTestId('settlement-confirm-all')).toHaveCount(0);
});

test('확정 after the amounts changed: message, new preview, and the next save expects the new amounts', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  let changed = false;
  const posts = await mockStatements(page, 'ADMIN', { statements: [] }, ({ body }) => {
    if (body.dryRun) return { json: { data: dryRun(body, ['2026-11'], changed ? { payToBranchKrw: 290000 } : {}) } };
    if (changed) return { json: { data: dryRun(body, ['2026-11']) } };
    changed = true;
    return { status: 409, json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'SETTLEMENT_CHANGED', items: [] } } } };
  });
  await page.goto('/settlements');
  await page.getByTestId(`settlement-confirm-${BRANCH_1}`).click();
  await page.getByTestId('confirm-rate-USD').fill('1450');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩145,000');
  await page.getByTestId('confirm-save').click();
  await expect(page.getByTestId('confirm-error')).toHaveText('정산 금액이 변경되었습니다. 변경된 금액을 확인한 후 다시 확정해 주세요.');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩290,000');
  await page.getByTestId('confirm-save').click();
  await expect(page.getByTestId('settlement-confirm-dialog')).toHaveCount(0);
  expect(posts.filter((p) => !p.body.dryRun).map((p) => p.body.expected[0].payToBranchKrw)).toEqual([145000, 290000]);
});

test('선택한 지점 11월 확정: a branch already confirmed is left out, the other one is confirmed', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const state = { statements: [statement()] as unknown[] };
  const other = { branchId: BRANCH_2, branchNameKo: '왕비집 종로점' };
  const posts = await mockStatements(page, 'ADMIN', state, ({ body }) => {
    if (!body.dryRun) state.statements = [statement(), statement({ id: '55555555-5555-4555-8555-555555555502', ...other })];
    return { json: { data: dryRun(body, ['2026-11'], other) } };
  });
  const branchIds = [BRANCH_1, BRANCH_2];
  await page.goto(`/settlements?branchIds=${branchIds.join(',')}`);
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('확정');
  await expect(page.getByTestId(`settlement-status-${BRANCH_2}`)).toHaveText('미확정');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('선택한 지점 11월 확정');
  await page.getByTestId('settlement-confirm-all').click();
  await page.getByTestId('confirm-rate-USD').fill('1450');
  await expect(page.getByTestId('confirm-krw')).toHaveText('지점이 받을 정산액 ₩145,000');
  await page.getByTestId('confirm-save').click();
  await expect(page.getByTestId(`settlement-status-${BRANCH_2}`)).toHaveText('확정');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveCount(0); // nothing is left
  expect(posts.filter((p) => !p.body.dryRun).map((p) => p.body)).toEqual([
    { dryRun: false, branchIds, months: [{ month: '2026-11', rateDate: '2026-11-30', rates: { USD: 1450 } }], expected: [{ month: '2026-11', branchId: BRANCH_2, payToBranchKrw: 145000, dueFromBranchKrw: 0 }] },
  ]);
});

test('정산 없음 without a button; an earlier-month adjustment brings 확정 back, also without payments that month', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const [b1, b2] = settlements('ADMIN').branches;
  const zero = { ...b1!.totals[1]!, payToBranch: 0, dueFromBranch: 0, fee: 0 };
  const state = { statements: [], rows: [], branches: [{ ...b1!, totals: [zero] }, { ...b2!, totals: [] as unknown[] }], pendingAdjustments: [] as unknown[] };
  await mockStatements(page, 'ADMIN', state, () => ({ json: { data: { months: [], items: [] } } }));
  await page.goto('/settlements');
  const [first, second] = [page.getByTestId(`settlement-status-${BRANCH_1}`), page.getByTestId(`settlement-status-${BRANCH_2}`)];
  await expect(first).toHaveText('정산 없음');
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_1}`)).toHaveCount(0);
  await expect(second).toHaveCount(0);
  await expect(page.getByTestId('settlement-confirm-all')).toHaveCount(0);

  state.pendingAdjustments = [{ month: '2026-11', branchId: BRANCH_1, count: 1 }, { month: '2026-11', branchId: BRANCH_2, count: 2 }];
  await page.reload();
  await expect(first).toHaveText('미확정이전 달 조정 1건');
  await expect(second).toHaveText('미확정이전 달 조정 2건');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('11월 모두 확정');
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_1}`)).toBeAttached();
  await page.getByTestId(`settlement-confirm-${BRANCH_2}`).click();
  await expect(page.getByTestId('settlement-confirm-dialog')).toBeVisible();
});

test('완료 처리, 완료 취소 and 확정 취소', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const state = { statements: [statement()] as unknown[] };
  const posts = await mockStatements(page, 'ADMIN', state, ({ path }) => {
    state.statements = path.endsWith('/pay') ? [statement({ status: 'PAID', paidOn: '2026-12-05' })] : path.endsWith('/unpay') ? [statement()] : [];
    return { json: { data: {} } };
  });
  await page.goto('/settlements');
  const status = page.getByTestId(`settlement-status-${BRANCH_1}`);
  const save = page.getByTestId('statement-save');
  await expect(status).toHaveText('확정');
  await page.getByTestId(`statement-pay-${BRANCH_1}`).click();
  await expect(page.getByTestId('statement-paid-on')).toHaveValue('2026-12-05');
  await doubleClick(save);
  await expect(status).toHaveText('완료2026-12-05');
  await expect(page.getByTestId(`statement-cancel-${BRANCH_1}`)).toHaveCount(0);

  await page.getByTestId(`statement-unpay-${BRANCH_1}`).click();
  await expect(save).toBeDisabled(); // needs a reason
  await page.getByTestId('statement-note').fill('날짜 오류');
  await save.click();
  await expect(status).toHaveText('확정');

  await page.getByTestId(`statement-cancel-${BRANCH_1}`).click();
  await page.getByTestId('statement-note').fill('환율 오류');
  await save.click();
  await expect(status).toHaveText('미확정');
  const ids = [statement().id];
  expect(posts).toEqual([
    { path: '/statements/pay', body: { ids, paidOn: '2026-12-05', note: null } },
    { path: '/statements/unpay', body: { ids, reason: '날짜 오류' } },
    { path: '/statements/cancel', body: { ids, reason: '환율 오류' } },
  ]);
});

test('확정 취소 refused because a reservation in it was deleted: the reason stays in the dialog', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockStatements(page, 'ADMIN', { statements: [statement()] }, () => ({
    status: 409, json: { error: { code: 'CONFLICT', message: 'x', details: { reason: 'SETTLEMENT_PAYMENT_DELETED' } } },
  }));
  await page.goto('/settlements');
  await page.getByTestId(`statement-cancel-${BRANCH_1}`).click();
  await page.getByTestId('statement-note').fill('환율 오류');
  await page.getByTestId('statement-save').click();
  await expect(page.getByTestId('statement-error')).toHaveText('이 정산에 포함된 예약이 삭제되어 확정을 취소할 수 없습니다.');
  await expect(page.getByTestId('statement-action-dialog')).toBeVisible();
});

test('MANAGER: status and the 정산서 download only', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'MANAGER', branchIds: [BRANCH_1] });
  await mockStatements(page, 'MANAGER', { statements: [statement()] }, () => ({ json: {} }));
  const { changedCount: _, ...full } = statement();
  const requested: string[] = [];
  await page.route('**/api/v1/admin/settlements/statements?**', (route) => {
    requested.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { data: [{ ...full, items: [] }] } });
  });
  await page.goto('/settlements');
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('확정');
  for (const id of ['unmapped-total', 'settlement-confirm-all', `statement-pay-${BRANCH_1}`, `statement-cancel-${BRANCH_1}`]) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  const saved = page.waitForEvent('download');
  await page.getByTestId(`statement-download-${BRANCH_1}`).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe('예약금 정산서_왕비집 명동중앙점_2026-11.xlsx');
  expect(readFileSync(await file.path()).subarray(0, 2).toString()).toBe('PK');
  expect(requested).toEqual([`?from=2026-11&to=2026-11&branchIds=${BRANCH_1}`]);
});

test('current month: 진행 중 without actions; year: the current month does not hold back the others', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await mockStatements(page, 'ADMIN', { statements: [] }, () => ({ json: {} }));
  await page.goto('/settlements?unit=month&period=2026-12');
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('진행 중');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveCount(0);
  await expect(page.getByTestId(`settlement-confirm-${BRANCH_1}`)).toHaveCount(0);

  await mockStatements(page, 'ADMIN', { statements: [statement({ status: 'PAID', paidOn: '2026-12-05' }), statement({ month: '2026-10' })] }, () => ({ json: {} }));
  await page.getByTestId('period-unit-year').click();
  await expect(page.getByTestId(`settlement-status-${BRANCH_1}`)).toHaveText('확정2개월 중 1개월 완료'); // 10 and 11; 12 has not ended
  await expect(page.getByTestId(`settlement-krw-pay-${BRANCH_1}`)).toHaveText('553,800');
  await expect(page.getByTestId(`settlement-krw-due-${BRANCH_1}`)).toHaveText('8,994');
  await expect(page.getByTestId(`statement-download-${BRANCH_1}`)).toBeAttached();
});

test('several months: the same buttons as one month, on every month in that state', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const months = (status: string) => ['09', '10', '11'].map((m) => statement({ id: `id-${m}`, month: `2026-${m}`, status: m === '09' ? 'PAID' : status, paidOn: '2026-12-01' }));
  const state = { statements: months('CONFIRMED') as unknown[] };
  const posts = await mockStatements(page, 'ADMIN', state, ({ path }) => {
    state.statements = months(path.endsWith('/pay') ? 'PAID' : 'CONFIRMED');
    return { json: { data: [] } };
  });
  await page.goto('/settlements?unit=range&period=2026-09~2026-11');
  const button = (name: string) => page.getByTestId(`statement-${name}-${BRANCH_1}`);
  await expect(button('cancel')).toBeAttached();
  await expect(button('unpay')).toHaveCount(0);
  await button('pay').click();
  const dialog = page.getByTestId('statement-action-dialog');
  await expect(dialog).toContainText('2026년 10·11월'); // September is paid already
  await expect(dialog).toContainText('₩553,800');
  await page.getByTestId('statement-save').click();
  await expect(button('unpay')).toBeAttached();
  await expect(button('pay')).toHaveCount(0);
  await expect(button('cancel')).toHaveCount(0);
  await button('unpay').click();
  await expect(dialog).toContainText('2026년 9·10·11월');
  await page.getByTestId('statement-note').fill('날짜 오류');
  await page.getByTestId('statement-save').click();
  await button('cancel').click();
  await expect(dialog).toContainText('2026년 10·11월');
  expect(posts).toEqual([
    { path: '/statements/pay', body: { ids: ['id-10', 'id-11'], paidOn: '2026-12-05', note: null } },
    { path: '/statements/unpay', body: { ids: ['id-09', 'id-10', 'id-11'], reason: '날짜 오류' } },
  ]);
});

test('VIEWER is sent to the reservation list', async ({ page }) => {
  await mockConsoleApi(page, { authed: true, role: 'VIEWER' });
  await page.goto('/settlements');
  await expect(page).toHaveURL(/\/reservations/);
});

test('period: 월 / 6개월 / 연, previous and next, picker; other filters survive', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { gets } = await track(page);
  const sent = () => gets.at(-1) && Object.fromEntries(gets.at(-1)!.searchParams);
  // Old day-based params are ignored.
  await page.goto(`/settlements?preset=7d&dateFrom=2026-11-01&dateTo=2026-11-02&branchIds=${BRANCH_2}&listBranchIds=${BRANCH_2}&unmapped=1`);
  const branchIds = BRANCH_2;
  const open = page.getByText('마감 전 기간이므로 금액이 변동될 수 있습니다.');
  await expect.poll(sent).toEqual({ from: '2026-11-01', to: '2026-11-30', branchIds }); // last month
  await expect(page.getByTestId('analytics-preset-7d')).toHaveCount(0);
  await expect(page.getByTestId('analytics-date-from')).toHaveCount(0);
  const picker = page.getByTestId('period-picker');
  await expect(picker).toHaveAttribute('aria-label', '조회 기간 2026년 11월');
  await expect(open).toHaveCount(0);

  await page.getByTestId('period-next').click();
  await expect(page).toHaveURL(/unit=month&period=2026-12/);
  await expect.poll(sent).toEqual({ from: '2026-12-01', to: '2026-12-31', branchIds });
  await expect(open).toBeVisible();
  await expect(page.getByTestId('period-next')).toBeDisabled();
  await page.getByTestId('period-prev').click();
  await expect(page).not.toHaveURL(/[?&](unit|period)=/); // the default stays out of the URL
  await page.getByTestId('period-unit-half').click();
  await expect(picker).toHaveAttribute('aria-label', '조회 기간 2026년 하반기');
  await expect.poll(sent).toEqual({ from: '2026-07-01', to: '2026-12-31', branchIds });
  await expect(open).toBeVisible();
  await expect(page.getByTestId('period-next')).toBeDisabled();
  await page.getByTestId('period-prev').click();
  await expect(open).toHaveCount(0);
  await expect(page).toHaveURL(/unit=half&period=2026-H1/);
  await page.getByTestId('period-unit-year').click();
  await expect.poll(sent).toEqual({ from: '2026-01-01', to: '2026-12-31', branchIds });

  await chooseOption(page.getByTestId('period-select'), '2025');
  await expect(page.getByTestId('period-prev')).toBeDisabled();
  await page.getByTestId('period-unit-month').click(); // down: last month of 2025
  await expect(page).toHaveURL(/unit=month&period=2025-12/);
  await chooseOption(page.getByTestId('period-select'), '2025-02');
  await expect.poll(sent).toEqual({ from: '2025-02-01', to: '2025-02-28', branchIds });

  await expect(page).toHaveURL(new RegExp(`listBranchIds=${BRANCH_2}`));
  await expect(page.getByTestId('settlements-unmapped-only')).toBeChecked();
  await page.reload();
  await expect(picker).toHaveAttribute('aria-label', '조회 기간 2025년 2월');
  await expectNoHorizontalOverflow(page);
});

test('period controls and the branch filter stay in place in every unit and period; only texts and states change', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settlements');
  const controls = ['period-unit-month', 'period-unit-half', 'period-unit-year', 'period-prev', 'period-select', 'period-next', 'branch-multiselect-trigger'];
  const boxes = () => Promise.all(controls.map((id) => page.getByTestId(id).boundingBox()));
  await expect(page.getByTestId('period-select')).toHaveText('2026년 11월');
  const first = await boxes();
  for (const [unit, period, text] of [
    ['month', '2025-01', '2025년 1월'], ['half', '2026-H2', '2026년 하반기'], ['half', '2025-H1', '2025년 상반기'], ['year', '2026', '2026년'], ['year', '2025', '2025년'],
  ] as const) {
    await page.getByTestId(`period-unit-${unit}`).click();
    await chooseOption(page.getByTestId('period-select'), period);
    await expect(page.getByTestId('period-select')).toHaveText(text);
    expect(await boxes(), text).toEqual(first);
  }
  await page.getByTestId('period-select').click();
  await expect(openList(page.getByTestId('period-select')).getByRole('option')).toHaveText(['2026년', '2025년']);
});

test('월 지정: first and last month over a year boundary; the filter after it stays in place', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { gets } = await track(page);
  await page.goto('/settlements');
  await expect(page.getByTestId('period-select')).toHaveText('2026년 11월');
  const place = () => page.getByTestId('branch-multiselect-trigger').boundingBox();
  const first = await place();
  await page.getByTestId('period-unit-range').click();
  await expect(page.getByTestId('period-from')).toHaveText('2026년 11월');
  expect(await place()).toEqual(first);
  await chooseOption(page.getByTestId('period-from'), '2025-11');
  await expect(page.getByTestId('period-picker')).toHaveAttribute('aria-label', '조회 기간 2025년 11월 ~ 2026년 11월');
  await expect.poll(() => gets.some((u) => u.search === '?from=2025-11-01&to=2026-11-30')).toBe(true);
  for (const id of ['period-from', 'period-to']) expect(await page.getByTestId(id).locator('span').first().evaluate((el) => el.scrollWidth <= el.clientWidth), id).toBe(true);
  await page.reload();
  await expect(page.getByTestId('period-to')).toHaveText('2026년 11월');
  await expect(page.getByTestId('settlement-confirm-all')).toHaveText('모두 확정');
  await chooseOption(page.getByTestId('period-to'), '2025-12');
  await chooseOption(page.getByTestId('period-from'), '2026-02'); // past the end: the end follows
  await expect(page.getByTestId('period-to')).toHaveText('2026년 2월');
  expect(await place()).toEqual(first);
});

test('an invalid or future period falls back to last month', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  for (const qs of ['unit=month&period=2026-13', 'unit=year&period=2027', 'unit=week&period=2026-12']) {
    await page.goto(`/settlements?${qs}`);
    await expect(page.getByTestId('period-picker')).toHaveAttribute('aria-label', '조회 기간 2026년 11월');
  }
  await page.clock.setFixedTime(new Date('2025-12-31T15:00:00Z')); // 2026-01-01 in KST
  await page.goto('/settlements');
  await expect(page.getByTestId('period-picker')).toHaveAttribute('aria-label', '조회 기간 2025년 12월');
});

test('예약번호 opens the reservation drawer over the page', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settlements');
  await charges(page).getByRole('link', { name: 'WBJ-8K3P2M' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${RES_1}`));
  await expect(page.getByTestId('settlements-totals')).toBeAttached();
});

test('예약 연결: searches reservations, saves LINKED and refetches', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches, gets } = await track(page);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_UNMAPPED).click();
  const dialog = page.getByTestId('settlement-mapping-dialog');
  await expectInViewport(page, dialog);
  await expect(page.getByTestId('mapping-charge')).toContainText('alex@example.com');

  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('mapping-error')).toHaveText('연결할 예약을 선택해 주세요.');
  expect(patches).toHaveLength(0);

  const searched = page.waitForRequest((r) => r.url().includes('/admin/reservations?') && r.url().includes('search='));
  await page.getByTestId('mapping-search').fill('WBJ-8K');
  await page.getByTestId('mapping-search').press('Enter');
  expect(new URL((await searched).url()).searchParams.get('search')).toBe('WBJ-8K');
  await expect(page.getByTestId('mapping-result-WBJ-8K3P2M')).toContainText('왕비집 명동중앙점 · 2026-12-24 · 4명');
  await page.getByTestId('mapping-result-WBJ-8K3P2M').click();
  await expect(page.getByTestId('mapping-picked')).toContainText('WBJ-8K3P2M');

  // The reservation already has a payment: shown in the result, and asked about before saving.
  await expect(page.getByTestId('mapping-linked-WBJ-8K3P2M')).toContainText('USD 100.00 · 2026-');
  await page.screenshot({ path: test.info().outputPath('mapping-linked.png') });
  await page.getByTestId('mapping-save').click();
  const ask = page.getByTestId('confirm-dialog');
  await expect(ask).toContainText('이미 연결된 정산이 있습니다');
  await expect(ask).toContainText('WBJ-8K3P2M');
  await page.screenshot({ path: test.info().outputPath('mapping-linked-ask.png') });
  await ask.getByRole('button', { name: '취소' }).click();
  await expect(ask).toHaveCount(0);
  await expect(dialog).toBeVisible();
  expect(patches).toHaveLength(0);

  await page.getByTestId('mapping-save').click();
  const before = gets.length;
  await ask.getByRole('button', { name: '추가 연결' }).click();
  await expect(dialog).toHaveCount(0);
  expect(patches).toEqual([{ id: CHARGE_UNMAPPED, body: { mapping: 'LINKED', feeBearer: 'BRANCH', branchPaid: false, refundPending: false, reservationId: RES_1, note: null, manualRefund: null } }]);
  await expect.poll(() => gets.length).toBeGreaterThan(before);
});

test('a reservation with several payments says so in the list and in the dialog of each', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  await page.goto('/settlements');
  await expect(charges(page).locator('tr', { has: linkButton(page, CHARGE_LINKED) })).toContainText('정산 2건');
  await expect(charges(page).locator('tr', { has: linkButton(page, CHARGE_HQ) })).not.toContainText('건');
  await page.screenshot({ path: test.info().outputPath('several-list.png') });
  await linkButton(page, CHARGE_LINKED).click();
  await expect(page.getByTestId('mapping-linked-others')).toContainText('이 예약에 연결된 다른 정산 1건');
  await page.getByTestId('mapping-picked').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('several-dialog.png') });
});

test('직접 입력: branch required, payer name prefilled; HQ fee and separate refund are sent', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches } = await track(page);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_UNMAPPED).click();
  await page.getByTestId('mapping-mode-MANUAL').click();
  await expect(page.getByTestId('mapping-customer')).toHaveValue('Alex Example');
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('mapping-error')).toHaveText('지점을 선택해 주세요.');

  await chooseOption(page.getByTestId('mapping-branch'), BRANCH_2);
  await page.getByTestId('mapping-visit-date').fill('2026-11-24');
  await page.getByTestId('mapping-pax').fill('9');
  await page.getByTestId('mapping-note').fill('DM 문의');
  await expect(page.getByTestId('mapping-fee-bearer')).toHaveText('Y');
  await expect(page.getByTestId('settlement-mapping-dialog')).not.toContainText('본사');
  await chooseOption(page.getByTestId('mapping-fee-bearer'), 'HQ');
  await page.getByTestId('mapping-branch-paid').check();
  await expect(page.getByTestId('mapping-fee')).toHaveCount(0); // PayPal reports its own fee
  await page.getByTestId('mapping-refund-amount').fill('50');
  await page.getByTestId('mapping-refund-date').fill('2026-11-26');
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
  expect(patches[0]!.body).toEqual({
    mapping: 'MANUAL',
    branchId: BRANCH_2,
    customerName: 'Alex Example',
    visitDate: '2026-11-24',
    pax: 9,
    note: 'DM 문의',
    feeBearer: 'HQ',
    branchPaid: true,
    refundPending: false,
    manualRefund: { amount: 50, refundedAt: '2026-11-26' },
  });
});

test('정산 제외 needs a note; 연결 해제 only on a mapped charge, after a confirm', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches } = await track(page);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_UNMAPPED).click();
  await expect(page.getByTestId('mapping-unmap')).toHaveCount(0);
  await page.getByTestId('mapping-mode-EXCLUDED').click();
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('mapping-error')).toContainText('메모');
  await page.getByTestId('mapping-note').fill('테스트 결제');
  await page.getByTestId('mapping-save').click();
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
  expect(patches[0]!.body).toEqual({ mapping: 'EXCLUDED', feeBearer: 'BRANCH', branchPaid: false, refundPending: false, note: '테스트 결제', manualRefund: null });

  await linkButton(page, CHARGE_LINKED).click();
  await page.getByTestId('mapping-unmap').click();
  await answerConfirm(page, true, '미연결');
  await expect(page.getByTestId('settlement-mapping-dialog')).toHaveCount(0);
  expect(patches[1]).toEqual({ id: CHARGE_LINKED, body: { mapping: 'UNMAPPED' } });
});

test('a failed save is sent once and keeps the dialog with an error', async ({ page }) => {
  await mockConsoleApi(page, { authed: true });
  const { patches } = await track(page, 500);
  await page.goto('/settlements');
  await linkButton(page, CHARGE_LINKED).click();
  await expect(page.getByTestId('mapping-note')).toHaveValue('확인함'); // stored values are prefilled
  await doubleClick(page.getByTestId('mapping-save')); // already linked: its reservation is preselected
  await expect(page.getByTestId('mapping-error')).toBeVisible();
  await expect(page.getByTestId('mapping-save')).toBeEnabled();
  expect(patches).toHaveLength(1);
});
