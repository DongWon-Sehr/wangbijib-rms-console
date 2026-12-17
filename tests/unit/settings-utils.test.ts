import { describe, expect, it } from 'vitest';
import { normalizeHours, validateHours, type OperatingHour } from '../../src/features/settings/operatingHours';
import { bookedInSelection, datesBetween, isTenMinuteSlot, pivotSlots, presetSlotTimes } from '../../src/features/settings/slots';
import { fieldsChangedFromDefaults, i18nFromForm } from '../../src/features/settings/branches';
import { changeEntries, formatValue } from '../../src/features/logs/changes';
import { toKstDateTime } from '../../src/utils/kst';

const day = (d: number, patch: Partial<OperatingHour> = {}): OperatingHour => ({
  dayOfWeek: d,
  isClosed: false,
  openTime: '11:00',
  closeTime: '22:00',
  breakStartTime: null,
  breakEndTime: null,
  ...patch,
});

describe('operating hours', () => {
  it('normalizes to 7 rows keeping server rows', () => {
    const rows = normalizeHours([day(3, { isClosed: true })]);
    expect(rows).toHaveLength(7);
    expect(rows.map((r) => r.dayOfWeek)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rows[3]!.isClosed).toBe(true);
  });

  it('validates open/close and break window per console-spec 4.4', () => {
    const ok = normalizeHours([]);
    expect(validateHours(ok)).toBeNull();
    expect(validateHours(ok.map((r) => (r.dayOfWeek === 1 ? { ...r, openTime: '22:00', closeTime: '11:00' } : r)))).toMatch(/월요일/);
    expect(validateHours(ok.map((r) => (r.dayOfWeek === 2 ? { ...r, breakStartTime: '15:00' } : r)))).toMatch(/모두/);
    expect(
      validateHours(ok.map((r) => (r.dayOfWeek === 2 ? { ...r, breakStartTime: '15:00', breakEndTime: '23:00' } : r))),
    ).toMatch(/영업시간 안/);
    expect(
      validateHours(ok.map((r) => (r.dayOfWeek === 2 ? { ...r, breakStartTime: '15:00', breakEndTime: '22:00' } : r))),
    ).toBeNull();
    // closed days are not validated
    expect(validateHours(ok.map((r) => ({ ...r, isClosed: true, openTime: '23:00', closeTime: '01:00' })))).toBeNull();
  });
});

describe('slot helpers', () => {
  it('enumerates inclusive date ranges up to 31 days', () => {
    expect(datesBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(datesBetween('2026-12-02', '2026-12-01')).toBeNull();
    expect(datesBetween('2026-12-01', '2026-12-31')).toHaveLength(31);
    expect(datesBetween('2026-12-01', '2027-01-01')).toBeNull();
  });

  it('accepts only 10-minute slot times', () => {
    expect(isTenMinuteSlot('11:30')).toBe(true);
    expect(isTenMinuteSlot('11:35')).toBe(false);
    expect(isTenMinuteSlot('24:00')).toBe(false);
  });

  it('splits presets at 17:00', () => {
    const times = ['11:30', '16:50', '17:00', '21:00'];
    expect(presetSlotTimes(times, 'lunch')).toEqual(['11:30', '16:50']);
    expect(presetSlotTimes(times, 'afternoon')).toEqual(['17:00', '21:00']);
    expect(presetSlotTimes(times, 'all')).toEqual(times);
  });
});

describe('activity log changes', () => {
  it('maps before/after pairs and drops sensitive keys', () => {
    expect(
      changeEntries({
        pax: { before: 4, after: 6 },
        manageToken: { before: 'a', after: 'b' },
        Authorization: 'x',
        notes: 'plain',
      }),
    ).toEqual([
      { field: 'pax', before: 4, after: 6 },
      { field: 'notes', before: null, after: 'plain' },
    ]);
    expect(changeEntries(null)).toEqual([]);
    expect(changeEntries([1])).toEqual([]);
    expect(formatValue({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(formatValue(null)).toBe('-');
  });

  it('formats timestamps in KST', () => {
    expect(toKstDateTime('2026-12-24T15:30:05.000Z')).toBe('2026-12-25 00:30:05');
  });
});

describe('slot close warning and pivot', () => {
  const slot = (slotTime: string, bookedTeams: number) => ({ slotTime, bookedTeams, effectiveCapacity: 1, source: 'DEFAULT' as const });
  const rows = [
    { branchId: 'a', date: '2026-12-24', slots: [slot('18:00', 1), slot('18:10', 0), slot('12:00', 2)] },
    { branchId: 'a', date: '2026-12-25', slots: [slot('18:00', 1)] },
    { branchId: 'b', date: '2026-12-24', slots: [slot('18:00', 3), slot('11:30', 0)] },
  ];

  it('counts booked teams only in the selected branch, dates and times', () => {
    expect(bookedInSelection(rows, 'a', ['2026-12-24', '2026-12-25'], ['18:00', '18:10'])).toEqual([
      { date: '2026-12-24', slotTime: '18:00', bookedTeams: 1 },
      { date: '2026-12-25', slotTime: '18:00', bookedTeams: 1 },
    ]);
    expect(bookedInSelection(rows, 'a', ['2026-12-26'], ['18:00'])).toEqual([]);
  });

  it('pivots the union of slot times across branches', () => {
    const p = pivotSlots(rows.filter((r) => r.date === '2026-12-24'));
    expect(p.times).toEqual(['11:30', '12:00', '18:00', '18:10']);
    expect(p.cellFor('b', '18:00')?.bookedTeams).toBe(3);
    expect(p.cellFor('b', '12:00')).toBeUndefined();
  });
});

describe('branch i18n form fields', () => {
  it('keeps trimmed non-empty languages only', () => {
    const fd = new FormData();
    fd.set('nameI18n.ko', ' 왕비집 명동점 ');
    fd.set('nameI18n.en', 'Myeongdong');
    fd.set('nameI18n.ja', '   ');
    fd.set('promoTextI18n.en', 'Free cheese');
    expect(i18nFromForm(fd, 'nameI18n')).toEqual({ ko: '왕비집 명동점', en: 'Myeongdong' });
    expect(i18nFromForm(fd, 'promoTextI18n')).toEqual({ en: 'Free cheese' });
    expect(i18nFromForm(fd, 'descriptionI18n')).toEqual({});
  });
});

describe('branch form dirty check', () => {
  const fieldset = (html: string) => {
    const fs = document.createElement('fieldset');
    fs.innerHTML = html;
    return fs;
  };
  it('compares trimmed text and numeric values, like the save', () => {
    const fs = fieldset('<input name="address" value="Busan"><input name="maxPax" type="number" value="40">');
    const [address, maxPax] = [...fs.elements] as [HTMLInputElement, HTMLInputElement];
    address.value = 'Busan ';
    maxPax.value = '040';
    expect(fieldsChangedFromDefaults(fs)).toBe(false);
    maxPax.value = '41';
    expect(fieldsChangedFromDefaults(fs)).toBe(true);
    maxPax.value = '';
    expect(fieldsChangedFromDefaults(fs)).toBe(true);
    maxPax.value = '40';
    address.value = 'Busan 2';
    expect(fieldsChangedFromDefaults(fs)).toBe(true);
  });
});
