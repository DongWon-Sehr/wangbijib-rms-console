import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatApiError } from '../../api/client';
import { useAdminCalendar, useBranches, type AdminMe } from '../../api/queries';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import {
  addDaysYmd,
  getMonthRange,
  getTodayKst,
  shiftMonth,
  STATUS_BADGE_CLASSES,
} from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { highlightProps, useRowHighlights } from '../notifications/rowHighlight';

interface MonthDayRow {
  date: string;
  totalReservations: number;
  totalPax: number;
  byBranch: Array<{
    branchId: string;
    branchNameKo: string;
    confirmedCount: number;
    totalPax: number;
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
      branchNameKo: string;
      guestName: string;
      pax: number;
      status: string;
    }>;
  }>;
}

const WEEKDAYS_MON_FIRST = ['월', '화', '수', '목', '금', '토', '일'];

function buildMonthGridCells(monthFrom: string, monthTo: string): Array<string | null> {
  const startDow = new Date(`${monthFrom}T12:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  const leadingBlanks = (startDow + 6) % 7; // Mon=0..Sun=6
  const totalDays = Number(monthTo.slice(8, 10));
  const prefix = monthFrom.slice(0, 8);
  const cells: Array<string | null> = Array.from({ length: leadingBlanks }, () => null);
  for (let d = 1; d <= totalDays; d++) {
    cells.push(`${prefix}${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function CalendarPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();
  const todayKst = getTodayKst();

  // `?view=month|week|day&date=&branchIds=&showCancelled=` keeps the view shareable and survives the drawer.
  const [params, setSearchParams] = useSearchParams();
  const rawView = params.get('view');
  const view: 'month' | 'week' | 'day' = rawView === 'week' || rawView === 'day' ? rawView : 'month';
  const anchorDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : todayKst;
  const selectedBranchIds = useMemo(() => (params.get('branchIds') ?? '').split(',').filter(Boolean), [params]);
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
  const setView = (v: 'month' | 'week' | 'day') => setParams({ view: v === 'month' ? null : v });
  const setAnchorDate = (d: string) => setParams({ date: d === todayKst ? null : d });
  const step = (dir: 1 | -1) =>
    setAnchorDate(view === 'month' ? shiftMonth(anchorDate, dir) : addDaysYmd(anchorDate, (view === 'week' ? 7 : 1) * dir));
  const location = useLocation();
  const navigate = useNavigate();

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const range = useMemo(() => {
    if (view === 'month') return getMonthRange(anchorDate);
    if (view === 'day') return { from: anchorDate, to: anchorDate, label: anchorDate };
    return {
      from: anchorDate,
      to: addDaysYmd(anchorDate, 6),
      label: `${anchorDate} ~ ${addDaysYmd(anchorDate, 6)}`,
    };
  }, [view, anchorDate]);

  const calQuery = useAdminCalendar({
    view,
    dateFrom: range.from,
    dateTo: range.to,
    ...(selectedBranchIds.length > 0 ? { branchIds: selectedBranchIds.join(',') } : {}),
    // Spec default hides cancelled/expired; the toggle adds them.
    status: showCancelled ? 'CONFIRMED,PENDING_PAYMENT,NO_SHOW,CANCELLED,EXPIRED' : 'CONFIRMED,PENDING_PAYMENT,NO_SHOW',
  });

  const days = calQuery.data?.days ?? [];
  const highlights = useRowHighlights();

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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <h1 className="text-base font-bold text-stone-900 sm:text-lg">예약 현황 캘린더</h1>
          <span className="rounded-full bg-[#8B2635]/10 px-3 py-0.5 text-xs font-bold text-[#8B2635]">
            {range.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-48">
            <BranchMultiSelect
              branches={permittedBranches}
              selectedIds={selectedBranchIds}
              onChange={(next) => setParams({ branchIds: next.join(',') || null })}
            />
          </div>

          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView('month')}
              data-testid="cal-view-month"
              className={`rounded-lg px-3 py-1.5 ${
                view === 'month' ? 'bg-[#8B2635] text-white' : 'text-stone-600'
              }`}
            >
              월간
            </button>
            <button
              type="button"
              onClick={() => setView('week')}
              data-testid="cal-view-week"
              className={`rounded-lg px-3 py-1.5 ${
                view === 'week' ? 'bg-[#8B2635] text-white' : 'text-stone-600'
              }`}
            >
              주간
            </button>
            <button
              type="button"
              onClick={() => setView('day')}
              data-testid="cal-view-day"
              className={`rounded-lg px-3 py-1.5 ${view === 'day' ? 'bg-[#8B2635] text-white' : 'text-stone-600'}`}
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
              className="h-3.5 w-3.5 accent-[#8B2635]"
            />
            취소·만료 표시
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
              className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold hover:bg-stone-50"
            >
              오늘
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

      {calQuery.isLoading ? (
        <p className="py-12 text-center text-sm text-stone-400">캘린더 불러오는 중...</p>
      ) : view === 'month' ? (
        <div className="overflow-hidden rounded-2xl border border-[#E7E2DA] bg-white shadow-2xs">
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
            {monthCells.map((dateStr, idx) => {
              if (!dateStr) {
                return <div key={`blank-${idx}`} className="min-h-[108px] bg-stone-50/50" />;
              }
              const day = monthDayMap.get(dateStr);
              const isToday = dateStr === todayKst;
              const dayNum = Number(dateStr.slice(8, 10));
              const colIdx = idx % 7;

              return (
                <button
                  key={dateStr}
                  type="button"
                  data-testid={`cal-day-${dateStr}`}
                  onClick={() => setParams({ view: 'day', date: dateStr === todayKst ? null : dateStr })}
                  className={`flex min-h-[108px] flex-col justify-between p-2 text-left transition hover:bg-amber-50/40 ${
                    isToday ? 'bg-rose-50/40 ring-1 ring-inset ring-[#8B2635]/40' : 'bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday
                          ? 'bg-[#8B2635] text-white'
                          : colIdx === 5
                            ? 'text-blue-600'
                            : colIdx === 6
                              ? 'text-rose-600'
                              : 'text-stone-800'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {day && (
                      <span className="rounded-md bg-[#8B2635]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8B2635]">
                        {day.totalReservations}팀 · {day.totalPax}명
                      </span>
                    )}
                  </div>

                  {day && (
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-stone-600">
                      {day.byBranch.slice(0, 3).map((b) => (
                        <li key={b.branchId} className="flex items-center justify-between gap-1">
                          <span className="truncate">{b.branchNameKo.replace(/^왕비집\s*/, '')}</span>
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-stone-800">
                            {b.confirmedCount}
                          </span>
                        </li>
                      ))}
                      {day.byBranch.length > 3 && (
                        <li className="text-[10px] font-medium text-stone-400">
                          +{day.byBranch.length - 3}개 지점
                        </li>
                      )}
                    </ul>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : days.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E2DA] bg-white py-12 text-center text-sm text-stone-400">
          {view === 'day' ? '선택한 날짜에 예약이 없습니다.' : '선택한 주간에 예약이 없습니다.'}
        </div>
      ) : (
        <div className="space-y-3">
          {(days as unknown as WeekDayRow[]).map((day) => (
            <div
              key={day.date}
              className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4 shadow-2xs"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <h2 className="font-mono text-sm font-bold text-stone-900">{day.date}</h2>
                <span className="text-xs font-semibold text-stone-600">
                  {day.totalReservations}팀 · {day.totalPax}명
                </span>
              </div>
              <div className="space-y-2">
                {day.slots.map((slot) => (
                  <div key={slot.slotTime} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <div className="w-20 shrink-0 font-mono text-xs font-bold text-stone-600">
                      {slot.slotTime} ({slot.bookedTeams}/{slot.effectiveCapacity})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {slot.reservations.map((r) => {
                        const hl = highlightProps(highlights[r.id]);
                        return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => navigate(`/reservations/${r.id}`, { state: { background: location } })}
                          data-testid={`cal-chip-${r.reservationCode}`}
                          data-highlight={hl['data-highlight']}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition hover:opacity-85 ${
                            STATUS_BADGE_CLASSES[r.status] ?? 'bg-stone-100 text-stone-700'
                          } ${hl.className}`}
                        >
                          {r.guestName} ({r.pax}명) · {r.branchNameKo}
                        </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
