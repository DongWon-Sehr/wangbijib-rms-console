import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BanknotesIcon } from '../../components/ui/BanknotesIcon';
import { apiJson } from '../settings/api';
import { card } from '../analytics/StatsFilters';
import { FIRST_YEAR, monthRange, periodRange, type Period } from './settlementPeriod';
import { monthStatus, STATUS_STYLE, type SettlementMonth, type SettlementMonths } from './statements';

const FOLD_KEY = 'console-settlement-board-folded';
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const grid = 'grid select-none flex-1 grid-cols-4 gap-1.5 @lg:grid-cols-6 @4xl:grid-cols-12';

/** Under the settlements key, so linking, 확정 and 완료 refetch it with the page. */
export const useSettlementMonths = (enabled = true) =>
  useQuery({ queryKey: ['admin', 'settlements', 'months'], queryFn: () => apiJson<SettlementMonths>('/admin/settlements/months'), enabled });

/** Title card of 정산: the state of every month over all branches (the branch filter does not apply), each cell a link to its month;
 *  dragging over several cells opens them as 월 지정 (by keyboard: the two month selects below).
 *  Every year shows until the answer is in, then the finished ones before last year fold. */
export function MonthBoard({ period, today, params, isAdmin }: { period: Period; today: string; params: URLSearchParams; isAdmin: boolean }) {
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === '1');
  const [showOlder, setShowOlder] = useState(false);
  const q = useSettlementMonths();
  const months = q.data?.months;
  const byMonth = new Map(months?.map((m) => [m.month, m]));
  const current = today.slice(0, 7);
  const navigate = useNavigate();
  /** First and latest cell of a drag, in the order they were touched. */
  const [drag, setDrag] = useState<[string, string] | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  /** Months that have not come yet cannot be part of a period. */
  const dragged = ([a, b]: [string, string]) => (a < b ? monthRange(a, b < current ? b : current) : monthRange(b, a < current ? a : current));
  const shown = periodRange(drag && drag[0] !== drag[1] ? dragged(drag) : period);

  function startDrag(e: PointerEvent, start: string) {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let end = start;
    const over = (ev: Event) => {
      const month = (ev.target as Element).closest?.<HTMLElement>('[data-month]')?.dataset.month;
      if (month && month !== end) setDrag([start, (end = month)]);
    };
    const stop = () => {
      window.removeEventListener('pointerover', over);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      stopDrag.current = null;
      setDrag(null);
    };
    // Released on the cell it started from, it is a click: the link opens that month.
    const up = () => {
      stop();
      if (end === start || (start > current && end > current)) return;
      const to = new URLSearchParams(params);
      to.set('unit', 'range');
      to.set('period', dragged([start, end]).value);
      navigate(`/settlements?${to}`);
    };
    stopDrag.current = stop;
    window.addEventListener('pointerover', over);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
  }

  const lastYear = Math.max(Number(today.slice(0, 4)), Number(months?.at(-1)?.month.slice(0, 4) ?? 0));
  const years = Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => lastYear - i);
  /** A year with a month still short of 완료 never folds. */
  const open = new Set(months?.filter((m) => m.unconfirmed > 0 || m.confirmed > 0 || (isAdmin && m.unmapped)).map((m) => Number(m.month.slice(0, 4))));
  const recent = years.filter((y) => !months || y >= lastYear - 1 || open.has(y));
  const unmappedTotal = isAdmin ? (q.data?.unmappedTotal ?? 0) : 0;

  function toggleFold() {
    localStorage.setItem(FOLD_KEY, folded ? '0' : '1');
    setFolded(!folded);
  }

  const cell = (year: number, mm: string) => {
    const month = `${year}-${mm}`;
    const m: SettlementMonth | undefined = byMonth.get(month);
    const lines = months ? monthStatus(m, month, current, isAdmin) : [];
    const status = lines[0]?.status ?? 'none';
    const to = new URLSearchParams(params);
    to.set('unit', 'month');
    to.set('period', month);
    const props = {
      'data-testid': `settlement-month-${month}`,
      'data-month': month,
      draggable: false, // the browser would drag the link itself
      onPointerDown: (e: PointerEvent) => startDrag(e, month),
      'aria-current': month >= shown.from.slice(0, 7) && month <= shown.to.slice(0, 7) ? ('true' as const) : undefined,
      title: months && month === current ? '당월 정산은 월 마감 후 확정할 수 있습니다' : undefined,
      className: `block h-20 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-[11px] leading-4 aria-[current]:ring-2 aria-[current]:ring-(--select-fg) ${STATUS_STYLE[status].bg}`,
    };
    const body = (
      <>
        <span className={`block text-xs font-semibold ${status === 'none' ? STATUS_STYLE.none.text : 'text-stone-900'}`}>
          <span className="sr-only">{year}년 </span>
          {Number(mm)}월
        </span>
        {lines.map((l) => (
          <span key={l.status} className={`block font-semibold ${STATUS_STYLE[l.status].text}`}> {l.text}</span>
        ))}
        {m && <span className="block text-stone-600"> 결제 {m.payments.toLocaleString('en-US')}건</span>}
      </>
    );
    return <li key={mm}>{month > current && !m ? <span {...props}>{body}</span> : <Link to={`/settlements?${to}`} {...props}>{body}</Link>}</li>;
  };

  return (
    <div className={`${card} @container`} data-testid="settlement-board">
      <div className="flex h-8 items-center gap-2">
        <BanknotesIcon className="h-5 w-5 text-stone-500" />
        <h1 className="text-base font-bold text-stone-900">정산</h1>
        {unmappedTotal > 0 && (
          <span data-testid="unmapped-total" className="inline-flex items-center gap-1 rounded-full bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white">
            <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
            미연결 {unmappedTotal.toLocaleString('en-US')}건
          </span>
        )}
        <span className="text-xs text-stone-500">{isAdmin ? '전체' : '담당'} 지점 기준{!folded && ' · 드래그하여 여러 달 선택'}</span>
        {q.isError && (
          <span role="alert" data-testid="settlement-board-error" className="text-xs text-rose-700">
            월별 정산 상태를 불러오지 못했습니다.{' '}
            <button type="button" onClick={() => void q.refetch()} className="font-semibold underline underline-offset-2">
              다시 시도
            </button>
          </span>
        )}
        <button
          type="button"
          aria-expanded={!folded}
          onClick={toggleFold}
          data-testid="settlement-board-fold"
          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-(--fill-3) px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-(--fill-2)"
        >
          {folded ? '펼치기' : '접기'}
          {folded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>
      {!folded && (
        <div className="mt-3 space-y-2" aria-busy={q.isLoading}>
          {(showOlder ? years : recent).map((year) => (
            <div key={year} className="flex items-center gap-2" data-testid={`settlement-year-${year}`}>
              <span className="w-12 shrink-0 text-xs font-semibold text-stone-700">{year}년</span>
              <ul className={grid} aria-label={`${year}년 월별 정산 상태`}>{MONTHS.map((mm) => cell(year, mm))}</ul>
            </div>
          ))}
          <p className="text-[11px] text-stone-500">결제는 실제 결제된 예약금 건수입니다. 결제가 있어도 정산할 금액이 없으면 없음으로 표시합니다.</p>
          {recent.length < years.length && (
            <button
              type="button"
              aria-expanded={showOlder}
              onClick={() => setShowOlder(!showOlder)}
              data-testid="settlement-board-older"
              className="text-xs font-semibold text-stone-600 underline-offset-2 hover:underline"
            >
              이전 연도{showOlder ? ' 접기' : ' 보기'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
