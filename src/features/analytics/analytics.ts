import { addDaysYmd } from '../../utils/kst';

export type Preset = '7d' | '30d' | 'month' | 'custom';
export type GroupBy = 'day' | 'week' | 'month';

export interface AnalyticsOverview {
  period: { dateFrom: string; dateTo: string; groupBy: GroupBy };
  summary: {
    totalReservations: number;
    totalPax: number;
    bookedTeams: number;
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
    noShowRate: number | null;
    depositCapturedUsd: number;
    depositNetSettlementUsd: number;
  }>;
  bySlotTime: Array<{ slotTime: string; bookedTeams: number }>;
  byCountry: Array<{
    countryCode: string;
    reservations: number;
    pax: number;
    share: number | null;
    cancelledCount: number;
    visitedCount: number;
    cancelRate: number | null;
    /** 방문 완료(시각이 지난 CONFIRMED) / 이 나라 예약. */
    visitedRate: number | null;
  }>;
  trend: Array<{
    bucket: string;
    reservations: number;
    pax: number;
    confirmed: number;
    noShow: number;
    cancelled: number;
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
  if (code === 'UNKNOWN') return '미식별';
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

export type CountryBasis = 'reservations' | 'visited';
type CountryRow = AnalyticsOverview['byCountry'][number];

/** Count a country is ranked and shared by: all reservations, or 유효 예약 (방문 완료 = visitedCount). */
export const basisCount = (c: CountryRow, basis: CountryBasis) => (basis === 'visited' ? c.visitedCount : c.reservations);

/**
 * Rows ranked by the basis count (ties → more reservations) with `basisShare` = count / basis total.
 * The reservations basis keeps the API `share`; the visited share is client-side, null when nobody has visited yet.
 */
export function rankCountries(byCountry: AnalyticsOverview['byCountry'], basis: CountryBasis): Array<CountryRow & { basisShare: number | null }> {
  const total = byCountry.reduce((s, c) => s + basisCount(c, basis), 0);
  return [...byCountry]
    .sort((a, b) => basisCount(b, basis) - basisCount(a, basis) || b.reservations - a.reservations)
    .map((c) => ({
      ...c,
      basisShare: basis === 'reservations' ? c.share : total === 0 ? null : Number((c.visitedCount / total).toFixed(3)),
    }));
}

/** Donut slices: top `n` countries by the basis count (zero counts skipped), the rest folded into one "기타" slice. */
export function countrySlices(
  byCountry: AnalyticsOverview['byCountry'],
  n = 5,
  basis: CountryBasis = 'reservations',
): Array<{ code: string; name: string; count: number }> {
  const sorted = rankCountries(byCountry, basis).filter((c) => basisCount(c, basis) > 0);
  const slices = sorted
    .slice(0, n)
    .map((c) => ({ code: c.countryCode, name: countryLabel(c.countryCode), count: basisCount(c, basis) }));
  const rest = sorted.slice(n).reduce((s, c) => s + basisCount(c, basis), 0);
  if (rest > 0) slices.push({ code: 'OTHER', name: '기타', count: rest });
  return slices;
}
