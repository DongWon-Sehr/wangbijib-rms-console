import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatApiError } from '../../api/client';
import {
  useAdminCalendar,
  useBranches,
  useEffectiveSlotsByBranch,
  type AdminMe,
  type EffectiveBranchDay,
} from '../../api/queries';
import { useUnsavedChangesGuard } from '../../components/ui/useUnsavedChangesGuard';
import { BranchMultiSelect } from '../../components/ui/BranchMultiSelect';
import {
  addDaysYmd,
  getMonthRange,
  getTodayKst,
  shiftMonth,
  STATUS_BADGE_CLASSES,
} from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { highlightProps, useRowHighlights, type ChangeType } from '../notifications/rowHighlight';
import { OverrideDialog } from '../settings/SlotsTab';
import type { SlotOverride } from '../settings/slots';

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
    hasSlotOverride?: boolean;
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
    // Spec default hides cancelled; the toggle adds them. Unpaid holds are never returned to staff.
    status: showCancelled ? 'CONFIRMED,NO_SHOW,CANCELLED' : 'CONFIRMED,NO_SHOW',
  });

  const days = calQuery.data?.days ?? [];
  const highlights = useRowHighlights();

  // Day view: branch columns with effective capacity (console-spec 4.3) + quick override dialog.
  const dayBranches = useMemo(
    () => (selectedBranchIds.length ? permittedBranches.filter((b) => selectedBranchIds.includes(b.id)) : permittedBranches),
    [permittedBranches, selectedBranchIds],
  );
  const effectiveQ = useEffectiveSlotsByBranch(
    dayBranches.map((b) => b.id),
    anchorDate,
    view === 'day',
  );
  const [ovTarget, setOvTarget] = useState<{ branchId: string; slotTime: string; current?: SlotOverride } | null>(null);
  const [ovDirty, setOvDirty] = useState(false);
  useUnsavedChangesGuard(ovTarget !== null && ovDirty);
  const [notice, setNotice] = useState<{ msg: string | null; err: string | null } | null>(null);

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
                  className={`flex min-h-[108px] flex-col justify-start p-2 text-left transition hover:bg-amber-50/40 ${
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
                    {day && day.totalReservations > 0 && (
                      <span className="rounded-md bg-[#8B2635]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8B2635]">
                        {day.totalReservations}팀 · {day.totalPax}명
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
      ) : view === 'day' ? (
        <DayBranchGrid
          day={(days as unknown as WeekDayRow[])[0]}
          branches={dayBranches}
          effective={effectiveQ.data ?? []}
          highlights={highlights}
          canEdit={(id) => can.isManagerOrAbove && can.canAccessBranch(id)}
          onChip={(id) => navigate(`/reservations/${id}`, { state: { background: location } })}
          onCell={setOvTarget}
        />
      ) : days.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E2DA] bg-white py-12 text-center text-sm text-stone-400">
          선택한 주간에 예약이 없습니다.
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

      {notice && (notice.msg || notice.err) && (
        <div
          role={notice.err ? 'alert' : 'status'}
          data-testid="calendar-notice"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            notice.err ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.err ?? notice.msg}
        </div>
      )}

      {ovTarget && (
        <OverrideDialog
          branchId={ovTarget.branchId}
          date={anchorDate}
          allTimes={(effectiveQ.data ?? []).find((r) => r.branchId === ovTarget.branchId)?.slots.map((s) => s.slotTime) ?? []}
          slotTime={ovTarget.slotTime}
          current={ovTarget.current}
          onClose={() => {
            setOvTarget(null);
            setOvDirty(false);
          }}
          onResult={(msg, err) => setNotice({ msg, err })}
          onDirtyChange={setOvDirty}
        />
      )}
    </section>
  );
}

/** api returns every branch per day (console-spec 4.3); the cell lists only branches with reservations. */
const bookedBranches = (day: MonthDayRow) => day.byBranch.filter((b) => b.totalPax > 0);

/** Month cell badges: occupancy, group deposits, date overrides, closed day (console-spec 4.3). */
function MonthBadges({ day }: { day: MonthDayRow }) {
  const booked = day.byBranch.reduce((n, b) => n + (b.bookedTeams ?? 0), 0);
  const capacity = day.byBranch.reduce((n, b) => n + (b.slotCapacity ?? 0), 0);
  const deposits = day.byBranch.reduce((n, b) => n + (b.authorizedDepositCount ?? 0), 0);
  const override = day.byBranch.some((b) => b.hasSlotOverride);
  // Effective capacity 0 across all branches = closed (operating hours, holiday or full-day override).
  const closed = day.byBranch.length > 0 && capacity === 0 && booked === 0;
  if (!capacity && !deposits && !override && !closed) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold" data-testid={`cal-badges-${day.date}`}>
      {closed && <span className="rounded bg-stone-100 px-1 text-stone-500">휴무</span>}
      {capacity > 0 && (
        <span className={`rounded px-1 ${booked >= capacity ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          점유 {booked}/{capacity}
        </span>
      )}
      {deposits > 0 && <span className="rounded bg-blue-50 px-1 text-blue-700">보증금 {deposits}</span>}
      {override && <span className="rounded bg-amber-100 px-1 text-amber-800">날짜 지정</span>}
    </div>
  );
}

