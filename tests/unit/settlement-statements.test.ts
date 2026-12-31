import { describe, expect, it } from 'vitest';
import writeXlsx from 'write-excel-file/universal-single-thread';
import { branchState, formatKrw, lastWeekday, monthStatus, parseRate, quotedRate, rateUnit, settlementMonths, statementLabel, statementSheet, type SettlementMonth, type FullStatement, type Statement } from '../../src/features/settlements/statements';
import type { SettlementRow } from '../../src/features/settlements/settlements';

const item = (p: Partial<FullStatement['items'][number]>): FullStatement['items'][number] => ({
  kind: 'CHARGE', originMonth: '2026-11', reservationCode: 'WBJ-8K3P2M', visitDate: '2026-11-28', chargedAt: '2026-11-29T16:00:00.000Z', refundedAt: null,
  currency: 'USD', captured: 200, refunded: 0, fee: 9.1, feeBearer: 'BRANCH', branchPaid: false, payToBranch: 190.9, dueFromBranch: 0, rate: 1450.5, payToBranchKrw: 276900, dueFromBranchKrw: 0, ...p,
});
const full: FullStatement = {
  id: 's1', branchId: 'b1', branchNameKo: '왕비집 종로점', month: '2026-11', status: 'PAID', rates: { USD: 1450.5 }, rateDate: '2026-11-30',
  amounts: [{ currency: 'USD', payToBranch: 190.9, dueFromBranch: 4.7 }], payToBranchKrw: 276900, dueFromBranchKrw: 6580,
  confirmedAt: '2026-12-01T16:00:00.000Z', confirmedByName: '왕비집 관리자', paidOn: '2026-12-05', paidNote: null,
  items: [item({}), item({ kind: 'ADJUSTMENT', originMonth: '2026-10', visitDate: null, refundedAt: '2026-11-02T00:00:00.000Z', payToBranch: 0, dueFromBranch: 4.7, rate: 1400, payToBranchKrw: 0, dueFromBranchKrw: 6580 })],
};
const values = (row: readonly unknown[]) => row.map((c) => (c && typeof c === 'object' && 'value' in c ? c.value : c));
const utc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

describe('statements', () => {
  it('KRW, status label, last weekday', () => {
    expect([formatKrw(27268), formatKrw(-500), formatKrw(0)]).toEqual(['₩27,268', '₩-500', '₩0']);
    expect(statementLabel({ status: 'PAID', paidOn: '2026-12-05' } as Statement)).toBe('완료 12/5');
    expect(statementLabel({ status: 'CONFIRMED', paidOn: null } as Statement)).toBe('확정');
    expect(['2026-11', '2026-10', '2026-05', '2028-02'].map(lastWeekday)).toEqual(['2026-11-30', '2026-10-30', '2026-05-29', '2028-02-29']);
  });

  it('rates as the bank quotes them: yen, dong and rupiah per 100; kept per 1', () => {
    expect(['USD', 'CAD', 'JPY', 'VND', 'IDR'].map(rateUnit)).toEqual([1, 1, 100, 100, 100]);
    expect([parseRate('1450.5', 'USD'), parseRate('835.27', 'JPY'), parseRate('5.65', 'VND')]).toEqual([1450.5, 8.3527, 0.0565]);
    expect([quotedRate(1450.5, 'USD'), quotedRate(8.3527, 'JPY'), quotedRate(0.0565, 'VND')]).toEqual([1450.5, 835.27, 5.65]);
    expect([parseRate('', 'USD'), parseRate('0', 'USD'), parseRate('1.23456', 'USD'), parseRate('835.271', 'JPY'), parseRate('-1', 'JPY')]).toEqual([null, null, null, null, null]);
  });

  const row = (branchId: string | null, settlementDate: string, p: Partial<SettlementRow> = {}) =>
    ({ branchId, payToBranch: 10, dueFromBranch: 0, captured: 100, refunded: 0, refundPending: false, mapping: 'LINKED', settlementDate, ...p }) as SettlementRow;
  const paper = (branchId: string, month: string, status = 'CONFIRMED') => ({ branchId, month, status }) as Statement;

  it('a bundle of months has the state of the month furthest behind; the current month does not count', () => {
    const zero = { payToBranch: 0 };
    const state = (rows: SettlementRow[], papers: Statement[]) => branchState('b1', settlementMonths(rows, papers, []), '2026-12');
    const rows = [
      row('b1', '2026-07-01'), row('b1', '2026-07-20'), row('b1', '2026-08-01'), row('b1', '2026-09-01', zero),
      row('b1', '2026-06-01', { ...zero, refundPending: true, feeBearer: 'HQ' }), // nothing owed, but the refund still blocks 확정
      row('b1', '2026-05-01', { ...zero, refundPending: true, mapping: 'EXCLUDED' }),
      row('b1', '2026-11-01', { payToBranch: null, dueFromBranch: null }), row('b2', '2026-10-01'), row('b1', '2026-12-01'),
    ];
    expect(state(rows, [paper('b1', '2026-08', 'PAID')])).toEqual({ status: 'unconfirmed', todo: ['2026-06', '2026-07', '2026-11'], paid: 1, ended: 4, running: true });
    const two = [row('b1', '2026-07-01'), row('b1', '2026-08-01'), row('b1', '2026-12-01')];
    expect(state(two, [paper('b1', '2026-07', 'PAID'), paper('b1', '2026-08')])).toMatchObject({ status: 'confirmed', todo: [], paid: 1, ended: 2 });
    expect(state(two, [paper('b1', '2026-07', 'PAID'), paper('b1', '2026-08', 'PAID')])).toMatchObject({ status: 'paid', paid: 2 });
    expect(state([row('b1', '2026-12-01')], [])).toMatchObject({ status: 'none', running: true });
    expect(state([], [])).toMatchObject({ status: 'none', running: false });
  });

  it('board cell: unlinked payments always with 미확정 or 진행 중, else one state; nothing for a future month', () => {
    const cell = (over: Partial<SettlementMonth>, isAdmin = true, month = '2026-10') =>
      monthStatus({ month, unmapped: 0, unconfirmed: 0, confirmed: 0, paid: 0, ended: true, ...over }, month, '2026-12', isAdmin).flatMap((l) => [l.status, l.text]);
    const all = { unmapped: 2, unconfirmed: 5, confirmed: 1, paid: 3 };
    expect(cell(all)).toEqual(['unmapped', '미연결 2건', 'unconfirmed', '미확정']);
    expect(cell({ unmapped: 1200 })).toEqual(['unmapped', '미연결 1,200건', 'unconfirmed', '미확정']);
    expect(cell({ unmapped: 1, paid: 6 })).toEqual(['unmapped', '미연결 1건', 'unconfirmed', '미확정']);
    expect(cell({ unmapped: 1 }, true, '2026-12')).toEqual(['unmapped', '미연결 1건', 'none', '진행 중']);
    expect(cell({ unmapped: 1 }, true, '2027-01')).toEqual(['unmapped', '미연결 1건']);
    expect(cell(all, false)).toEqual(['unconfirmed', '미확정']);
    expect(cell({ ...all, unmapped: null, unconfirmed: 0 })).toEqual(['confirmed', '확정']);
    expect(cell({ paid: 3 })).toEqual(['paid', '완료']);
    expect(cell({})).toEqual(['none', '없음']);
    expect(cell({ confirmed: 1 }, true, '2026-12')).toEqual(['none', '진행 중']);
    expect(monthStatus(undefined, '2025-01', '2026-12', true)).toEqual([{ status: 'none', text: '없음' }]);
    expect(monthStatus(undefined, '2027-01', '2026-12', true)).toEqual([]);
  });
});

