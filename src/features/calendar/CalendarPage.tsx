import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatApiError } from '../../api/client';
import {
  useAdminCalendar,
  useBranches,
  useEffectiveSlotsByBranch,
  useHolidays,
  type AdminMe,
  type EffectiveBranchDay,
} from '../../api/queries';
import {
  BranchMultiSelect,
  NONE_SELECTED,
  selectionFromParam,
  selectionToParam,
} from '../../components/ui/BranchMultiSelect';
import {
  addDaysYmd,
  getMonthRange,
  getTodayKst,
  shiftMonth,
  STATUS_BADGE_CLASSES,
} from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { highlightProps, useRowHighlights, type ChangeType } from '../notifications/rowHighlight';
import { Spinner } from '../../components/ui/Spinner';
import { TransferRequestBadge } from '../../components/ui/TransferRequestBadge';

interface MonthDayRow {
  date: string;
  totalReservations: number;
  totalPax: number;
  byBranch: Array<{
    branchId: string;
    branchNameKo: string;
    confirmedCount: number;
    totalPax: number;
    authorizedDepositCount?: number;
    bookedTeams?: number;
    slotCapacity?: number;
  }>;
}

interface WeekDayRow {
  date: string;
  totalReservations: number;
  totalPax: number;
  slots: Array<{
    slotTime: string;
    effectiveCapacity: number;
    bookedTeams: number;
    reservations: Array<{
      id: string;
      reservationCode: string;
      branchId?: string;
      branchNameKo: string;
      guestName: string;
      pax: number;
      status: string;
      displayStatus?: string; // absent from an API older than 0.12.0
      transferRequestedAt?: string | null; // "변경 문의중" marker, absent before API 1.7.0
      transferRequestedBranchNameKo?: string | null; // branch asked about, null or absent = unknown
    }>;
  }>;
}

const WEEKDAYS_MON_FIRST = ['월', '화', '수', '목', '금', '토', '일'];
/** `2026-12-24` -> `2026-12-24 (목)` */
const withWeekday = (ymd: string) => `${ymd} (${'일월화수목금토'[new Date(`${ymd}T12:00:00Z`).getUTCDay()]})`;

