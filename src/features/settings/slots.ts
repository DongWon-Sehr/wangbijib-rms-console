import type { EffectiveBranchDay } from '../../api/queries';
import { addDaysYmd } from '../../utils/kst';

export interface SlotDefault {
  slotTime: string;
  capacity: number;
}

export interface SlotOverride {
  overrideDate: string;
  slotTime: string;
  capacity: number;
  reason: string | null;
}

export const MAX_OVERRIDE_DATES = 31; // API: dates.max(31)

/** Inclusive YYYY-MM-DD range; null when reversed or longer than the API allows. */
export function datesBetween(from: string, to: string): string[] | null {
  if (!from || !to || from > to) return null;
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) {
    out.push(d);
    if (out.length > MAX_OVERRIDE_DATES) return null;
  }
  return out;
}

export function isTenMinuteSlot(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]0$/.test(t);
}

export type SlotPreset = 'lunch' | 'afternoon' | 'all';

/** console-spec 4.4 presets: lunch = before 17:00, afternoon = 17:00 and later. */
export function presetSlotTimes(times: string[], preset: SlotPreset): string[] {
  if (preset === 'lunch') return times.filter((t) => t < '17:00');
  if (preset === 'afternoon') return times.filter((t) => t >= '17:00');
  return [...times];
}

/** Booked (confirmed + live pending-payment) teams in the dates × slot times about to be closed. */
export function bookedInSelection(
  rows: EffectiveBranchDay[],
  branchId: string,
  dates: string[],
  slotTimes: string[],
): Array<{ date: string; slotTime: string; bookedTeams: number }> {
  const dateSet = new Set(dates);
  const timeSet = new Set(slotTimes);
  return rows
    .filter((r) => r.branchId === branchId && dateSet.has(r.date))
    .flatMap((r) =>
      r.slots
        .filter((s) => timeSet.has(s.slotTime) && s.bookedTeams > 0)
        .map((s) => ({ date: r.date, slotTime: s.slotTime, bookedTeams: s.bookedTeams })),
    )
    .sort((a, b) => (a.date + a.slotTime).localeCompare(b.date + b.slotTime));
}

/** Rows = union of slot times across branches (sorted); cell lookup by branch + time. */
export function pivotSlots(rows: EffectiveBranchDay[]) {
  const times = [...new Set(rows.flatMap((r) => r.slots.map((s) => s.slotTime)))].sort();
  const cell = new Map(rows.flatMap((r) => r.slots.map((s) => [`${r.branchId}:${s.slotTime}`, s] as const)));
  return { times, cellFor: (branchId: string, slotTime: string) => cell.get(`${branchId}:${slotTime}`) };
}
