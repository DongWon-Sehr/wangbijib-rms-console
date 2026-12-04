import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatApiError } from '../../api/client';
import { useAdminCalendar, useBranches, type AdminMe } from '../../api/queries';
import {
  addDaysYmd,
  getMonthRange,
  getTodayKst,
  shiftMonth,
  STATUS_BADGE_CLASSES,
} from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { ReservationDrawer } from '../reservations/ReservationDrawer';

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

export function CalendarPage({ me }: { me: AdminMe }) {
  const can = useCan(me);
  const branchesQuery = useBranches();
  const [view, setView] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState(() => getTodayKst());
  const [branchId, setBranchId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );

  const range = useMemo(() => {
    if (view === 'month') return getMonthRange(anchorDate);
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
    ...(branchId ? { branchId } : {}),
  });

  const days = calQuery.data?.days ?? [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-stone-900">예약 캘린더</h1>
          <span className="rounded-full bg-stone-200/70 px-3 py-0.5 text-xs font-semibold text-stone-700">
            {range.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            aria-label="캘린더 지점 필터"
            className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs"
          >
            <option value="">전체 권한 지점</option>
            {permittedBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nameI18n.ko}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 text-xs font-semibold">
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
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="이전 기간"
              onClick={() =>
                setAnchorDate((d) => (view === 'month' ? shiftMonth(d, -1) : addDaysYmd(d, -7)))
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white hover:bg-stone-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(getTodayKst())}
              className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold hover:bg-stone-50"
            >
              오늘
            </button>
            <button
              type="button"
              aria-label="다음 기간"
              onClick={() =>
                setAnchorDate((d) => (view === 'month' ? shiftMonth(d, 1) : addDaysYmd(d, 7)))
              }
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
      ) : days.length === 0 ? (
        <div className="rounded-2xl border border-[#E7E2DA] bg-white py-12 text-center text-sm text-stone-400">
          선택한 기간에 예약이 없습니다.
        </div>
      ) : view === 'month' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(days as unknown as MonthDayRow[]).map((day) => (
            <div
              key={day.date}
              data-testid={`cal-day-${day.date}`}
              className="space-y-2 rounded-2xl border border-[#E7E2DA] bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(day.date);
                    setView('week');
                  }}
                  className="font-mono text-sm font-bold text-[#8B2635] hover:underline"
                >
                  {day.date}
                </button>
                <span className="text-xs font-semibold text-stone-700">
                  {day.totalReservations}팀 · {day.totalPax}명
                </span>
              </div>
              <ul className="space-y-1 text-xs text-stone-600">
                {day.byBranch.map((b) => (
                  <li key={b.branchId} className="flex justify-between">
                    <span className="truncate">{b.branchNameKo}</span>
                    <span className="font-mono font-medium">
                      {b.confirmedCount}팀 ({b.totalPax}명)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {(days as unknown as WeekDayRow[]).map((day) => (
            <div
              key={day.date}
              className="space-y-3 rounded-2xl border border-[#E7E2DA] bg-white p-4"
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
                      {slot.reservations.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedId(r.id)}
                          data-testid={`cal-chip-${r.reservationCode}`}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition hover:opacity-85 ${
                            STATUS_BADGE_CLASSES[r.status] ?? 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {r.guestName} ({r.pax}명) · {r.branchNameKo}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <ReservationDrawer
        reservationId={selectedId}
        me={me}
        branches={permittedBranches}
        onClose={() => setSelectedId(null)}
        onSelectReservation={(id) => setSelectedId(id)}
      />
    </section>
  );
}
