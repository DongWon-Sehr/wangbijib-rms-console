import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useBranches, type AdminMe } from '../../api/queries';
import {
  BranchMultiSelect,
  NONE_SELECTED,
  selectionFromParam,
  selectionToParam,
} from '../../components/ui/BranchMultiSelect';
import { DateInput } from '../../components/ui/DateInput';
import { getTodayKst } from '../../utils/kst';
import { useCan } from '../auth/useCan';
import { presetRange, rangeError, type Preset } from './analytics';

const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: '7d', label: '최근 7일' },
  { id: '30d', label: '최근 30일' },
  { id: 'month', label: '이번 달' },
  { id: 'custom', label: '직접 지정' },
];

export const card = 'rounded-2xl border border-(--separator) bg-white p-4';

/** Period and branch filters of 통계 and 정산: `?preset=7d|30d|month|custom&dateFrom=&dateTo=&branchIds=` (URL is the single source of truth). */
export function useStatsFilters(me: AdminMe) {
  const can = useCan(me);
  const branchesQuery = useBranches();
  const [params, setSearchParams] = useSearchParams();
  const rawPreset = params.get('preset');
  const preset: Preset = rawPreset === '7d' || rawPreset === 'month' || rawPreset === 'custom' ? rawPreset : '30d';
  const { dateFrom, dateTo } =
    preset === 'custom'
      ? { dateFrom: params.get('dateFrom') ?? '', dateTo: params.get('dateTo') ?? '' }
      : presetRange(preset, getTodayKst());
  const branchParam = params.get('branchIds') ?? '';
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
  const permittedBranches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => can.canAccessBranch(b.id)),
    [branchesQuery.data, can],
  );
  return {
    params,
    setParams,
    preset,
    dateFrom,
    dateTo,
    branchParam,
    noneSelected: branchParam === NONE_SELECTED,
    permittedBranches,
    invalid: rangeError(dateFrom, dateTo),
  };
}