/** Day view: rows = slot times (union), columns = branches; cell = booked/capacity + reservation chips. */
function DayBranchGrid({
  day,
  branches,
  effective,
  highlights,
  canEdit,
  onChip,
  onCell,
}: {
  day: WeekDayRow | undefined;
  branches: Array<{ id: string; nameI18n: { ko: string } }>;
  effective: EffectiveBranchDay[];
  highlights: Readonly<Record<string, ChangeType>>;
  canEdit: (branchId: string) => boolean;
  onChip: (reservationId: string) => void;
  onCell: (target: { branchId: string; slotTime: string; current?: SlotOverride }) => void;
}) {
  const chips = (day?.slots ?? []).flatMap((s) => s.reservations.map((r) => ({ ...r, slotTime: s.slotTime })));
  const times = [
    ...new Set([...effective.flatMap((r) => r.slots.map((s) => s.slotTime)), ...chips.map((c) => c.slotTime)]),
  ].sort();
  const cellOf = (branchId: string, t: string) =>
    effective.find((r) => r.branchId === branchId)?.slots.find((s) => s.slotTime === t);
  if (!times.length) {
    return (
      <div className="rounded-2xl border border-[#E7E2DA] bg-white py-12 text-center text-sm text-stone-400">
        선택한 날짜에 예약이 없습니다.
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E7E2DA] bg-white p-3 shadow-2xs" data-testid="cal-day-grid">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-stone-200 text-stone-500">
          <tr>
            <th className="sticky left-0 z-10 bg-white py-2 pr-3 font-semibold">
              {day ? `${day.totalReservations}팀 · ${day.totalPax}명` : ''}
            </th>
            {branches.map((b) => (
              <th key={b.id} className="min-w-[140px] whitespace-nowrap px-2 py-2 font-semibold">
                {b.nameI18n.ko.replace(/^왕비집\s*/, '')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {times.map((t) => (
            <tr key={t} className={`align-top ${t.endsWith(':00') ? 'border-t-2 border-stone-200' : 'border-t border-stone-100'}`}>
              <td className="sticky left-0 z-10 bg-white py-1.5 pr-3 font-mono font-bold text-stone-700">{t}</td>
              {branches.map((b) => {
                const c = cellOf(b.id, t);
                const cellChips = chips.filter((r) => r.slotTime === t && r.branchId === b.id);
                const closed = c?.source === 'OPERATING_HOURS';
                const full = c ? c.effectiveCapacity === 0 || c.bookedTeams >= c.effectiveCapacity : false;
                const tone = !c
                  ? 'text-stone-300'
                  : closed
                    ? 'bg-stone-100 text-stone-400'
                    : full
                      ? 'bg-red-50 text-red-700'
                      : 'bg-emerald-50 text-emerald-700';
                const label = c ? (
                  <>
                    {closed ? '영업 외' : `${c.bookedTeams} / ${c.effectiveCapacity}팀`}
                    {c.source === 'OVERRIDE' && (
                      <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-500" aria-label="날짜 지정" />
                    )}
                  </>
                ) : (
                  '—'
                );
                const testId = `day-cell-${b.id}-${t}`;
                return (
                  <td key={b.id} className="px-2 py-1.5">
                    {c && !closed && canEdit(b.id) ? (
                      <button
                        type="button"
                        data-testid={testId}
                        title="날짜 지정 오버라이드 수정"
                        onClick={() =>
                          onCell({
                            branchId: b.id,
                            slotTime: t,
                            current:
                              c.source === 'OVERRIDE'
                                ? { overrideDate: day?.date ?? '', slotTime: t, capacity: c.effectiveCapacity, reason: c.reason ?? null }
                                : undefined,
                          })
                        }
                        className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold hover:ring-1 hover:ring-stone-300 ${tone}`}
                      >
                        {label}
                      </button>
                    ) : (
                      <span data-testid={testId} className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${tone}`}>
                        {label}
                      </span>
                    )}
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
                              STATUS_BADGE_CLASSES[r.status] ?? 'bg-stone-100 text-stone-700'
                            } ${hl.className}`}
                          >
                            {r.guestName} ({r.pax}명)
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
        셀 = 점유(확정 + 결제 진행 중 임시 점유)/적용 정원 · 주황 점 = 날짜 지정 오버라이드. 정원을 눌러 그 지점·시간대의 오버라이드를 수정합니다.
      </p>
    </div>
  );
}

