import { describe, expect, it } from 'vitest';
import { countryFlag, countryLabel, countrySlices, formatRate, presetRange, rangeError, rankCountries } from '../../src/features/analytics/analytics';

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
    expect(countryLabel('UNKNOWN')).toBe('미식별');
    expect(countryLabel('US')).toBe('미국');
  });

  it('country flags are emoji regional indicators; donut folds the tail into 기타', () => {
    expect(countryFlag('US')).toBe('🇺🇸');
    expect(countryFlag('KR')).toBe('🇰🇷');
    expect(countryFlag('UNKNOWN')).toBe('🌐');
    const rows = ['US', 'JP', 'CN', 'TW', 'SG', 'UNKNOWN', 'KR'].map((c, i) => ({
      countryCode: c,
      reservations: 10 - i,
      pax: 1,
      share: null,
      cancelledCount: 0,
      visitedCount: 0,
      cancelRate: null,
      visitedRate: null,
    }));
    const slices = countrySlices(rows);
    expect(slices.map((s) => s.code)).toEqual(['US', 'JP', 'CN', 'TW', 'SG', 'OTHER']);
    expect(slices.at(-1)!.count).toBe(5 + 4);
    expect(countrySlices(rows.slice(0, 2)).map((s) => s.code)).toEqual(['US', 'JP']);
  });

  it('country basis: rank and share by reservations (API share) or by 유효 예약 (visitedCount)', () => {
    const row = (countryCode: string, reservations: number, visitedCount: number) => ({
      countryCode,
      reservations,
      pax: 1,
      share: 0.1,
      cancelledCount: 0,
      visitedCount,
      cancelRate: null,
      visitedRate: null,
    });
    const rows = [row('US', 10, 2), row('JP', 3, 6), row('KR', 6, 2), row('TW', 1, 0)];
    expect(rankCountries(rows, 'reservations').map((r) => [r.countryCode, r.basisShare])).toEqual([
      ['US', 0.1],
      ['KR', 0.1],
      ['JP', 0.1],
      ['TW', 0.1],
    ]);
    // Ties on visitedCount → more reservations first; share = visitedCount / 10.
    expect(rankCountries(rows, 'visited').map((r) => [r.countryCode, r.basisShare])).toEqual([
      ['JP', 0.6],
      ['US', 0.2],
      ['KR', 0.2],
      ['TW', 0],
    ]);
    expect(rankCountries([row('US', 1, 0)], 'visited')[0]!.basisShare).toBeNull();
    // Donut skips zero counts on the visited basis.
    expect(countrySlices(rows, 5, 'visited').map((s) => [s.code, s.count])).toEqual([
      ['JP', 6],
      ['US', 2],
      ['KR', 2],
    ]);
  });
});
