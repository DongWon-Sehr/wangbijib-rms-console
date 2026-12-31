import type { paths } from '../../api/schema';
import type { Cell, Row } from 'write-excel-file/universal-single-thread';
import { toKstDateTime } from '../../utils/kst';
import { apiJson } from '../settings/api';
import { periodRange, type Period } from './settlementPeriod';
import { awaitsRefund, type SettlementRow, type Settlements } from './settlements';

// reservation-api.md 8.5.2
/** Confirmed settlement in GET /admin/settlements. `changedCount`: charges that changed since and go to the next settlement as adjustments. */
export type Statement = Settlements['statements'][number];
/** What a 정산서 is made from, with its frozen charges. */
export type FullStatement =
  paths['/api/v1/admin/settlements/statements']['get']['responses'][200]['content']['application/json']['data'][number];
type Confirm = paths['/api/v1/admin/settlements/confirm']['post'];
export type ConfirmBody = NonNullable<Confirm['requestBody']>['content']['application/json'];
export type ConfirmMonth = NonNullable<ConfirmBody['months']>[number];
export type ConfirmResult = Confirm['responses'][200]['content']['application/json']['data'];
export type ConfirmItem = ConfirmResult['items'][number];

export const BLOCKER_LABELS: Record<ConfirmItem['blockers'][number]['reason'], string> = { FEE_UNKNOWN: '수수료 미확인', REFUND_PENDING: '환불 예정' };

export const formatKrw = (v: number): string => `₩${v.toLocaleString('en-US')}`;

/** Korean banks quote these per 100, every other currency per 1. The API always keeps won per 1. */
const PER_100 = ['JPY', 'VND', 'IDR'];
export const rateUnit = (currency: string): number => (PER_100.includes(currency) ? 100 : 1);
/** Won per 1 → as the bank quotes it, without floating point noise. */
export const quotedRate = (rate: number, currency: string): number => Number((rate * rateUnit(currency)).toFixed(4));
/** Typed as the bank quotes it → won per 1, or null while it is no rate. The API takes 4 decimals, so a rate per 100 has 2. */
export function parseRate(typed: string, currency: string): number | null {
  const unit = rateUnit(currency);
  if (!(unit === 100 ? /^\d{1,6}(\.\d{1,2})?$/ : /^\d{1,6}(\.\d{1,4})?$/).test(typed)) return null;
  return Number((Number(typed) / unit).toFixed(4)) || null;
}

/** `2026-11` → `2026년 11월`. */
export const monthLabel = (month: string): string => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;

