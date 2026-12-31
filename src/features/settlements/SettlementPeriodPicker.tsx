import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Select } from '../../components/ui/Select';
import { monthRange, periodLabel, periodOptions, shiftPeriod, switchUnit, type Period, type PeriodUnit } from './settlementPeriod';

const UNITS: Array<{ id: PeriodUnit; label: string }> = [
  { id: 'month', label: '월' },
  { id: 'half', label: '6개월' },
  { id: 'year', label: '연' },
  { id: 'range', label: '월 지정' },
];
const stepBtn =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 disabled:opacity-40';
const selectBox = 'h-9 rounded-lg border-stone-200 bg-white px-2.5';

/** 월 / 6개월 / 연 / 월 지정 switch, then ‹ period › or first ~ last month in a box of the same width, so nothing after it moves. */
export function SettlementPeriodPicker({ period, today, onChange }: { period: Period; today: string; onChange: (next: Period) => void }) {
  const prev = shiftPeriod(period, -1, today);
  const next = shiftPeriod(period, 1, today);
  const options = periodOptions(period.unit, today);
  if (!options.some((p) => p.value === period.value)) options.unshift(period); // a future month opened from the month board
  return (
    <>
      <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1 font-semibold">
        {UNITS.map((u) => (
          <button
            key={u.id}
            type="button"
            data-testid={`period-unit-${u.id}`}
            aria-pressed={period.unit === u.id}
            onClick={() => period.unit !== u.id && onChange(switchUnit(period, u.id, today))}
            className={`rounded-lg px-3 py-1.5 ${period.unit === u.id ? 'bg-(--select-bg) text-(--select-fg)' : 'text-stone-600'}`}
          >
            {u.label}
          </button>
        ))}
      </div>
      <div role="group" aria-label={`조회 기간 ${periodLabel(period)}`} data-testid="period-picker" className="inline-flex w-66 items-center gap-1.5">
        {period.unit === 'range' ? (
          <MonthRange value={period.value} today={today} onChange={onChange} />
        ) : (
          <>
            <button type="button" aria-label="이전 기간" disabled={!prev} onClick={() => prev && onChange(prev)} data-testid="period-prev" className={stepBtn}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <Select
              aria-label="기간"
              data-testid="period-select"
              value={period.value}
              onChange={(value) => onChange({ unit: period.unit, value })}
              options={options.map((p) => ({ value: p.value, label: periodLabel(p) }))}
              className={`w-44 ${selectBox}`}
            />
            <button type="button" aria-label="다음 기간" disabled={!next} onClick={() => next && onChange(next)} data-testid="period-next" className={stepBtn}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </>
  );
}

function MonthRange({ value, today, onChange }: { value: string; today: string; onChange: (next: Period) => void }) {
  const [from, to] = value.split('~') as [string, string];
  const months = periodOptions('month', today).map((p) => ({ value: p.value, label: periodLabel(p) }));
  return (
    <>
      <Select aria-label="시작 월" data-testid="period-from" value={from} onChange={(v) => onChange(monthRange(v, to))} options={months} className={`w-30 ${selectBox}`} />
      <span aria-hidden="true" className="text-stone-500">~</span>
      <Select aria-label="종료 월" data-testid="period-to" value={to} onChange={(v) => onChange(monthRange(from, v))} options={months.filter((m) => m.value >= from)} className={`w-30 ${selectBox}`} />
    </>
  );
}
