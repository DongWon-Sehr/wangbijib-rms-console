import type { paths } from '../../api/schema';
import { toKstDateTime } from '../../utils/kst';

export type Settlements =
  paths['/api/v1/admin/settlements']['get']['responses'][200]['content']['application/json']['data'];
export type SettlementRow = Settlements['rows'][number];
export type SettlementTotal = Settlements['branches'][number]['totals'][number];
export type SettlementMapping = NonNullable<SettlementRow['mapping']>;
/** PATCH body: null clears a stored value, a field left out keeps it. */
export type MappingBody = NonNullable<
  paths['/api/v1/admin/settlements/charges/{chargeId}']['patch']['requestBody']
>['content']['application/json'];

/** Key of every save on this screen. `isPending` turns true one render late, so a fast second click asks `isMutating` instead. */
export const SAVE_KEY = { mutationKey: ['settlement-save'] };

export const UNKNOWN_FEE = '미확인';
const REASON_LABELS: Record<string, string> = {
  NO_SHOW: '노쇼',
  LATE_CANCEL_50: '취소(50%)',
  LATE_CANCEL_100: '취소(100%)',
  ADMIN_MANUAL: '취소\n(관리자 지정)',
};
/** Why the money was taken: before this system the deposit was paid up front, now a hold is charged on a no-show or cancellation. */
export const reasonText = (r: Pick<SettlementRow, 'kind' | 'captureReason'>): string =>
  r.kind === 'LEGACY' ? '선결제' : r.captureReason ? (REASON_LABELS[r.captureReason] ?? r.captureReason) : '—';
export const MAPPING_LABELS: Record<SettlementMapping, string> = {
  LINKED: '예약 연결',
  MANUAL: '직접 입력',
  UNMAPPED: '미연결',
  EXCLUDED: '정산 제외',
};