/** Last Monday–Friday of the month, the default date of its exchange rate (public holidays are not looked at). */
export function lastWeekday(month: string): string {
  const d = new Date(`${periodRange({ unit: 'month', value: month }).to}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** `완료 12/5`, `확정`. */
export const statementLabel = (s: Statement): string =>
  s.status === 'PAID' ? `완료${s.paidOn ? ` ${Number(s.paidOn.slice(5, 7))}/${Number(s.paidOn.slice(8))}` : ''}` : '확정';

/** A charge a confirmation has to deal with: an amount owed, a fee nobody knows yet, or a refund still to be made. */
const toSettle = (r: SettlementRow) => r.mapping !== 'EXCLUDED' && (r.payToBranch !== 0 || r.dueFromBranch !== 0 || awaitsRefund(r));

/** month → branch → its statement, null while 미확정 (also when only an earlier-month adjustment waits). Branch-months with nothing to settle are absent (정산 없음).
 *  The one source of the 상태 column and the buttons. */
export function settlementMonths(rows: SettlementRow[], statements: Statement[], pending: Settlements['pendingAdjustments']) {
  const months = new Map<string, Map<string, Statement | null>>();
  const put = (month: string, branchId: string, s: Statement | null) => months.set(month, (months.get(month) ?? new Map()).set(branchId, s));
  for (const r of rows) if (r.branchId && toSettle(r)) put(r.settlementDate.slice(0, 7), r.branchId, null);
  for (const p of pending) put(p.month, p.branchId, null);
  for (const s of statements) put(s.month, s.branchId, s);
  return months;
}
type BranchMonths = ReturnType<typeof settlementMonths>;

/** One branch over the loaded period, one month or many, as one bundle: its state is that of the month that is furthest behind.
 *  A month that has not ended cannot be confirmed yet and does not count. `todo`: months still 미확정, oldest first. */
export function branchState(branchId: string, months: BranchMonths, currentMonth: string) {
  const own = [...months].filter(([, m]) => m.has(branchId)).sort(([a], [b]) => a.localeCompare(b));
  const ended = own.filter(([month]) => month < currentMonth);
  const todo = ended.filter(([, m]) => !m.get(branchId)).map(([month]) => month);
  const paid = ended.filter(([, m]) => m.get(branchId)?.status === 'PAID').length;
  const status: keyof typeof STATUS_STYLE = todo.length ? 'unconfirmed' : ended.length === 0 ? 'none' : paid === ended.length ? 'paid' : 'confirmed';
  return { status, todo, paid, ended: ended.length, running: own.length > ended.length };
}

/** GET /admin/settlements/months: every month over all branches. */
export type SettlementMonths = paths['/api/v1/admin/settlements/months']['get']['responses'][200]['content']['application/json']['data'];
export type SettlementMonth = SettlementMonths['months'][number];

/** One look per state, the same on the month board and in the 상태 column. Every text colour also has to be readable (4.5:1) on the red of `unmapped`. */
export const STATUS_STYLE = {
  unmapped: { bg: 'bg-rose-100', text: 'text-rose-800' },
  unconfirmed: { bg: 'bg-amber-100', text: 'text-amber-800' },
  confirmed: { bg: 'bg-blue-100', text: 'text-blue-800' },
  paid: { bg: 'bg-emerald-100', text: 'text-emerald-800' },
  none: { bg: 'bg-stone-50', text: 'text-stone-600' },
};
type StatusLine = { status: keyof typeof STATUS_STYLE; text: string };

/** Lines of a board cell, the first one colours it; `m` is absent for months the API does not list. A month with unlinked
 *  payments cannot count as confirmed, so it also says 미확정 whatever its branches are. */
export function monthStatus(m: SettlementMonth | undefined, month: string, current: string, isAdmin: boolean): StatusLine[] {
  const running: StatusLine = { status: 'none', text: '진행 중' };
  const waiting: StatusLine = { status: 'unconfirmed', text: '미확정' };
  if (isAdmin && m?.unmapped) {
    const unmapped: StatusLine = { status: 'unmapped', text: `미연결 ${m.unmapped.toLocaleString('en-US')}건` };
    return month > current ? [unmapped] : [unmapped, month === current ? running : waiting];
  }
  if (month === current) return [running];
  if (m?.unconfirmed) return [waiting];
  if (m?.confirmed) return [{ status: 'confirmed', text: '확정' }];
  if (m?.paid) return [{ status: 'paid', text: '완료' }];
  return month > current ? [] : [{ status: 'none', text: '없음' }];
}

const LINE = { borderStyle: 'thin', borderColor: '#D6D3D1' } as const;
const HEAD = { fontWeight: 'bold', backgroundColor: '#ECDFCC', align: 'center', alignVertical: 'center', wrap: true, ...LINE } as const;
const TOTAL = { fontWeight: 'bold', backgroundColor: '#F5F5F4', ...LINE } as const;
/** What the reader looks for first: the total row, and the two amounts on top. */
const GRAND = { fontWeight: 'bold', fontSize: 12, height: 30, alignVertical: 'center', backgroundColor: '#ECDFCC', ...LINE } as const;
const AMOUNT = { fontWeight: 'bold', fontSize: 16, height: 32, alignVertical: 'center', backgroundColor: '#FAF6EF' } as const;
type Style = Partial<typeof TOTAL> | typeof LINE | typeof GRAND;
const WON = '#,##0"원"';
const money = (value: number, currency: string, style: Style = LINE): Cell => ({ value, format: currency === 'KRW' || currency === 'JPY' ? '#,##0' : '#,##0.00', ...style });
const won = (value: number, style: Style = LINE): Cell => ({ value, format: WON, ...style });
/** A calendar day as a real date cell (Excel dates have no time zone; the writer reads UTC). */
const day = (ymd: string | null): Cell => (ymd ? { value: new Date(`${ymd}T00:00:00Z`), format: 'yyyy-mm-dd', align: 'center', ...LINE } : text(null));
const kstDay = (iso: string | null): Cell => day(iso && toKstDateTime(iso).slice(0, 10));
const text = (value: string | null, style: Style = LINE): Cell => ({ value: value ?? '', type: String, ...style });
const rateText = (rate: number, currency: string) => `${rateUnit(currency)} ${currency} = ${quotedRate(rate, currency).toLocaleString('en-US', { maximumFractionDigits: 4 })}원`;

/** What a branch cannot read from the amounts of a line. */
function remark(i: FullStatement['items'][number]): string | null {
  const notes = [
    i.kind === 'ADJUSTMENT' && `${monthLabel(i.originMonth)} 정산 조정 (환율 ${rateText(i.rate, i.currency)})`,
    i.feeBearer === 'HQ' && '수수료 지점 부담 없음',
    i.branchPaid && '예약금 지급 완료',
  ].filter(Boolean);
  return notes.join(' / ') || null;
}

/** `2025년 11·12월, 2026년 3월`: exactly these months; a period may have others between them. `months` oldest first. */
export function monthList(months: string[]): string {
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  return years.map((y) => `${y}년 ${months.filter((m) => m.startsWith(y)).map((m) => Number(m.slice(5))).join('·')}월`).join(', ');
}

/** One branch's 정산서 on one sheet (payment-and-deposit-policy.md 7.2): what is settled and the amounts on top, the payments
 *  below in one table with a 통화 column. Several months are listed one after another, each with its rate and 소계, then 총 합계.
 *  No guest names, emails or providers. */
export function statementSheet(statements: FullStatement[]) {
  const sorted = [...statements].sort((a, b) => a.month.localeCompare(b.month));
  const [first, last] = [sorted[0]!, sorted.at(-1)!];
  const many = sorted.length > 1;
  const columns = [6, 14, 12, 12, 12, 8, 14, 14, 12, 15, 15, 20, 20, 36];
  const span = (value: string, from: number, style: object): Row => [{ value, type: String, columnSpan: columns.length - from, ...LINE, ...style }, ...Array<null>(columns.length - from - 1).fill(null)];
  const info = (label: string, value: string, style = {}): Row => [{ value: label, columnSpan: 2, ...HEAD, align: 'left' }, null, ...span(value, 2, style)];
  const rates = (s: FullStatement) => {
    const list = Object.entries(s.rates).map(([c, r]) => rateText(r, c));
    return list.length ? `${list.join(', ')}${s.rateDate ? ` (${s.rateDate} 기준)` : ''}` : null;
  };
  const confirmedOn = (s: FullStatement) => toKstDateTime(s.confirmedAt).slice(0, 10);
  // An adjustment is about a payment listed in its own month: only the difference belongs here.
  const own = (i: FullStatement['items'][number], v: number | null) => (i.kind === 'CHARGE' ? v : null);
  // In cents, so that 0.1 + 0.2 does not show up in the file.
  const sum = (values: Array<number | null>) => values.reduce<number>((n, v) => n + Math.round((v ?? 0) * 100), 0) / 100;
  /** One row per currency; with several of them only won can be added up, in a row of its own below. */
  const totalRows = (label: string, list: FullStatement[], style: typeof TOTAL | typeof GRAND): Row[] => {
    const currencies = [...new Set(list.flatMap((s) => s.amounts.map((a) => a.currency)))];
    const row = (name: string, c: string | null, look: typeof TOTAL | typeof GRAND): Row => {
      const items = list.flatMap((s) => s.items.filter((i) => c === null || i.currency === c));
      const amounts = list.flatMap((s) => s.amounts.filter((a) => a.currency === c));
      const foreign = [
        sum(items.map((i) => own(i, i.captured))),
        sum(items.map((i) => own(i, i.refunded))),
        sum(items.map((i) => own(i, i.fee))),
        sum(amounts.map((a) => a.payToBranch)),
        sum(amounts.map((a) => a.dueFromBranch)),
      ];
      return [
        { value: name, columnSpan: 5, ...look, align: 'center' },
        ...Array<null>(4).fill(null),
        { value: c ?? '', type: String, ...look, align: 'center' },
        ...foreign.map((v) => (c === null ? text(null, look) : money(v, c, look))),
        won(sum(items.map((i) => i.payToBranchKrw)), look),
        won(sum(items.map((i) => i.dueFromBranchKrw)), look),
        text(null, look),
      ];
    };
    if (currencies.length < 2) return [row(label, currencies[0] ?? null, style)];
    return [...currencies.map((c) => row(label.endsWith('소계') ? '통화별 소계' : '통화별 합계', c, TOTAL)), row(label, null, style)];
  };
  let n = 0;
  const table: Row[] = [
    [],
    ['번호', '예약번호', '방문일', '매입일', '환불일', '통화', '결제금액', '환불금액', '수수료', '지점이 받을\n정산액', '지점이 낼\n수수료액', '지점이 받을\n정산액 (원)', '지점이 낼\n수수료액 (원)', '비고'].map((value) => ({ value, height: 32, ...HEAD })),
    ...sorted.flatMap((s): Row[] => [
      ...(many ? [span([monthLabel(s.month), rates(s) && `적용 환율 ${rates(s)}`, `확정일 ${confirmedOn(s)}`, s.paidOn && `완료일 ${s.paidOn}`].filter(Boolean).join('   |   '), 0, { fontWeight: 'bold' })] : []),
      ...s.items.map((i): Row => [
        { value: ++n, align: 'center', ...LINE },
        text(i.reservationCode),
        day(i.visitDate),
        kstDay(i.chargedAt),
        kstDay(i.refundedAt),
        { value: i.currency, align: 'center', ...LINE },
        ...[i.captured, i.refunded, i.fee].map((v) => (own(i, v) === null ? text(null) : money(v!, i.currency))),
        money(i.payToBranch, i.currency),
        money(i.dueFromBranch, i.currency),
        won(i.payToBranchKrw),
        won(i.dueFromBranchKrw),
        text(remark(i)),
      ]),
      ...(many ? [...totalRows(`${monthLabel(s.month)} 소계`, [s], TOTAL), []] : []),
    ]),
    ...totalRows(many ? '총 합계' : '합계', sorted, GRAND),
  ];
  const total = (pick: (s: FullStatement) => number) => `${sorted.reduce((n, s) => n + pick(s), 0).toLocaleString('en-US')}원`;
  const rate = rates(first);
  return {
    sheet: '예약금 정산서',
    orientation: 'landscape' as const,
    columns: columns.map((width) => ({ width })),
    data: [
      [{ value: `${monthLabel(first.month)}${many ? ` ~ ${monthLabel(last.month)}` : ''} 예약금 정산서`, fontWeight: 'bold', fontSize: 16 }],
      [],
      info('지점', first.branchNameKo),
      info('정산 대상', `${monthList(sorted.map((s) => s.month))} 방문 예약`),
      ...(many
        ? []
        : [...(rate ? [info('적용 환율', rate)] : []), info('정산 확정일', confirmedOn(first)), ...(first.paidOn ? [info('정산 완료일', first.paidOn)] : [])]),
      info('지점이 받을 정산액', total((s) => s.payToBranchKrw), AMOUNT),
      info('지점이 낼 수수료액', total((s) => s.dueFromBranchKrw), AMOUNT),
      ...table,
    ] as Row[],
  };
}

/** `예약금 정산서_왕비집 종로점_2026-11.xlsx`, `…_2026-07~2026-12.xlsx`. */
export async function downloadStatement(branch: { id: string; name: string }, period: Period): Promise<void> {
  const range = periodRange(period);
  const from = range.from.slice(0, 7);
  const to = range.to.slice(0, 7);
  const [statements, { default: writeXlsx }] = await Promise.all([
    apiJson<FullStatement[]>(`/admin/settlements/statements?${new URLSearchParams({ from, to, branchIds: branch.id })}`),
    // Single-thread build: the default browser build zips in blob workers, which our CSP (`script-src 'self'`) blocks.
    import('write-excel-file/universal-single-thread'),
  ]);
  if (statements.length === 0) throw new Error('확정된 정산이 없습니다. 새로고침 후 다시 확인해 주세요.');
  const url = URL.createObjectURL(await writeXlsx([statementSheet(statements)]).toBlob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `예약금 정산서_${branch.name}_${from === to ? from : `${from}~${to}`}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
