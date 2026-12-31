import { describe, expect, it } from 'vitest';
import { defaultPeriod, monthRange, parsePeriod, periodLabel, periodOptions, periodRange, shiftPeriod, switchUnit, type Period } from '../../src/features/settlements/settlementPeriod';

const TODAY = '2026-08-15';
const month = (value: string): Period => ({ unit: 'month', value });
const half = (value: string): Period => ({ unit: 'half', value });
const year = (value: string): Period => ({ unit: 'year', value });

describe('settlement period', () => {
  it('ranges are the first and last day, leap February included', () => {
    expect(periodRange(month('2026-02'))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodRange(month('2028-02'))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange(month('2026-12'))).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange(half('2026-H1'))).toEqual({ from: '2026-01-01', to: '2026-06-30' });
    expect(periodRange(half('2026-H2'))).toEqual({ from: '2026-07-01', to: '2026-12-31' });
    expect(periodRange(year('2028'))).toEqual({ from: '2028-01-01', to: '2028-12-31' });
  });

  it('steps over year boundaries, not past the current period or before 2025', () => {
    expect(shiftPeriod(month('2026-01'), -1, TODAY)).toEqual(month('2025-12'));
    expect(shiftPeriod(month('2025-12'), 1, TODAY)).toEqual(month('2026-01'));
    expect(shiftPeriod(half('2026-H1'), -1, TODAY)).toEqual(half('2025-H2'));
    expect(shiftPeriod(half('2025-H2'), 1, TODAY)).toEqual(half('2026-H1'));
    expect(shiftPeriod(year('2026'), -1, TODAY)).toEqual(year('2025'));
    for (const p of [month('2026-08'), half('2026-H2'), year('2026')]) expect(shiftPeriod(p, 1, TODAY)).toBeNull();
    for (const p of [month('2025-01'), half('2025-H1'), year('2025')]) expect(shiftPeriod(p, -1, TODAY)).toBeNull();
  });

  it('switching unit: up to the containing period, down to the last part that is not in the future', () => {
    expect(switchUnit(month('2026-03'), 'half', TODAY)).toEqual(half('2026-H1'));
    expect(switchUnit(month('2025-09'), 'year', TODAY)).toEqual(year('2025'));
    expect(switchUnit(half('2025-H1'), 'month', TODAY)).toEqual(month('2025-06'));
    expect(switchUnit(half('2026-H2'), 'month', TODAY)).toEqual(month('2026-08'));
    expect(switchUnit(year('2025'), 'half', TODAY)).toEqual(half('2025-H2'));
    expect(switchUnit(year('2026'), 'half', '2026-03-01')).toEqual(half('2026-H1'));
    expect(switchUnit(year('2026'), 'month', TODAY)).toEqual(month('2026-08'));
  });

  it('invalid, future (except a month) and too old values are the previous month', () => {
    expect(parsePeriod('month', '2026-09', TODAY)).toEqual(month('2026-09')); // the month board links to it
    expect(parsePeriod('half', '2025-H2', TODAY)).toEqual(half('2025-H2'));
    expect(parsePeriod('month', '2026-08', TODAY)).toEqual(month('2026-08'));
    for (const [u, v] of [[null, null], ['month', null], ['week', '2026-08'], ['month', '2026-13'], ['month', '2026-H1'], ['half', '2026-H3'], ['year', '26'], ['year', '2027'], ['month', '2024-12']] as const) {
      expect(parsePeriod(u, v, TODAY)).toEqual(month('2026-07'));
    }
    expect(defaultPeriod('2027-01-01')).toEqual(month('2026-12'));
  });

  it('월 지정: first to last month, over year boundaries', () => {
    const range = (value: string): Period => ({ unit: 'range', value });
    expect(periodRange(range('2025-11~2026-02'))).toEqual({ from: '2025-11-01', to: '2026-02-28' });
    expect(periodLabel(range('2025-11~2026-02'))).toBe('2025년 11월 ~ 2026년 2월');
    expect(monthRange('2026-05', '2026-03')).toEqual(range('2026-05~2026-05'));
    expect(switchUnit(month('2026-07'), 'range', TODAY)).toEqual(range('2026-07~2026-07'));
    expect(switchUnit(month('2026-10'), 'range', TODAY)).toEqual(range('2026-08~2026-08'));
    expect(switchUnit(half('2026-H2'), 'range', TODAY)).toEqual(range('2026-07~2026-08'));
    expect(switchUnit(range('2025-11~2026-02'), 'month', TODAY)).toEqual(month('2026-02'));
    expect(switchUnit(range('2025-11~2026-02'), 'half', TODAY)).toEqual(half('2026-H1'));
    expect(shiftPeriod(range('2025-11~2026-02'), -1, TODAY)).toBeNull();
    expect(parsePeriod('range', '2025-11~2026-08', TODAY)).toEqual(range('2025-11~2026-08'));
    for (const v of ['2026-03~2026-02', '2026-01~2026-09', '2024-12~2026-01', '2026-01', '2026-01~2026-13']) expect(parsePeriod('range', v, TODAY)).toEqual(month('2026-07'));
  });

  it('picker choices and labels', () => {
    const months = periodOptions('month', TODAY);
    expect([months.length, months[0], months.at(-1)]).toEqual([20, month('2026-08'), month('2025-01')]);
    expect(periodOptions('half', '2026-06-30')).toEqual([half('2026-H1'), half('2025-H2'), half('2025-H1')]);
    expect(periodOptions('year', TODAY)).toEqual([year('2026'), year('2025')]);
    expect([month('2026-12'), half('2026-H2'), year('2026')].map(periodLabel)).toEqual(['2026년 12월', '2026년 하반기', '2026년']);
  });
});
