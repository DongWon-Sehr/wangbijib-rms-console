import { getMonthRange } from '../../utils/kst';

export type PeriodUnit = 'month' | 'half' | 'year' | 'range';
/** `value`: `2026-12` | `2026-H2` | `2026` | `2025-11~2026-11` (월 지정: first and last month), so values of one unit compare as strings. */
export interface Period {
  unit: PeriodUnit;
  value: string;
}

/** First year offered. */
export const FIRST_YEAR = 2025;

const PATTERN: Record<PeriodUnit, RegExp> = { month: /^\d{4}-(0[1-9]|1[0-2])$/, half: /^\d{4}-H[12]$/, year: /^\d{4}$/, range: /^\d{4}-(0[1-9]|1[0-2])~\d{4}-(0[1-9]|1[0-2])$/ };
const firstMonth = (p: Period) => (p.unit === 'half' ? (p.value.endsWith('H1') ? 1 : 7) : p.unit === 'year' ? 1 : Number(p.value.slice(5)));
const UNIT_MONTHS: Record<Exclude<PeriodUnit, 'range'>, number> = { month: 1, half: 6, year: 12 };

/** 월 지정 from the month of one date to the month of another; an end before the start becomes the start. */
export const monthRange = (from: string, to: string): Period => {
  const [a, b] = [from.slice(0, 7), to.slice(0, 7)];
  return { unit: 'range', value: `${a}~${b < a ? a : b}` };
};

/** The period of `unit` that contains the date. */
export function periodOf(unit: PeriodUnit, ymd: string): Period {
  const year = ymd.slice(0, 4);
  if (unit === 'year') return { unit, value: year };
  if (unit === 'half') return { unit, value: `${year}-H${Number(ymd.slice(5, 7)) <= 6 ? 1 : 2}` };
  return unit === 'range' ? monthRange(ymd, ymd) : { unit, value: ymd.slice(0, 7) };
}

/** First and last day (inclusive). */
export function periodRange(p: Period): { from: string; to: string } {
  if (p.unit === 'range') return { from: `${p.value.slice(0, 7)}-01`, to: getMonthRange(`${p.value.slice(8)}-01`).to };
  const year = p.value.slice(0, 4);
  const ymd = (month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
  const start = firstMonth(p);
  return { from: ymd(start), to: getMonthRange(ymd(start + UNIT_MONTHS[p.unit] - 1)).to };
}

/** Last month: a month is settled once it has ended. */
export const defaultPeriod = (today: string): Period => {
  const current = periodOf('month', today);
  return shiftPeriod(current, -1, today) ?? current;
};

/** `?unit=&period=`; anything invalid, future or before the first offered year is the default period.
 *  A future month is allowed: the month board links to one that already has unlinked payments. */
export function parsePeriod(unit: string | null, value: string | null, today: string): Period {
  if (unit === 'range' && value && PATTERN.range.test(value)) {
    const [from, to] = value.split('~') as [string, string];
    return from <= to && to <= today.slice(0, 7) && Number(from.slice(0, 4)) >= FIRST_YEAR ? { unit, value } : defaultPeriod(today);
  }
  if ((unit === 'month' || unit === 'half' || unit === 'year') && value && PATTERN[unit].test(value)) {
    if ((unit === 'month' || value <= periodOf(unit, today).value) && Number(value.slice(0, 4)) >= FIRST_YEAR) return { unit, value };
  }
  return defaultPeriod(today);
}

/** Previous (-1) or next (1) period; null outside the first offered year … the current period, and for 월 지정. */
export function shiftPeriod(p: Period, delta: 1 | -1, today: string): Period | null {
  if (p.unit === 'range') return null;
  const start = new Date(Date.UTC(Number(p.value.slice(0, 4)), firstMonth(p) - 1 + delta * UNIT_MONTHS[p.unit], 1));
  const next = periodOf(p.unit, start.toISOString().slice(0, 10));
  return (delta > 0 && next.value > periodOf(p.unit, today).value) || start.getUTCFullYear() < FIRST_YEAR ? null : next;
}

/** Larger unit: the period around the shown one. Smaller unit: its last month or half that is not in the future.
 *  월 지정 starts from the months on screen. */
export function switchUnit(p: Period, unit: PeriodUnit, today: string): Period {
  const { from, to } = periodRange(p);
  if (unit === 'range') return monthRange(from < today ? from : today, to < today ? to : today);
  return periodOf(unit, to < today ? to : today);
}

/** Every period of the unit that can be chosen, newest first. */
export function periodOptions(unit: PeriodUnit, today: string): Period[] {
  const all: Period[] = [];
  for (let p: Period | null = periodOf(unit, today); p; p = shiftPeriod(p, -1, today)) all.push(p);
  return all;
}

/** `2026년 12월`, `2026년 하반기`, `2026년`, `2025년 11월 ~ 2026년 11월`. */
export function periodLabel(p: Period): string {
  if (p.unit === 'range') return p.value.split('~').map((value) => periodLabel({ unit: 'month', value })).join(' ~ ');
  const [year, part] = p.value.split('-');
  if (!part) return `${year}년`;
  return `${year}년 ${part === 'H1' ? '상반기' : part === 'H2' ? '하반기' : `${Number(part)}월`}`;
}
