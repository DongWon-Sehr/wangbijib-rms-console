import { addDaysYmd, getTodayKst } from '../../utils/kst';

// Deposit rules mirrored from the API (payment-and-deposit-policy.md 4.1, 5.2) so the console can
// pre-select the policy default and block saves the server would reject.

export type DepositAction = 'VOID' | 'CAPTURE_50' | 'CAPTURE_100';

export const DEPOSIT_ACTION_RATE: Record<DepositAction, 0 | 50 | 100> = {
  VOID: 0,
  CAPTURE_50: 50,
  CAPTURE_100: 100,
};

/** KST calendar days from today to the visit date (0 = today, negative = past). */
export function daysUntilVisit(reservedDate: string, now = new Date()): number {
  const a = new Date(`${reservedDate}T00:00:00Z`).getTime();
  const b = new Date(`${getTodayKst(now)}T00:00:00Z`).getTime();
  return Math.round((a - b) / 86_400_000);
}

/** 4-tier cancellation policy: D-3+ VOID, D-2 CAPTURE_50, D-1/same day CAPTURE_100. */
export function policyDepositAction(days: number): DepositAction {
  if (days >= 3) return 'VOID';
  if (days === 2) return 'CAPTURE_50';
  return 'CAPTURE_100';
}

export function captureAmountUsd(authorizedUsd: number, action: DepositAction): number {
  return Math.round(authorizedUsd * DEPOSIT_ACTION_RATE[action]) / 100;
}

/** The hold must outlive the D+2 04:00 KST margin (auto-void starts D+2 00:00 KST) of the new visit date, else the card needs re-authorization. */
export function requiresReauthorization(nextReservedDate: string, depositExpiresAt: string | null | undefined): boolean {
  // Empty/partial date input (form not synced yet or cleared) cannot be judged; the server re-checks on save.
  if (!depositExpiresAt || !/^\d{4}-\d{2}-\d{2}$/.test(nextReservedDate)) return false;
  const autoVoidAt = new Date(`${addDaysYmd(nextReservedDate, 2)}T04:00:00+09:00`).getTime();
  return autoVoidAt > new Date(depositExpiresAt).getTime();
}

/** NO_SHOW is allowed from visit time + 10 min through visit date + 1 day (KST), same as the server. */
export function isNoShowWindowOpen(reservedDate: string, slotTime: string, now = new Date()): boolean {
  const visitAt = new Date(`${reservedDate}T${slotTime}:00+09:00`).getTime();
  return now.getTime() >= visitAt + 10 * 60_000 && getTodayKst(now) <= addDaysYmd(reservedDate, 1);
}

/** 9+ staff reservations get a 1-hour payment window, so the visit must start at least 2 hours later (owner decision 2026.12.18; server 422 DEPOSIT_REQUEST_TOO_LATE). */
export function depositRequestTooLate(reservedDate: string, slotTime: string, now = new Date()): boolean {
  if (!reservedDate || !slotTime) return false;
  return new Date(`${reservedDate}T${slotTime}:00+09:00`).getTime() - now.getTime() < 2 * 3_600_000;
}

export const DEPOSIT_TOO_LATE_MESSAGE =
  '방문 2시간 전부터는 9인 이상 예약(예약금 결제 필요)을 추가하거나, 예약금이 더 필요한 인원(8명 이하 → 9명 이상, 19명 이하 → 20명 이상 등)으로 늘릴 수 없습니다.';

/** Deposit (USD) for a party size, same tiers as the server's calcDepositUsd: 9–19 $100, then +$100 per 10 guests. */
export function depositUsdForPax(pax: number): number {
  if (pax < 9) return 0;
  return pax <= 19 ? 100 : 100 + Math.ceil((pax - 19) / 10) * 100;
}

/** `D-12`, `D-day`, `D+1` relative to today (KST) for an ISO timestamp. */
export function dDayLabel(iso: string, now = new Date()): string {
  const days = daysUntilVisit(getTodayKst(new Date(iso)), now);
  if (days === 0) return 'D-day';
  return days > 0 ? `D-${days}` : `D+${-days}`;
}

export const DEPOSIT_LABELS: Record<string, string> = {
  NA: 'N/A',
  AUTHORIZED: '가승인',
  CAPTURED: '승인',
  VOIDED: '가승인 취소',
  EXPIRED: '가승인 취소',
  PARTIALLY_REFUNDED: '부분 환불',
  REFUNDED: '전액 환불',
  CAPTURE_DECLINED: '승인 거절',
  TRANSFERRED: '가승인 취소',
  CARD_SAVED: '카드 등록',
  AUTH_FAILED: '가승인 실패',
  DEPOSIT_PENDING: '결제 대기',
};

