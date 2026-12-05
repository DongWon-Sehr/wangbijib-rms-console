export interface OperatingHour {
  dayOfWeek: number; // 0=Sun .. 6=Sat
  isClosed: boolean;
  openTime: string;
  closeTime: string;
  breakStartTime: string | null;
  breakEndTime: string | null;
}

export const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/** Always 7 rows (0..6); days missing on the server start as an 11:00–22:00 open day. */
export function normalizeHours(rows: OperatingHour[] | undefined): OperatingHour[] {
  return DAY_LABELS.map(
    (_, day) =>
      rows?.find((r) => r.dayOfWeek === day) ?? {
        dayOfWeek: day,
        isClosed: false,
        openTime: '11:00',
        closeTime: '22:00',
        breakStartTime: null,
        breakEndTime: null,
      },
  );
}

/** console-spec 4.4: open < close; break both empty or open < breakStart < breakEnd <= close. */
export function validateHours(rows: OperatingHour[]): string | null {
  for (const r of rows) {
    if (r.isClosed) continue;
    const day = `${DAY_LABELS[r.dayOfWeek]}요일`;
    if (!(r.openTime < r.closeTime)) return `${day}: 영업 시작은 종료보다 빨라야 합니다.`;
    const hasStart = !!r.breakStartTime;
    if (hasStart !== !!r.breakEndTime) return `${day}: 브레이크타임 시작·종료를 모두 입력하거나 모두 비워 주세요.`;
    if (
      hasStart &&
      !(r.openTime < r.breakStartTime! && r.breakStartTime! < r.breakEndTime! && r.breakEndTime! <= r.closeTime)
    ) {
      return `${day}: 브레이크타임은 영업시간 안에 있어야 합니다.`;
    }
  }
  return null;
}

/** Copy `source` day's hours to the given days. */
export function copyDay(rows: OperatingHour[], source: number, targets: number[]): OperatingHour[] {
  const src = rows[source]!;
  return rows.map((r) => (targets.includes(r.dayOfWeek) ? { ...src, dayOfWeek: r.dayOfWeek } : r));
}

export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKEND = [0, 6];