describe('정산서 workbook', () => {
  const { data } = statementSheet([full]);
  const rows = data.map((r) => values(r!));

  it('is the document of one month: what is settled, the rate and the two amounts on top', () => {
    expect(rows[0]).toEqual(['2026년 11월 예약금 정산서']);
    expect(rows.slice(2, 9).map((r) => [r[0], r[2]])).toEqual([
      ['지점', '왕비집 종로점'],
      ['정산 대상', '2026년 11월 방문 예약'],
      ['적용 환율', '1 USD = 1,450.5원 (2026-11-30 기준)'],
      ['정산 확정일', '2026-12-02'],
      ['정산 완료일', '2026-12-05'],
      ['지점이 받을 정산액', '276,900원'],
      ['지점이 낼 수수료액', '6,580원'],
    ]);
    const open = statementSheet([{ ...full, status: 'CONFIRMED', paidOn: null }]).data.map((r) => values(r!)[0]);
    expect(open).not.toContain('정산 완료일');
  });

  it('payments: real numbers and KST dates, an adjustment shows only its difference, then the total', () => {
    expect(rows[11]).toEqual([1, 'WBJ-8K3P2M', utc('2026-11-28'), utc('2026-11-30'), '', 'USD', 200, 0, 9.1, 190.9, 0, 276900, 0, '']);
    expect(rows[12]).toEqual([2, 'WBJ-8K3P2M', '', utc('2026-11-30'), utc('2026-11-02'), 'USD', '', '', '', 0, 4.7, 0, 6580, '2026년 10월 정산 조정 (환율 1 USD = 1,400원)']);
    expect(rows[13]).toEqual(['합계', null, null, null, null, 'USD', 200, 0, 9.1, 190.9, 4.7, 276900, 6580, '']);
    expect(rows).toHaveLength(14);
    expect(rows.slice(11).every((r) => r.length === rows[10]!.length)).toBe(true);
  });

  it('several months: one sheet in month order, each month with its rate and 소계, then 총 합계', () => {
    const january = { ...full, month: '2027-01', status: 'CONFIRMED' as const, paidOn: null, rates: { USD: 1300 }, rateDate: '2027-01-29', items: [item({ payToBranchKrw: 100 })], amounts: [{ currency: 'USD', payToBranch: 190.9, dueFromBranch: 0 }], payToBranchKrw: 100, dueFromBranchKrw: 0 };
    const all = statementSheet([january, full]).data.map((r) => values(r!));
    expect(all[0]).toEqual(['2026년 11월 ~ 2027년 1월 예약금 정산서']);
    expect(all.slice(2, 6).map((r) => [r[0], r[2]])).toEqual([
      ['지점', '왕비집 종로점'],
      ['정산 대상', '2026년 11월, 2027년 1월 방문 예약'], // December is not in the file
      ['지점이 받을 정산액', '277,000원'],
      ['지점이 낼 수수료액', '6,580원'],
    ]);
    expect(all.slice(8).map((r) => r[0])).toEqual([
      '2026년 11월   |   적용 환율 1 USD = 1,450.5원 (2026-11-30 기준)   |   확정일 2026-12-02   |   완료일 2026-12-05', 1, 2, '2026년 11월 소계', undefined, // a blank line after each month
      '2027년 1월   |   적용 환율 1 USD = 1,300원 (2027-01-29 기준)   |   확정일 2026-12-02', 3, '2027년 1월 소계', undefined,
      '총 합계',
    ]);
    expect(all.at(-1)!.slice(5, 13)).toEqual(['USD', 400, 0, 18.2, 381.8, 4.7, 277000, 6580]);
    expect(all.slice(8).every((r) => r.length === 14 || r.length === 0)).toBe(true);
  });

  it('several currencies: one table, a total per currency, and only won added together', () => {
    const yen = item({ currency: 'JPY', captured: 30000, fee: 1000, payToBranch: 29000, rate: 9.5, payToBranchKrw: 275500 });
    const both = statementSheet([{ ...full, rates: { USD: 1450.5, JPY: 8.3527 }, amounts: [...full.amounts, { currency: 'JPY', payToBranch: 29000, dueFromBranch: 0 }], items: [...full.items, yen] }]).data.map((r) => values(r!));
    expect(both[4]![2]).toBe('1 USD = 1,450.5원, 100 JPY = 835.27원 (2026-11-30 기준)');
    expect(both.slice(11).map((r) => [r[0], r[5], r[6], r[11], r[12]])).toEqual([
      [1, 'USD', 200, 276900, 0], [2, 'USD', '', 0, 6580], [3, 'JPY', 30000, 275500, 0],
      ['통화별 합계', 'USD', 200, 276900, 6580], ['통화별 합계', 'JPY', 30000, 275500, 0], ['합계', '', '', 552400, 6580],
    ]);
  });

  it('remarks; never guest data or 본사 (owner decision)', () => {
    const hq = statementSheet([{ ...full, items: [item({ feeBearer: 'HQ', branchPaid: true })] }]).data;
    expect(values(hq[11]!).at(-1)).toBe('수수료 지점 부담 없음 / 예약금 지급 완료');
    expect(JSON.stringify([data, hq])).not.toMatch(/본사|고객|이메일|결제사/);
  });

  it('the writer accepts it', async () => {
    const more = [['WBJ-4T7Q9A', '2026-11-05', 100, 0, 4.7], ['WBJ-2H6M8C', '2026-11-14', 300, 0, 13.5], ['WBJ-9R3V5E', '2026-11-21', 100, 100, 4.7]] as const;
    const items = [...more.map(([reservationCode, visitDate, captured, refunded, fee]) => {
      const left = Math.round((captured - refunded - fee) * 100) / 100;
      return item({ reservationCode, visitDate, captured, refunded, fee, refundedAt: refunded ? '2026-11-20T03:00:00.000Z' : null, payToBranch: Math.max(left, 0), dueFromBranch: Math.max(-left, 0), payToBranchKrw: Math.round(Math.max(left, 0) * 1450.5), dueFromBranchKrw: Math.round(Math.max(-left, 0) * 1450.5) });
    }), ...full.items];
    const sum = (k: 'payToBranch' | 'dueFromBranch' | 'payToBranchKrw' | 'dueFromBranchKrw') => Math.round(items.reduce((n, i) => n + (i[k] ?? 0), 0) * 100) / 100;
    const sample = { ...full, items, amounts: [{ currency: 'USD', payToBranch: sum('payToBranch'), dueFromBranch: sum('dueFromBranch') }], payToBranchKrw: sum('payToBranchKrw'), dueFromBranchKrw: sum('dueFromBranchKrw') };
    const october = { ...full, month: '2026-10', status: 'CONFIRMED' as const, paidOn: null, rates: { USD: 1400 }, rateDate: '2026-10-30', items: [full.items[0]!], amounts: [{ currency: 'USD', payToBranch: 190.9, dueFromBranch: 0 }], payToBranchKrw: 267260, dueFromBranchKrw: 0 };
    october.items = [{ ...full.items[0]!, reservationCode: 'WBJ-7D2K4M', visitDate: '2026-10-17', chargedAt: '2026-10-03T03:00:00.000Z', rate: 1400, payToBranchKrw: 267260 }];
    const file = await writeXlsx([statementSheet([sample, october])]).toArrayBuffer();
    if (process.env.XLSX_OUT) (await import('node:fs')).writeFileSync(process.env.XLSX_OUT, new Uint8Array(file));
    expect(new TextDecoder().decode(new Uint8Array(file).slice(0, 2))).toBe('PK');
  });
});