/** Title (정산 has its own above) and filter bar card; `period` replaces the presets and dates, `children` sit between them and the branch filter, `note` below the bar. */
export function StatsFilterBar({
  title,
  filters,
  period,
  children,
  note,
}: {
  title?: ReactNode;
  filters: ReturnType<typeof useStatsFilters>;
  period?: ReactNode;
  children?: ReactNode;
  note?: string;
}) {
  const { preset, dateFrom, dateTo, branchParam, permittedBranches, setParams } = filters;
  return (
    <div className={`${card} space-y-3`}>
      {title && (
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-stone-500" />
          <h1 className="text-base font-bold text-stone-900">{title}</h1>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {period ?? (
          <>
            <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 font-semibold">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`analytics-preset-${p.id}`}
                  aria-pressed={preset === p.id}
                  onClick={() =>
                    setParams(
                      p.id === 'custom'
                        ? { preset: 'custom', dateFrom, dateTo }
                        : { preset: p.id === '30d' ? null : p.id, dateFrom: null, dateTo: null },
                    )
                  }
                  className={`rounded-lg px-3 py-1.5 ${preset === p.id ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <DateInput
              aria-label="시작 날짜"
              data-testid="analytics-date-from"
              value={dateFrom}
              onChange={(e) => setParams({ preset: 'custom', dateFrom: e.target.value, dateTo })}
              className="h-9 rounded-lg border border-stone-200 px-2.5"
            />
            <span className="text-stone-400">~</span>
            <DateInput
              aria-label="종료 날짜"
              data-testid="analytics-date-to"
              value={dateTo}
              onChange={(e) => setParams({ preset: 'custom', dateFrom, dateTo: e.target.value })}
              className="h-9 rounded-lg border border-stone-200 px-2.5"
            />
          </>
        )}
        {children}
        <div className="w-48">
          <BranchMultiSelect
            branches={permittedBranches}
            selectedIds={selectionFromParam(branchParam, permittedBranches.map((b) => ({ value: b.id, label: '' })))}
            onChange={(next) => setParams({ branchIds: selectionToParam(next, permittedBranches.length) })}
          />
        </div>
      </div>
      {note && <p className="text-xs text-stone-500">{note}</p>}
    </div>
  );
}

/** `leftCols`: how many leading columns are text (left-aligned); the rest are numbers.
 *  `centered`: headers centered with even, tighter padding, as in 예약 목록, except the `numeric` columns (by index), whose header
 *  sits at the right like their amounts; the cells bring their own.
 *  `groups`: a row above the header naming neighbouring columns together, `[label, how many]` from the left ('' = none).
 *  `stickyHead`: the header row stays under the top bar (`md` and wider) while the table is on screen. The sideways scroll wrapper would catch
 *  `sticky`, so a copy of the header sits outside it, over the real one, with the same column widths and sideways position. */
export function Table({
  head,
  children,
  testId,
  leftCols = 1,
  centered = false,
  numeric = [],
  groups,
  stickyHead = false,
}: {
  head: string[];
  children: ReactNode;
  testId: string;
  leftCols?: number;
  centered?: boolean;
  numeric?: number[];
  groups?: [label: string, cols: number][];
  stickyHead?: boolean;
}) {
  const headRef = useRef<HTMLTableSectionElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ height: number; widths: number[] } | null>(null);
  const headKey = head.join();
  useLayoutEffect(() => {
    const thead = headRef.current;
    if (!stickyHead || !thead) return;
    const ths = [...thead.querySelectorAll('tr:last-child th')];
    // Computed sizes keep the fractions and ignore the page's opening motion; 'auto' while hidden → 0.
    const px = (el: Element, side: 'width' | 'height') => parseFloat(getComputedStyle(el)[side]) || 0;
    const update = () => setSize({ height: px(thead, 'height'), widths: ths.map((th) => px(th, 'width')) });
    update();
    const ro = new ResizeObserver(update);
    ths.forEach((th) => ro.observe(th));
    return () => ro.disconnect();
  }, [stickyHead, headKey]);

  const headRow = (widths?: number[]) => (
    <>
      {groups && (
        <tr>
          {groups.map(([label, cols], i) => (
            <th key={i} colSpan={cols} className="px-[3px] pt-1 text-center">
              {label && <span className="block border-b border-stone-200 pb-1">{label}</span>}
            </th>
          ))}
        </tr>
      )}
      <tr>
        {head.map((h, i) => (
          <th key={i} style={widths && { width: widths[i] }} className={`whitespace-pre py-2 ${centered ? `px-[3px] align-middle ${numeric.includes(i) ? 'text-right' : 'text-center'}` : `pr-2 align-bottom last:pr-0 ${i >= leftCols ? 'text-right' : ''}`}`}>
            {h}
          </th>
        ))}
      </tr>
    </>
  );
  const headClass = 'border-b border-stone-200 text-stone-500';
  const table = (
    <div
      className="overflow-x-auto"
      style={size ? { marginTop: -size.height } : undefined}
      onScroll={(e) => {
        if (copyRef.current) copyRef.current.scrollLeft = e.currentTarget.scrollLeft;
      }}
    >
      <table className="w-full text-left text-xs" data-testid={testId}>
        <thead ref={headRef} className={headClass}>
          {headRow()}
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
    </div>
  );
  if (!stickyHead) return table;
  return (
    <div>
      {size && (
        <div
          ref={copyRef}
          aria-hidden
          data-testid={`${testId}-head`}
          style={{ height: size.height }}
          className="sticky top-[60px] z-10 overflow-hidden bg-white"
        >
          <table className="table-fixed text-left text-xs" style={{ width: size.widths.reduce((a, b) => a + b, 0), height: size.height }}>
            {/* The first row would set the widths of a fixed table, and with `groups` it spans columns. */}
            <colgroup>
              {size.widths.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead className={headClass}>{headRow(size.widths)}</thead>
          </table>
        </div>
      )}
      {table}
    </div>
  );
}