// Stripe saved-card flow: no money is held in either state, so the panel explains what happens next.
export const DEPOSIT_HELP: Record<string, string> = {
  CARD_SAVED: '아직 카드에 잡힌 금액이 없습니다. 방문 3일 전에 자동으로 가승인됩니다.',
  AUTH_FAILED: '저장된 카드로 가승인하지 못했습니다. 고객에게 다시 결제해 달라는 메일을 보냈습니다. 방문 3일 전 23:59까지 재결제가 없으면 예약이 자동 취소됩니다.',
  DEPOSIT_PENDING: '예약금이 아직 결제되지 않았습니다(직원이 만든 9인 이상 예약 또는 이전 홈페이지에서 가져온 예약). 고객에게 예약금 결제 요청 메일을 보냈고, 결제 기한까지 결제가 없으면 자동 취소됩니다. 직원이 만든 예약의 기한은 생성 후 1시간입니다. 이메일이 없어 메일을 보내지 못했으면 고객에게 결제 링크를 직접 전달해 주세요.',
};

const PROVIDER_NAMES: Record<string, string> = { paypal: 'PayPal', stripe: 'Stripe', legacy_squarespace: 'Squarespace' };

/** Payment provider name; the API sends the provider to ADMIN only, so null means "do not name it". */
export function providerName(provider: unknown): string | null {
  return typeof provider === 'string' && provider ? (PROVIDER_NAMES[provider] ?? provider) : null;
}

// Staff sees five states: 가승인 / 부분 승인 / 승인 / 가승인 취소 / 승인 거절 (with amounts when known).
export function depositLabel(status: string, depositUsd?: number, capturedUsd?: number | null): string {
  const usd = (n: number) => `$${n.toFixed(2)}`;
  if (status === 'AUTHORIZED' && depositUsd) return `가승인 ${usd(depositUsd)}`;
  if (status === 'CAPTURED' && capturedUsd != null) {
    return depositUsd && capturedUsd < depositUsd
      ? `부분 승인 (${usd(depositUsd)} 중 ${usd(capturedUsd)})`
      : `승인 ${usd(capturedUsd)}`;
  }
  return DEPOSIT_LABELS[status] ?? status;
}

// List filter: grouped states (API takes CSV); badges and the detail keep the detailed label.
export const DEPOSIT_FILTER_OPTIONS: [string, string][] = [
  ['NA', 'N/A'],
  ['DEPOSIT_PENDING,AUTH_FAILED', '대기'],
  ['CARD_SAVED,AUTHORIZED', '가승인'],
  ['CAPTURE_DECLINED', '승인 거절'],
  ['VOIDED,EXPIRED,TRANSFERRED,REFUNDED', '환불'],
  ['CAPTURED,PARTIALLY_REFUNDED', '매입'],
];

export const DEPOSIT_BADGE_CLASSES: Record<string, string> = {
  AUTHORIZED: 'bg-blue-50 text-blue-800 border-blue-200',
  CAPTURED: 'bg-purple-50 text-purple-800 border-purple-200',
  VOIDED: 'bg-stone-100 text-stone-600 border-stone-200',
  EXPIRED: 'bg-red-50 text-red-700 border-red-200',
  PARTIALLY_REFUNDED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  REFUNDED: 'bg-teal-50 text-teal-800 border-teal-200',
  CAPTURE_DECLINED: 'bg-red-50 text-red-800 border-red-200',
  TRANSFERRED: 'bg-stone-100 text-stone-600 border-stone-200',
  CARD_SAVED: 'bg-stone-100 text-stone-600 border-stone-200',
  AUTH_FAILED: 'bg-red-50 text-red-800 border-red-200',
  DEPOSIT_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  CREATED: '생성',
  CARD_SAVED: '카드 등록',
  AUTHORIZED: '가승인',
  VOID_PENDING: '취소 대기',
  VOIDED: '가승인 취소',
  CAPTURED: '승인',
  PARTIALLY_REFUNDED: '부분 환불',
  REFUNDED: '전액 환불',
  CAPTURE_DECLINED: '승인 거절',
  EXPIRED: '가승인 취소',
  FAILED: '실패',
};

export const CAPTURE_REASON_LABELS: Record<string, string> = {
  NO_SHOW: '노쇼',
  LATE_CANCEL_50: '늦은 취소 50%',
  LATE_CANCEL_100: '늦은 취소 100%',
  ADMIN_MANUAL: '관리자 예외',
};

export const formatUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
