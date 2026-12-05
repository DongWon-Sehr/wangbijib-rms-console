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
