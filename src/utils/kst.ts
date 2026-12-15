const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getTodayKst(now = new Date()): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDaysYmd(ymd: string, days: number): string {
  const base = new Date(`${ymd}T00:00:00Z`).getTime();
  return new Date(base + days * DAY_MS).toISOString().slice(0, 10);
}

export function getMonthRange(ymd: string): { from: string; to: string; label: string } {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
    label: `${y}년 ${m}월`,
  };
}

export function shiftMonth(ymd: string, delta: number): string {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

// Staff only ever sees reservations that were confirmed; PENDING_PAYMENT / EXPIRED stay in DB and logs.
export const STATUS_LABELS: Record<string, string> = {
  CONFIRMED: '확정',
  // Display only (API displayStatus): CONFIRMED whose visit time + 10 min has passed; DB status stays CONFIRMED.
  VISITED: '방문완료',
  NO_SHOW: '노쇼',
  CANCELLED: '취소',
};

// One color per status (text ≥ 4.5:1 on its tint): 확정 green, 방문완료 neutral slate, 노쇼 amber, 취소 rose (same as the feed's 취소 badge).
export const STATUS_BADGE_CLASSES: Record<string, string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  VISITED: 'bg-slate-100 text-slate-700 border-slate-300',
  NO_SHOW: 'bg-amber-50 text-amber-800 border-amber-200',
  CANCELLED: 'bg-rose-50 text-rose-800 border-rose-200',
};

/** ISO timestamp → `YYYY-MM-DD HH:mm:ss` in KST. */
export function toKstDateTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');
}

/** Feed time in KST: `HH:mm` for today (KST), otherwise `MM/DD HH:mm`. */
export function formatKstFeedTime(iso: string, now = new Date()): string {
  const full = toKstDateTime(iso);
  if (full === iso) return iso;
  const hhmm = full.slice(11, 16);
  return full.slice(0, 10) === getTodayKst(now) ? hhmm : `${full.slice(5, 7)}/${full.slice(8, 10)} ${hhmm}`;
}