/** Monday of the week holding `ymd` (weeks run 월~일). */
const mondayOf = (ymd: string) => addDaysYmd(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Month grid Mon..Sun: whole weeks, so the first and last rows carry the neighbouring months' days (≤ 42 days). */
function monthGridRange(monthFrom: string, monthTo: string): { from: string; to: string } {
  return { from: mondayOf(monthFrom), to: addDaysYmd(mondayOf(monthTo), 6) };
}

function buildMonthGridCells(gridFrom: string, gridTo: string): string[] {
  const cells: string[] = [];
  for (let d = gridFrom; d <= gridTo; d = addDaysYmd(d, 1)) cells.push(d);
  return cells;
}

export function CalendarPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();
  const todayKst = getTodayKst();

  // `?view=month|week|day&date=&branchIds=&showCancelled=` keeps the view shareable and survives the drawer.
  const [params, setSearchParams] = useSearchParams();
  const rawView = params.get('view');
  // Phones open on today's day view (floor check); desktop on the month (planning). Same md breakpoint as the layout.
  const defaultView = window.matchMedia('(max-width: 767.98px)').matches ? 'day' : 'month';
  const view: 'month' | 'week' | 'day' = rawView === 'month' || rawView === 'week' || rawView === 'day' ? rawView : defaultView;
  const anchorDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : todayKst;
  const branchParam = params.get('branchIds') ?? '';
  const showCancelled = params.get('showCancelled') === 'true';
  function setParams(patch: Record<string, string | null>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  }
  const setView = (v: 'month' | 'week' | 'day') => setParams({ view: v }); // always explicit: the omitted default differs by device
  const setAnchorDate = (d: string) => setParams({ date: d === todayKst ? null : d });
  const step = (dir: 1 | -1) =>
    setAnchorDate(view === 'month' ? shiftMonth(anchorDate, dir) : addDaysYmd(anchorDate, (view === 'week' ? 7 : 1) * dir));
  const location = useLocation();
  const navigate = useNavigate();

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );
  const selectedBranchIds = useMemo(
    () => selectionFromParam(branchParam, permittedBranches.map((b) => ({ value: b.id, label: '' }))),
    [branchParam, permittedBranches],
  );
  // No branch checked = nothing to show (empty grid, no request).
  const noneSelected = branchParam === NONE_SELECTED;

  const range = useMemo(() => {
    if (view === 'month') {
      const m = getMonthRange(anchorDate);
      return { ...monthGridRange(m.from, m.to), label: m.label, month: m.from.slice(0, 7) };
    }
    if (view === 'day') return { from: anchorDate, to: anchorDate, label: withWeekday(anchorDate) };
    const from = mondayOf(anchorDate);
    return { from, to: addDaysYmd(from, 6), label: `${withWeekday(from)} ~ ${withWeekday(addDaysYmd(from, 6))}` };
  }, [view, anchorDate]);

  const calQuery = useAdminCalendar(
    {
      view,
      dateFrom: range.from,
      dateTo: range.to,
      ...(branchParam && !noneSelected ? { branchIds: branchParam } : {}),
      // Spec default hides cancelled; the toggle adds them. Unpaid holds are never returned to staff.
      status: showCancelled ? 'CONFIRMED,VISITED,NO_SHOW,CANCELLED' : 'CONFIRMED,VISITED,NO_SHOW',
    },
    !noneSelected,
  );

  const days = noneSelected ? [] : (calQuery.data?.days ?? []);
  // Active public holidays read red like Sundays in every view (a week can span two years).
  const holidaysFrom = useHolidays(Number(range.from.slice(0, 4)));
  const holidaysTo = useHolidays(Number(range.to.slice(0, 4)));
  const holidays = useMemo(
    () =>
      new Map(
        [...(holidaysFrom.data ?? []), ...(holidaysTo.data ?? [])].filter((h) => h.isActive).map((h) => [h.holidayDate, h.name]),
      ),
    [holidaysFrom.data, holidaysTo.data],
  );
  const dayTone = (ymd: string) => {
    const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay();
    return holidays.has(ymd) || dow === 0 ? 'text-rose-600' : dow === 6 ? 'text-blue-600' : '';
  };
  const highlights = useRowHighlights();

  // Day and week views share one slot grid (console-spec 4.3): every slot time as a row, open/closed per cell.
  // Day: one column per branch. Week: one column per date, the selected branches together.
  const dayBranches = useMemo(
    () => permittedBranches.filter((b) => selectedBranchIds.includes(b.id)),
    [permittedBranches, selectedBranchIds],
  );
  const effectiveQ = useEffectiveSlotsByBranch(
    dayBranches.map((b) => b.id),
    range.from,
    view !== 'month',
    range.to,
  );
  const gridColumns: SlotColumn[] =
    view === 'day'
      ? dayBranches.map((b) => ({ key: b.id, label: shortBranch(b.nameI18n.ko), date: anchorDate, branchIds: [b.id] }))
      : Array.from({ length: 7 }, (_, i) => addDaysYmd(range.from, i)).map((date) => ({
          key: date,
          label: withWeekday(date).slice(5),
          date,
          branchIds: dayBranches.map((b) => b.id),
        }));

  const monthDayMap = useMemo(() => {
    const map = new Map<string, MonthDayRow>();
    if (view === 'month') {
      for (const row of days as unknown as MonthDayRow[]) {
        map.set(row.date, row);
      }
    }
    return map;
  }, [days, view]);

  const monthCells = useMemo(
    () => (view === 'month' ? buildMonthGridCells(range.from, range.to) : []),
    [range.from, range.to, view],
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--separator) bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className="text-base font-bold text-stone-900 sm:text-lg">예약 현황 캘린더</h1>
          <span
            className={`rounded-full bg-stone-100 px-3 py-0.5 text-xs font-bold ${view === 'day' ? dayTone(anchorDate) || 'text-stone-700' : 'text-stone-700'}`}
            data-testid="cal-range-label"
            title={view === 'day' ? holidays.get(anchorDate) : undefined}
          >
            {range.label}
            {view === 'day' && holidays.has(anchorDate) && ` · ${holidays.get(anchorDate)}`}
          </span>
          {/* Teams in the period beside its badge. Month: that month only, not the neighbouring days the grid shows. */}
          {!calQuery.isLoading && (
            <span className="text-sm font-bold text-black tabular-nums" data-testid="cal-day-total">
              {(days as Array<{ date: string; totalReservations: number }>)
                .filter((d) => !('month' in range) || d.date.startsWith(range.month))
                .reduce((n, d) => n + d.totalReservations, 0)}
              팀
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-48">
            <BranchMultiSelect
              branches={permittedBranches}
              selectedIds={selectedBranchIds}
              onChange={(next) => setParams({ branchIds: selectionToParam(next, permittedBranches.length) })}
            />
          </div>

          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView('month')}
              data-testid="cal-view-month"
              className={`rounded-lg px-3 py-1.5 ${
                view === 'month' ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'
              }`}
            >
              월간
            </button>
            <button
              type="button"
              onClick={() => setView('week')}
              data-testid="cal-view-week"
              className={`rounded-lg px-3 py-1.5 ${
                view === 'week' ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'
              }`}
            >
              주간
            </button>
            <button
              type="button"
              onClick={() => setView('day')}
              data-testid="cal-view-day"
              className={`rounded-lg px-3 py-1.5 ${view === 'day' ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
            >
              일간
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600">
            <input
              type="checkbox"
              checked={showCancelled}
              onChange={(e) => setParams({ showCancelled: e.target.checked ? 'true' : null })}
              data-testid="cal-show-cancelled"
              className="h-3.5 w-3.5 accent-(--select-fg)"
            />
            취소 표시
          </label>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="이전 기간"
              onClick={() => step(-1)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white hover:bg-stone-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(todayKst)}
              data-testid="cal-today-btn"
              // Fixed width: 오늘 / 이번 주 / 이번 달 swap without shifting the arrows.
              className="h-10 w-16 shrink-0 rounded-xl border border-stone-200 bg-white text-center text-xs font-semibold whitespace-nowrap hover:bg-stone-50"
            >
              {view === 'month' ? '이번 달' : view === 'week' ? '이번 주' : '오늘'}
            </button>
            <button
              type="button"
              aria-label="다음 기간"
              onClick={() => step(1)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white hover:bg-stone-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {calQuery.error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {formatApiError(calQuery.error)}
        </div>
      )}

      <div data-stale={calQuery.isPlaceholderData}>
      {calQuery.isLoading ? (
        <Spinner label="캘린더 불러오는 중..." />
      ) : view === 'month' ? (
        <div className="overflow-hidden rounded-2xl border border-(--separator) bg-white shadow-2xs">
          {/* 7-column weekday header (Mon..Sun) */}
          <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50 text-center text-xs font-bold">
            {WEEKDAYS_MON_FIRST.map((w, idx) => (
              <div
                key={w}
                className={`py-2.5 ${
                  idx === 5 ? 'text-blue-600' : idx === 6 ? 'text-rose-600' : 'text-stone-600'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-stone-100">
            {monthCells.map((dateStr) => {
              // Neighbouring months' days fill the first/last week, muted (owner, 2026-12-24).
              const outside = 'month' in range && !dateStr.startsWith(range.month);
              const day = monthDayMap.get(dateStr);
              const isToday = dateStr === todayKst;
              const dayNum = Number(dateStr.slice(8, 10));

              return (
                <button
                  key={dateStr}
                  type="button"
                  data-testid={`cal-day-${dateStr}`}
                  onClick={() => setParams({ view: 'day', date: dateStr === todayKst ? null : dateStr })}
                  data-outside={outside || undefined}
                  className={`flex min-h-[108px] flex-col justify-start p-2 text-left max-sm:p-1 transition hover:bg-amber-50/40 ${
                    isToday ? 'bg-rose-50/40 ring-1 ring-inset ring-stone-400' : outside ? 'bg-stone-50/60 opacity-55' : 'bg-white'
                  }`}
                >
                  <div className="flex w-full flex-wrap items-center justify-between gap-0.5">
                    <span
                      title={holidays.get(dateStr)}
                      data-holiday={holidays.has(dateStr) || undefined}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday ? `bg-stone-800 ${holidays.has(dateStr) ? 'text-rose-300' : 'text-white'}` : dayTone(dateStr) || 'text-stone-800'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {day && day.totalReservations > 0 && (
                      // Phones: the cell is ~50px wide, so 팀 and 명 sit on two lines instead of wrapping per character.
                      <span className="rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] leading-tight font-bold whitespace-nowrap text-stone-700 max-sm:px-1">
                        {day.totalReservations}팀<span className="max-sm:hidden"> · </span>
                        <br className="sm:hidden" />
                        {day.totalPax}명
                      </span>
                    )}
                  </div>

                  {day && <MonthBadges day={day} />}
                  {day && day.totalReservations > 0 && (
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-stone-600">
                      {bookedBranches(day).slice(0, 3).map((b) => (
                        <li key={b.branchId} className="flex items-center justify-between gap-1">
                          <span className="truncate">{b.branchNameKo.replace(/^왕비집\s*/, '')}</span>
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-stone-800">
                            {b.confirmedCount}
                          </span>
                        </li>
                      ))}
                      {bookedBranches(day).length > 3 && (
                        <li className="text-[10px] font-medium text-stone-400">
                          +{bookedBranches(day).length - 3}개 지점
                        </li>
                      )}
                    </ul>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <SlotGrid
          days={days as unknown as WeekDayRow[]}
          columns={gridColumns}
          effective={effectiveQ.data ?? []}
          highlights={highlights}
          todayKst={view === 'week' ? todayKst : ''}
          dayTone={dayTone}
          holidays={holidays}
          emptyText={view === 'day' ? '선택한 날짜에 예약이 없습니다.' : '선택한 주간에 예약이 없습니다.'}
          onChip={(id) => navigate(`/reservations/${id}`, { state: { background: location } })}
        />
      )}
      </div>

    </section>
  );
}

/** api returns every branch per day (console-spec 4.3); the cell lists only branches with reservations. */
const bookedBranches = (day: MonthDayRow) => day.byBranch.filter((b) => b.totalPax > 0);

/** Month cell badges: group deposits, closed day (console-spec 4.3). */
function MonthBadges({ day }: { day: MonthDayRow }) {
  const booked = day.byBranch.reduce((n, b) => n + (b.bookedTeams ?? 0), 0);
  const capacity = day.byBranch.reduce((n, b) => n + (b.slotCapacity ?? 0), 0);
  const deposits = day.byBranch.reduce((n, b) => n + (b.authorizedDepositCount ?? 0), 0);
  // Effective capacity 0 across all branches = closed (operating hours, holiday or full-day override).
  const closed = day.byBranch.length > 0 && capacity === 0 && booked === 0;
  if (!deposits && !closed) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold" data-testid={`cal-badges-${day.date}`}>
      {closed && <span className="rounded bg-stone-100 px-1 text-stone-500">휴무</span>}
      {deposits > 0 && <span className="rounded bg-blue-50 px-1 text-blue-700">예약금 {deposits}</span>}
    </div>
  );
}

const shortBranch = (name: string) => name.replace(/^왕비집\s*/, '');

/** A slot-grid column: one branch on one date (day view) or one date across branches (week view). */
interface SlotColumn {
  key: string;
  label: string;
  date: string;
  branchIds: string[];
}

/** Day and week views: rows = slot times (union), columns = branches or dates; cell = closed / blocked marker + chips. */
function SlotGrid({
  days,
  columns,
  effective,
  highlights,
  todayKst,
  dayTone,
  holidays,
  emptyText,
  onChip,
}: {
  days: WeekDayRow[];
  dayTone: (ymd: string) => string;
  holidays: ReadonlyMap<string, string>;
  columns: SlotColumn[];
  effective: EffectiveBranchDay[];
  highlights: Readonly<Record<string, ChangeType>>;
  todayKst: string;
  emptyText: string;
  onChip: (reservationId: string) => void;
}) {
  const chips = days.flatMap((d) =>
    d.slots.flatMap((s) => s.reservations.map((r) => ({ ...r, date: d.date, slotTime: s.slotTime }))),
  );
  const times = [
    ...new Set([...effective.flatMap((r) => r.slots.map((s) => s.slotTime)), ...chips.map((c) => c.slotTime)]),
  ].sort();
  const slotsOf = (col: SlotColumn, t: string) =>
    effective
      .filter((r) => r.date === col.date && col.branchIds.includes(r.branchId))
      .flatMap((r) => r.slots.filter((s) => s.slotTime === t));
  const totals = (date: string) => days.find((d) => d.date === date);
  if (!times.length) {
    return (
      <div className="rounded-2xl border border-(--separator) bg-white py-12 text-center text-sm text-stone-400">
        {emptyText}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-(--separator) bg-white p-3 shadow-2xs" data-testid="cal-day-grid">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-stone-200 text-stone-500">
          <tr>
            <th className="sticky left-0 z-10 bg-white py-2 pr-3" aria-label="시간" />
            {columns.map((col) => {
              const sum = col.key === col.date ? totals(col.date) : undefined; // week columns: that day's teams
              return (
                <th
                  key={col.key}
                  title={col.key === col.date ? holidays.get(col.date) : undefined}
                  data-holiday={(col.key === col.date && holidays.has(col.date)) || undefined}
                  className={`min-w-[140px] whitespace-nowrap px-2 py-2 font-semibold ${
                    col.key === col.date ? dayTone(col.date) || (col.date === todayKst ? 'text-stone-900' : '') : ''
                  }`}
                >
                  {col.label}
                  {sum && <span className="ml-1.5 font-normal text-stone-400">{sum.totalReservations}팀</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {times.map((t) => (
            <tr key={t} className={`align-top ${t.endsWith(':00') ? 'border-t-2 border-stone-200' : 'border-t border-stone-100'}`}>
              <td className="sticky left-0 z-10 bg-white py-1.5 pr-3 font-mono font-bold text-stone-700">{t}</td>
              {columns.map((col) => {
                const cs = slotsOf(col, t);
                const cellChips = chips.filter(
                  (r) => r.date === col.date && r.slotTime === t && (!r.branchId || col.branchIds.includes(r.branchId)),
                );
                // Several branches in one cell: closed only when all are, blocked only when none can take a booking.
                // No booked/capacity counts here: only whether the slot can take bookings at all.
                const closed = cs.length > 0 && cs.every((c) => c.source === 'OPERATING_HOURS');
                const blocked = !closed && cs.length > 0 && cs.every((c) => c.effectiveCapacity === 0);
                const tone = !cs.length ? 'text-stone-300' : closed ? 'bg-stone-100 text-stone-400' : blocked ? 'bg-red-50 text-red-700' : '';
                const label = !cs.length ? '—' : closed ? '영업 외' : blocked ? '마감' : '';
                const testId = `day-cell-${col.key}-${t}`;
                return (
                  <td key={col.key} className="px-2 py-1.5">
                    <span data-testid={testId} className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${tone}`}>
                      {label}
                    </span>
                    <div className="mt-1 flex flex-col gap-1">
                      {cellChips.map((r) => {
                        const hl = highlightProps(highlights[r.id]);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => onChip(r.id)}
                            data-testid={`cal-chip-${r.reservationCode}`}
                            data-highlight={hl['data-highlight']}
                            className={`rounded-lg border px-2 py-0.5 text-left text-[11px] font-semibold hover:opacity-85 ${
                              STATUS_BADGE_CLASSES[r.displayStatus ?? r.status] ?? 'bg-stone-100 text-stone-700'
                            } ${hl.className}`}
                          >
                            {r.guestName} ({r.pax}명){col.branchIds.length > 1 && ` · ${shortBranch(r.branchNameKo)}`}
                            <TransferRequestBadge
                              requestedAt={r.transferRequestedAt}
                              branchNameKo={r.transferRequestedBranchNameKo}
                              className="ml-1 max-w-[102px] px-1.5 align-bottom text-[10px]"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-stone-500">
        회색 = 영업 외 · 빨강 = 마감(정원 0). 정원 변경은 설정 → 슬롯 관리에서 합니다.
      </p>
    </div>
  );
}

