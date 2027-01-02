import { describe, expect, it } from 'vitest';
import { awaitsRefund, canAwaitRefund, feeBearerText, finalFee, formatAmount, formatMoney, formatOwed, mappingBody, mappingForm, reasonText, shownFee, totalCells, type MappingForm, type SettlementRow, type SettlementTotal } from '../../src/features/settlements/settlements';

const row = (p: Partial<SettlementRow>): SettlementRow => ({
  kind: 'LEGACY',
  source: null,
  branchId: 'b1',
  reservationId: null,
  reservationCode: null,
  reservedDate: null,
  settlementDate: '2026-12-01',
  chargedAt: '2026-12-01T00:00:00.000Z',
  refundedAt: null,
  captureReason: null,
  currency: 'USD',
  captured: 100,
  refunded: 100,
  fee: 4.7,
  feeReturned: 0, finalFee: 4.7,
  feeBearer: 'BRANCH',
  payToBranch: 0,
  dueFromBranch: 4.7,
  branchPaid: false,
  refundPending: false,
  chargeId: 'c1',
  mapping: 'LINKED',
  customerName: null,
  customerEmail: null,
  pax: null,
  note: null,
  manualRefund: null,
  ...p,
});
const total = (p: Partial<SettlementTotal>): SettlementTotal => ({
  currency: 'USD',
  count: 1,
  captured: 100,
  refunded: 100,
  fee: 0,
  hqFee: 0,
  payToBranch: 0,
  dueFromBranch: 0,
  feeUnknownCount: 0,
  ...p,
});

describe('settlement amounts', () => {
  it('reason: paid up front before this system, else why the hold was charged', () => {
    const of = (captureReason: string | null, kind = 'NEW') => reasonText({ kind, captureReason } as SettlementRow);
    expect([of(null, 'LEGACY'), of('NO_SHOW'), of('LATE_CANCEL_50'), of('LATE_CANCEL_100'), of('ADMIN_MANUAL'), of(null)]).toEqual(['선결제', '노쇼', '취소(50%)', '취소(100%)', '취소\n(관리자 지정)', '—']);
  });

  it('formats by currency; an unknown fee is 미확인, a real zero is $0.00', () => {
    expect(formatMoney(1234.5, 'USD')).toBe('USD 1,234.50');
    expect(formatMoney(-4.7, 'USD')).toBe('USD -4.70');
    expect(formatMoney(140000, 'KRW')).toBe('₩140,000');
    expect(formatMoney(0, 'USD')).toBe('USD 0.00');
    expect(formatMoney(null, 'USD')).toBe('미확인');
    expect([formatAmount(100, 'CAD'), formatAmount(10000, 'JPY'), formatAmount(140000, 'KRW'), formatAmount(null, 'USD')]).toEqual(['100.00', '10,000', '140,000', '미확인']);
  });

  it('final fee is what remains after the returned part; owed zero is —', () => {
    expect(finalFee({ fee: 4.7, feeReturned: 1.6 })).toBe(3.1);
    expect(finalFee({ fee: null, feeReturned: 0 })).toBeNull();
    expect([formatOwed(0, 'USD'), formatOwed(3.1, 'USD'), formatOwed(null, 'USD')]).toEqual(['—', '3.10', '미확인']);
  });

  it('names who bears the fee; — for a zero fee or an excluded charge', () => {
    expect(feeBearerText(row({}))).toBe('Y');
    expect(feeBearerText(row({ feeBearer: 'HQ', dueFromBranch: 0 }))).toBe('N');
    expect(feeBearerText(row({ fee: null, finalFee: null, dueFromBranch: null }))).toBe('Y');
    expect(feeBearerText(row({ feeBearer: 'HQ', feeReturned: 4.7, finalFee: 0, dueFromBranch: 0 }))).toBe('N');
    expect(feeBearerText(row({ mapping: 'EXCLUDED' }))).toBe('—');
  });

  it('환불 예정 with money left shows the expected fee, otherwise the final fee', () => {
    const pending = row({ refundPending: true, refunded: 0, fee: 7.7, finalFee: 4.7, dueFromBranch: 4.7 });
    expect([awaitsRefund(pending), shownFee(pending)]).toEqual([true, 4.7]);
    expect(awaitsRefund({ ...pending, refunded: 100 })).toBe(false);
    expect(shownFee({ ...pending, feeBearer: 'HQ', dueFromBranch: 0 })).toBe(4.7);
    expect(shownFee({ ...pending, mapping: 'EXCLUDED', finalFee: 0, dueFromBranch: 0 })).toBe(7.7);
  });

  it('totals: all fees unknown → 미확인, some unknown → known sum with the excluded count, zero owed → —', () => {
    const all = totalCells(total({ feeUnknownCount: 1 }));
    expect([all.fee.text, all.payToBranch.text, all.dueFromBranch.text]).toEqual(['미확인', '미확인', '미확인']);
    const some = totalCells(total({ count: 2, fee: 4.7, dueFromBranch: 4.7, feeUnknownCount: 1 }));
    expect(some.fee).toEqual({ text: '4.70', excluded: 1 });
    expect(some.payToBranch).toEqual({ text: '—', excluded: 1 });
    expect(some.dueFromBranch).toEqual({ text: '4.70', excluded: 1 });
    expect(totalCells(total({})).fee).toEqual({ text: '0.00', excluded: 0 }); // known and really zero
    // The fee is the whole one, whoever bears it; what the branch owes stays its own part.
    const hq = totalCells(total({ hqFee: 4.7 }));
    expect([hq.fee.text, hq.dueFromBranch.text]).toEqual(['4.70', '—']);
    const mixed = totalCells(total({ count: 2, fee: 8.6, hqFee: 4, dueFromBranch: 8.6 }));
    expect([mixed.fee.text, mixed.dueFromBranch.text]).toEqual(['12.60', '8.60']);
  });
});

