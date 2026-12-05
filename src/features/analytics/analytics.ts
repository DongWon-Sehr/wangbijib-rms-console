import { addDaysYmd } from '../../utils/kst';

export type Preset = '7d' | '30d' | 'month' | 'custom';
export type GroupBy = 'day' | 'week' | 'month';

export interface AnalyticsOverview {
  period: { dateFrom: string; dateTo: string; groupBy: GroupBy };
  summary: {
    totalReservations: number;
    totalPax: number;
    totalSlotCapacity: number;
    bookedTeams: number;
    bookingRate: number | null;
    confirmedCount: number;
    noShowCount: number;
    cancelledCount: number;
    noShowRate: number | null;
    cancelRate: number | null;
    depositCapturedUsd: number;
    depositNetSettlementUsd: number;
  };
  byBranch: Array<{
    branchId: string;
    branchNameKo: string;
    bookedTeams: number;
    slotCapacity: number;
    bookingRate: number | null;
    noShowRate: number | null;
    depositCapturedUsd: number;
    depositNetSettlementUsd: number;
  }>;
  bySlotTime: Array<{ slotTime: string; bookedTeams: number; slotCapacity: number; bookingRate: number | null }>;
  byCountry: Array<{ countryCode: string; reservations: number; pax: number; share: number | null }>;
  trend: Array<{
    bucket: string;
    reservations: number;
    pax: number;
    confirmed: number;
    noShow: number;
    cancelled: number;
    slotCapacity: number;
    bookingRate: number | null;
  }>;
}

export const MAX_RANGE_DAYS = 366;

/** Inclusive KST date range for a preset; `month` is the 1st of this month through today. */
export function presetRange(preset: Exclude<Preset, 'custom'>, today: string): { dateFrom: string; dateTo: string } {
  if (preset === 'month') return { dateFrom: `${today.slice(0, 7)}-01`, dateTo: today };
  return { dateFrom: addDaysYmd(today, preset === '7d' ? -6 : -29), dateTo: today };
}

/** Client-side guard matching the API (400 VALIDATION_ERROR): ordered and at most 366 days inclusive. */
export function rangeError(dateFrom: string, dateTo: string): string | null {
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!ymd.test(dateFrom) || !ymd.test(dateTo)) return '조회 기간을 입력해 주세요.';
  if (dateFrom > dateTo) return '시작일이 종료일보다 늦습니다.';
  const days = (Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) / 86_400_000 + 1;
  return days > MAX_RANGE_DAYS ? `조회 기간은 최대 ${MAX_RANGE_DAYS}일입니다.` : null;
}

/** API rates are fractions rounded to 3 places; null means the denominator was 0. */
export function formatRate(rate: number | null | undefined): string {
  return rate == null ? '—' : `${(rate * 100).toFixed(1)}%`;
}

export function countryLabel(code: string): string {
  if (code === 'UNKNOWN') return '미식별 (UNKNOWN)';
  try {
    return new Intl.DisplayNames(['ko'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Emoji flag from regional-indicator letters (no image assets); UNKNOWN/invalid codes get a neutral globe. */
export function countryFlag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/** Donut slices: top `n` countries by reservations, the rest folded into one "기타" slice. */
export function countrySlices(
  byCountry: AnalyticsOverview['byCountry'],
  n = 5,
): Array<{ code: string; name: string; reservations: number }> {
  const sorted = [...byCountry].sort((a, b) => b.reservations - a.reservations);
  const slices = sorted
    .slice(0, n)
    .map((c) => ({ code: c.countryCode, name: countryLabel(c.countryCode), reservations: c.reservations }));
  const rest = sorted.slice(n).reduce((s, c) => s + c.reservations, 0);
  if (rest > 0) slices.push({ code: 'OTHER', name: '기타', reservations: rest });
  return slices;
}
