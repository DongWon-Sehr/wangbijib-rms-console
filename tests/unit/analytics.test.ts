import { describe, expect, it } from 'vitest';
import { countryLabel, formatRate, presetRange, rangeError } from '../../src/features/analytics/analytics';

describe('analytics helpers', () => {
  it('presets are inclusive ranges ending today', () => {
    expect(presetRange('7d', '2026-12-05')).toEqual({ dateFrom: '2026-11-29', dateTo: '2026-12-05' });
    expect(presetRange('30d', '2026-12-05')).toEqual({ dateFrom: '2026-11-06', dateTo: '2026-12-05' });
    expect(presetRange('month', '2026-12-05')).toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-05' });
  });

  it('range guard mirrors the API 366-day limit', () => {
    expect(rangeError('2026-01-01', '2027-01-01')).toBeNull(); // 366 days inclusive
    expect(rangeError('2026-01-01', '2027-01-02')).toBe('조회 기간은 최대 366일입니다.');
    expect(rangeError('2026-12-10', '2026-12-01')).toBe('시작일이 종료일보다 늦습니다.');
    expect(rangeError('', '2026-12-01')).toBe('조회 기간을 입력해 주세요.');
  });

  it('formats rates and countries', () => {
    expect(formatRate(0.591)).toBe('59.1%');
    expect(formatRate(0)).toBe('0.0%');
    expect(formatRate(null)).toBe('—');
    expect(countryLabel('UNKNOWN')).toBe('미식별 (UNKNOWN)');
    expect(countryLabel('US')).toBe('미국');
  });
});
