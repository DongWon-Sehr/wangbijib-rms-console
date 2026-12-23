import { describe, expect, it } from 'vitest';
import { splitE164, toE164 } from '../../src/utils/phone';

describe('splitE164', () => {
  it('splits by dial code and round-trips through toE164', () => {
    expect(splitE164('+821012345678')).toEqual({ iso: 'KR', local: '1012345678' });
    expect(splitE164('+85291234567')).toEqual({ iso: 'HK', local: '91234567' });
    expect(toE164('+82', '1012345678')).toBe('+821012345678');
  });
  it('shared dial code: prefers the reservation country, else the first listed', () => {
    expect(splitE164('+14165550199', 'CA')).toEqual({ iso: 'CA', local: '4165550199' });
    expect(splitE164('+14155550199', 'KR')).toEqual({ iso: 'US', local: '4155550199' });
  });
  it('non-E.164 keeps the raw text as the local part', () => {
    expect(splitE164('010-1234-5678', 'KR')).toEqual({ iso: 'KR', local: '010-1234-5678' });
  });
});