/** `1,234.50`, `10,000` (JPY, KRW): digits only, for tables with a 통화 column. null (fee not known) is 미확인, never 0. */
export function formatAmount(v: number | null, currency: string): string {
  if (v === null) return UNKNOWN_FEE;
  const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** On its own: `USD 4.70`, since `$` does not say whose dollar it is; won keeps `₩`. */
export function formatMoney(v: number | null, currency: string): string {
  const amount = formatAmount(v, currency);
  if (v === null) return amount;
  return currency === 'KRW' ? `₩${amount}` : `${currency} ${amount}`;
}

/** Fee after the part returned on refund, in hundredths so 4.7 - 1.6 stays 3.1. */
export const finalFee = (r: Pick<SettlementRow, 'fee' | 'feeReturned'>): number | null =>
  r.fee === null ? null : Math.round((r.fee - r.feeReturned) * 100) / 100;

/** Not refunded yet, in hundredths (100 - 49.9 is not exactly 50.1 in floating point). */
const unrefunded = (captured: number, refunded: number) => Math.round(captured * 100) - Math.round(refunded * 100);

/** 환불 예정: marked, and money is still left to refund. */
export const awaitsRefund = (r: SettlementRow): boolean => r.refundPending && unrefunded(r.captured, r.refunded) > 0;

/** 수수료 cell: the fee counted in the totals, for 환불 예정 the one expected after the refund. The API gives 0 for an
 *  excluded charge because it is in no total; its real fee is shown instead. */
export const shownFee = (r: SettlementRow): number | null => (r.mapping === 'EXCLUDED' ? finalFee(r) : r.finalFee);

/** Does the branch bear the fee? */
export const FEE_BEARER_LABELS: Record<SettlementRow['feeBearer'], string> = { BRANCH: 'Y', HQ: 'N' };

/** 지점 부담 cell: the saved choice, also for a zero or unknown fee. Nobody bears the fee of an excluded charge. */
export const feeBearerText = (r: SettlementRow): string =>
  r.mapping === 'EXCLUDED' ? '—' : FEE_BEARER_LABELS[r.feeBearer];

/** Owed amount between HQ and branch: nothing owed reads as —, an unknown fee as 미확인. */
export const formatOwed = (v: number | null, currency: string): string => (v === 0 ? '—' : formatAmount(v, currency));

/** Fee (whoever bears it), HQ → branch and branch → HQ cells of one totals line. The sums leave out the charges whose fee is unknown:
 *  none known → 미확인 instead of a false zero, some unknown → the known sum with the `excluded` count. */
export function totalCells(t: SettlementTotal) {
  const noneKnown = t.feeUnknownCount > 0 && t.feeUnknownCount >= t.count;
  const cell = (text: string) => (noneKnown ? { text: UNKNOWN_FEE, excluded: 0 } : { text, excluded: t.feeUnknownCount });
  return {
    fee: cell(formatAmount((Math.round(t.fee * 100) + Math.round(t.hqFee * 100)) / 100, t.currency)),
    payToBranch: cell(formatOwed(t.payToBranch, t.currency)),
    dueFromBranch: cell(formatOwed(t.dueFromBranch, t.currency)),
  };
}

export interface MappingForm {
  mode: Exclude<SettlementMapping, 'UNMAPPED'>;
  reservationId: string;
  branchId: string;
  customerName: string;
  visitDate: string;
  pax: string;
  note: string;
  feeBearer: SettlementRow['feeBearer'];
  branchPaid: boolean;
  refundPending: boolean;
  /** EXIMBAY only: its fee is typed in. */
  fee: string;
  refundAmount: string;
  refundedAt: string;
}

/** Best guess of an unknown visit date: the day of the refund, or of the payment when nothing was refunded. */
export const likelyVisitDate = (row: SettlementRow): string => toKstDateTime(row.refundedAt ?? row.chargedAt).slice(0, 10);

/** Dialog start values: what is stored on the charge, else a likely visit date. */
export function mappingForm(row: SettlementRow): MappingForm {
  return {
    mode: row.mapping && row.mapping !== 'UNMAPPED' ? row.mapping : 'LINKED',
    reservationId: row.reservationId ?? '',
    branchId: row.branchId ?? '',
    customerName: row.customerName ?? '',
    // On a linked charge `reservedDate` is the reservation's date, not a typed one.
    visitDate: row.mapping === 'MANUAL' ? (row.reservedDate ?? '') : likelyVisitDate(row),
    pax: row.pax === null ? '' : String(row.pax),
    note: row.note ?? '',
    feeBearer: row.feeBearer,
    branchPaid: row.branchPaid,
    refundPending: row.refundPending,
    fee: row.fee === null ? '' : String(row.fee),
    refundAmount: row.manualRefund ? String(row.manualRefund.amount) : '',
    refundedAt: row.manualRefund?.refundedAt ?? '',
  };
}

/** Money left to refund once the typed separate refund is counted; only then can a charge be 환불 예정. */
export const canAwaitRefund = (f: MappingForm, row: SettlementRow): boolean =>
  unrefunded(row.captured, row.refunded - (row.manualRefund?.amount ?? 0) + (Number(f.refundAmount) || 0)) > 0;

/** PATCH body for the dialog, or the Korean message for the first problem. The form starts from the stored values, so an
 *  emptied field is sent as null (= clear). */
export function mappingBody(f: MappingForm, row: SettlementRow): { body: MappingBody } | { error: string } {
  const note = f.note.trim() || null;
  let manualRefund: SettlementRow['manualRefund'] = null;
  if (f.refundAmount.trim() || f.refundedAt) {
    const amount = Number(f.refundAmount);
    if (!(amount > 0) || !f.refundedAt) return { error: '별도 환불 금액과 환불일을 함께 입력해 주세요.' };
    const providerRefund = row.refunded - (row.manualRefund?.amount ?? 0);
    if (unrefunded(row.captured, providerRefund + amount) < 0) {
      return { error: '총 환불금액은 결제금액을 초과할 수 없습니다.' };
    }
    manualRefund = { amount, refundedAt: f.refundedAt };
  }
  const fee = f.fee.trim() ? Number(f.fee) : null;
  if (row.source === 'eximbay' && fee !== null && !(fee >= 0 && fee <= row.captured)) {
    return { error: '수수료는 0 이상 결제금액 이하로 입력해 주세요.' };
  }
  const common = {
    feeBearer: f.feeBearer,
    branchPaid: f.branchPaid,
    refundPending: f.refundPending && canAwaitRefund(f, row),
    manualRefund,
    ...(row.source === 'eximbay' ? { fee } : {}),
  };

  if (f.mode === 'LINKED') {
    if (!f.reservationId) return { error: '연결할 예약을 선택해 주세요.' };
    return { body: { mapping: 'LINKED', reservationId: f.reservationId, note, ...common } };
  }
  if (f.mode === 'EXCLUDED') {
    if (!note) return { error: '정산 제외 사유를 메모에 입력해 주세요.' };
    return { body: { mapping: 'EXCLUDED', note, ...common } };
  }
  if (!f.branchId) return { error: '지점을 선택해 주세요.' };
  const pax = f.pax.trim() ? Number(f.pax) : null;
  if (pax !== null && !(Number.isInteger(pax) && pax >= 1 && pax <= 100)) return { error: '인원은 1~100 사이의 정수로 입력해 주세요.' };
  return {
    body: { mapping: 'MANUAL', branchId: f.branchId, customerName: f.customerName.trim() || null, visitDate: f.visitDate || null, pax, note, ...common },
  };
}
