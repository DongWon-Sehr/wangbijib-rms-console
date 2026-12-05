// Real-stack helpers (no response mocking). See tests/e2e-live/README.md for the required local stack.
import { execFileSync } from 'node:child_process';
import {
  test as base,
  expect,
  request as pwRequest,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

export { expect };

export const API = process.env.LIVE_API_URL ?? 'http://localhost:3000/api/v1';
export const CONSOLE = process.env.LIVE_CONSOLE_URL ?? 'http://localhost:5173';
export const BOOKING = process.env.LIVE_BOOKING_URL ?? 'http://localhost:5174';
const API_ORIGIN = new URL(API).origin;
/** Optional: Postgres container for DB assertions / time travel (`docker exec <c> psql`). Tests needing it skip without it. */
export const PG_CONTAINER = process.env.LIVE_PG_CONTAINER ?? '';
const PG_USER = process.env.LIVE_PG_USER ?? 'wangbijib_app';
const PG_DB = process.env.LIVE_PG_DB ?? 'wangbijib_rms';

export const RUN = Date.now().toString(36);
let seq = 0;
export const uniq = () => `${RUN}${process.pid % 1000}x${++seq}`;
/** Guest names must be English letters only (API rule). */
export const guestName = () => `QA Live ${uniq().replace(/\d/g, (d) => 'abcdefghij'[Number(d)]!)}`;
const rnd = (n: number) => Math.floor(Math.random() * n);
/** The API rate-limits public endpoints per client IP (TRUST_PROXY=true locally), so every context gets its own. */
export const fakeIp = () => `10.${1 + rnd(250)}.${rnd(250)}.${1 + rnd(250)}`;
export const testEmail = () => `qa+${uniq()}@example.com`;
export const testPhone = () => `+8210${String(10_000_000 + rnd(89_999_999))}`;

/** Live branches reserved for this suite (the booking live suite uses other branches concurrently). */
export const BR = { euljiro: 'hansik-euljiro', jongno: 'jongno', cityHall: 'city-hall' } as const;
/** Branches whose settings this suite may mutate (always restored). */
export const SETTINGS_BR = { m2: 'myeongdong-2nd', hm: 'hansik-myeongdong' } as const;

export function kstDate(offsetDays = 0): string {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Pass-through route that only adds x-forwarded-for (not a mock: the real API answers). */
export async function withClientIp(context: BrowserContext, ip = fakeIp()) {
  await context.route(`${API_ORIGIN}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }),
  );
}

export type Role = 'ADMIN' | 'MANAGER' | 'VIEWER';
export interface Login {
  email: string;
  role: Role;
  branchIds?: string[];
  name?: string;
}

export async function apiContext(origin: string, ip = fakeIp()): Promise<APIRequestContext> {
  return pwRequest.newContext({
    baseURL: `${API}/`,
    extraHTTPHeaders: { Origin: origin, 'x-forwarded-for': ip },
  });
}

/** Admin API session via POST /admin/auth/dev-login (APP_ENV=local + DEV_LOGIN_ENABLED=true). */
export async function adminApi(login: Login): Promise<APIRequestContext> {
  const req = await apiContext(CONSOLE);
  const res = await req.post('admin/auth/dev-login', { data: login });
  expect(res.status(), await res.text()).toBe(200);
  return req;
}

export async function loginContext(context: BrowserContext, login: Login) {
  const req = await adminApi(login);
  await context.addCookies((await req.storageState()).cookies);
  await req.dispose();
}

export async function json<T = any>(res: { ok(): boolean; status(): number; json(): Promise<any>; text(): Promise<string> }): Promise<T> {
  if (!res.ok()) throw new Error(`HTTP ${res.status()}: ${await res.text()}`);
  return (await res.json()).data as T;
}

export const idem = () => ({ 'Idempotency-Key': crypto.randomUUID() });

// ---- stable QA accounts (dev-login reuses an existing APPROVED account with its stored role) ----
export const ADMIN: Login = { email: 'qa-live-admin@example.com', role: 'ADMIN', name: 'QA Live Admin' };
export const VIEWER_ALL: Login = { email: 'qa-live-viewer@example.com', role: 'VIEWER', name: 'QA Live Viewer' };

let branchCache: Array<{ id: string; slug: string; nameI18n: { ko: string } }> | null = null;
export async function branches() {
  if (!branchCache) {
    const req = await apiContext(BOOKING);
    branchCache = await json(await req.get('public/branches'));
    await req.dispose();
  }
  return branchCache!;
}
export async function branchId(slug: string) {
  const b = (await branches()).find((x) => x.slug === slug);
  if (!b) throw new Error(`branch ${slug} not public`);
  return b.id;
}
export async function branchName(slug: string) {
  return (await branches()).find((x) => x.slug === slug)!.nameI18n.ko;
}
export async function managerOf(slug: string): Promise<Login> {
  return { email: `qa-live-manager-${slug}@example.com`, role: 'MANAGER', name: `QA Manager ${slug}`, branchIds: [await branchId(slug)] };
}

// ---- public booking (real flow through the API) ----
export interface Seeded {
  id: string;
  code: string;
  email: string;
  phone: string;
  date: string;
  slot: string;
  pax: number;
  branch: string;
}

export async function availableSlots(req: APIRequestContext, session: string, branch: string, date: string, pax: number) {
  const data = await json<{ slots: Array<{ slotTime: string; status: string }> }>(
    await req.get(`public/branches/${branch}/availability?date=${date}&pax=${pax}`, {
      headers: { 'X-Booking-Session': session },
    }),
  );
  return data.slots.filter((s) => s.status === 'AVAILABLE').map((s) => s.slotTime);
}

export async function bookingSession(req: APIRequestContext) {
  const s = await json<{ bookingSessionToken: string }>(
    await req.post('public/booking-session', { data: { turnstileToken: `local-turnstile-token-${uniq()}` } }),
  );
  return s.bookingSessionToken;
}

/** Customer booking through the public API; pax >= 9 also authorizes the (fake adapter) PayPal hold. */
export async function seedPublic(opts: { branch: string; daysAhead: number; pax: number; email?: string; guestName?: string; notes?: string }): Promise<Seeded> {
  const req = await apiContext(BOOKING);
  const session = await bookingSession(req);
  const date = kstDate(opts.daysAhead);
  const slots = await availableSlots(req, session, opts.branch, date, opts.pax);
  if (!slots.length) throw new Error(`no AVAILABLE slot at ${opts.branch} ${date}`);
  const slot = slots[rnd(slots.length)]!;
  const email = opts.email ?? testEmail();
  const phone = testPhone();
  const created = await json<{ reservationCode: string; paypal: { orderId: string } | null }>(
    await req.post('public/reservations', {
      headers: { 'X-Booking-Session': session, ...idem() },
      data: {
        branchSlug: opts.branch,
        reservedDate: date,
        slotTime: slot,
        pax: opts.pax,
        guestName: opts.guestName ?? guestName(),
        guestEmail: email,
        guestPhone: phone,
        notes: opts.notes,
        locale: 'en',
        policyAgreed: true,
        policyVersion: '2026-12-v1',
        turnstileToken: `local-turnstile-token-${uniq()}`,
      },
    }),
  );
  if (created.paypal) {
    await json(
      await req.post(`public/reservations/${created.reservationCode}/paypal/authorize`, {
        headers: idem(),
        data: { orderId: created.paypal.orderId },
      }),
    );
  }
  await req.dispose();
  const id = await findId(created.reservationCode);
  return { id, code: created.reservationCode, email, phone, date, slot, pax: opts.pax, branch: opts.branch };
}

let adminReq: APIRequestContext | null = null;
export async function admin(): Promise<APIRequestContext> {
  adminReq ??= await adminApi(ADMIN);
  return adminReq;
}
export async function findId(code: string): Promise<string> {
  const rows = await json<Array<{ id: string; reservationCode: string }>>(
    await (await admin()).get(`admin/reservations?search=${code}`),
  );
  const row = rows.find((r) => r.reservationCode === code);
  if (!row) throw new Error(`${code} not in admin list`);
  return row.id;
}
export async function detail(id: string): Promise<any> {
  return json(await (await admin()).get(`admin/reservations/${id}`));
}
export async function seedAdmin(opts: { branch: string; daysAhead: number; pax?: number; email?: string }): Promise<Seeded> {
  const req = await admin();
  const sessReq = await apiContext(BOOKING);
  const session = await bookingSession(sessReq);
  const date = kstDate(opts.daysAhead);
  const slots = await availableSlots(sessReq, session, opts.branch, date, opts.pax ?? 2);
  await sessReq.dispose();
  const slot = slots[rnd(slots.length)]!;
  const email = opts.email ?? testEmail();
  const phone = testPhone();
  const d = await json<{ id: string; reservationCode: string }>(
    await req.post('admin/reservations', {
      headers: idem(),
      data: {
        branchId: await branchId(opts.branch),
        reservedDate: date,
        slotTime: slot,
        pax: opts.pax ?? 2,
        guestName: guestName(),
        guestEmail: email,
        guestPhone: phone,
        locale: 'en',
      },
    }),
  );
  return { id: d.id, code: d.reservationCode, email, phone, date, slot, pax: opts.pax ?? 2, branch: opts.branch };
}

/** Public manage token via the real lookup endpoint (5 req / 15 min per IP and per code). */
export async function manageToken(code: string, email: string): Promise<string> {
  const req = await apiContext(BOOKING);
  const d = await json<{ manageToken: string }>(
    await req.post('public/manage/lookup', {
      data: { reservationCode: code, guestEmail: email, turnstileToken: `local-turnstile-token-${uniq()}` },
    }),
  );
  await req.dispose();
  return d.manageToken;
}

// ---- optional DB access (assertions / time travel) ----
export function sql(query: string): string {
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', PG_USER, PG_DB, '-tAc', query], {
    encoding: 'utf8',
  }).trim();
}
export const needDb = () => base.skip(!PG_CONTAINER, 'LIVE_PG_CONTAINER not set');

// ---- page helpers ----
export const rowOf = (page: Page, code: string) =>
  page.locator(`[data-testid="res-row-${code}"]:visible, [data-testid="res-card-${code}"]:visible`).first();
export const drawer = (page: Page) => page.getByTestId('reservation-drawer');

export async function openReservation(page: Page, id: string, code: string) {
  await page.goto(`/reservations/${id}`);
  await expect(drawer(page)).toContainText(code);
}

export async function newLoggedInPage(browser: Browser, login: Login, options: Parameters<Browser['newContext']>[0] = {}) {
  const context = await browser.newContext({ baseURL: CONSOLE, ...options });
  await withClientIp(context);
  await loginContext(context, login);
  return { context, page: await context.newPage() };
}

/** Default fixtures: every context gets its own client IP. */
export const test = base.extend({
  context: async ({ context }, use) => {
    await withClientIp(context);
    await use(context);
  },
});