describe('mappingBody', () => {
  const form: MappingForm = {
    mode: 'MANUAL',
    reservationId: '',
    branchId: 'b1',
    customerName: ' Alex Example ',
    visitDate: '',
    pax: '',
    note: '',
    feeBearer: 'BRANCH',
    branchPaid: false,
    refundPending: false,
    fee: '',
    refundAmount: '',
    refundedAt: '',
  };

  const charge = row({ refunded: 0 });

  it('sends the typed fields; empty ones are cleared with null', () => {
    expect(mappingBody(form, charge)).toEqual({
      body: { mapping: 'MANUAL', feeBearer: 'BRANCH', branchPaid: false, refundPending: false, branchId: 'b1', customerName: 'Alex Example', visitDate: null, pax: null, note: null, manualRefund: null },
    });
  });

  it('an unchanged form sends the stored values back', () => {
    const stored = row({ mapping: 'MANUAL', reservedDate: '2026-11-30', pax: 9, note: 'memo', customerName: 'Alex Example', feeBearer: 'HQ', branchPaid: true, refunded: 100, manualRefund: { amount: 100, refundedAt: '2026-12-02' } });
    expect(mappingBody(mappingForm(stored), stored)).toEqual({
      body: { mapping: 'MANUAL', feeBearer: 'HQ', branchPaid: true, refundPending: false, branchId: 'b1', customerName: 'Alex Example', visitDate: '2026-11-30', pax: 9, note: 'memo', manualRefund: { amount: 100, refundedAt: '2026-12-02' } },
    });
    // A linked charge's reservedDate is the reservation's own date, not a typed visit date.
    // The start value is the refund day, else the payment day (KST).
    const paid = { reservedDate: '2026-11-30', chargedAt: '2026-10-01T16:00:00.000Z' };
    expect(mappingForm(row({ ...paid, refundedAt: null })).visitDate).toBe('2026-10-02');
    expect(mappingForm(row({ ...paid, refundedAt: '2026-10-20T03:00:00.000Z' })).visitDate).toBe('2026-10-20');
    expect(mappingForm(row({ ...paid, mapping: 'MANUAL', reservedDate: null })).visitDate).toBe(''); // left empty on purpose
  });

  it('requires a reservation, a branch or a note depending on the mode', () => {
    expect(mappingBody({ ...form, mode: 'LINKED' }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, branchId: '' }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, mode: 'EXCLUDED', note: '  ' }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, pax: '1.5' }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, pax: '101' }, charge)).toHaveProperty('error');
  });

  it('sends a fee for EXIMBAY only: a number up to the charge, or null when emptied', () => {
    const eximbay = row({ source: 'eximbay', refunded: 0 });
    expect(mappingBody({ ...form, fee: '3.5' }, eximbay)).toMatchObject({ body: { fee: 3.5 } });
    expect(mappingBody({ ...form, fee: '0' }, eximbay)).toMatchObject({ body: { fee: 0 } });
    expect(mappingBody({ ...form, fee: '' }, eximbay)).toMatchObject({ body: { fee: null } });
    expect(mappingBody({ ...form, fee: '-1' }, eximbay)).toHaveProperty('error');
    expect(mappingBody({ ...form, fee: '100.01' }, eximbay)).toHaveProperty('error');
    expect(mappingBody({ ...form, fee: '3.5' }, row({ source: 'paypal', refunded: 0 }))).not.toHaveProperty('body.fee');
  });

  it('환불 예정 is sent only while money is left to refund', () => {
    const pending = { ...form, refundPending: true };
    expect(mappingBody(pending, charge)).toMatchObject({ body: { refundPending: true } });
    expect(mappingBody(pending, row({}))).toMatchObject({ body: { refundPending: false } });
    const all = { ...pending, refundAmount: '100', refundedAt: '2026-12-01' };
    expect(canAwaitRefund(all, charge)).toBe(false);
    expect(mappingBody(all, charge)).toMatchObject({ body: { refundPending: false } });
  });

  it('separate refund needs amount and date; with the provider refund at most the charge', () => {
    const at = '2026-12-01';
    expect(mappingBody({ ...form, refundAmount: '50' }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, refundedAt: at }, charge)).toHaveProperty('error');
    expect(mappingBody({ ...form, refundAmount: '100', refundedAt: at }, charge)).toMatchObject({ body: { manualRefund: { amount: 100, refundedAt: at } } });
    const partly = row({ refunded: 49.9 });
    expect(mappingBody({ ...form, refundAmount: '50.1', refundedAt: at }, partly)).toHaveProperty('body');
    expect(mappingBody({ ...form, refundAmount: '50.11', refundedAt: at }, partly)).toHaveProperty('error');
  });
});
