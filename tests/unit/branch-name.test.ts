import { describe, expect, it } from 'vitest';
import { shortBranchName } from '../../src/utils/branchName';

// Mirrors the API's shortBranchName cases so notifications read the same in Telegram, push and the console.
describe('shortBranchName', () => {
  it.each([
    ['왕비집 명동본점', '본점'],
    ['왕비집 명동중앙점', '중앙점'],
    ['왕비집 명동2호점', '2호점'],
    ['왕비집 종로점', '종로점'],
    ['왕비집 시청무교점', '시청점'],
    ['한식왕비집 중앙점', '한식 중앙점'],
    ['한식왕비집 을지로점', '한식 을지로점'],
    ['왕비집', '왕비집'],
  ])('%s → %s', (name, short) => expect(shortBranchName(name)).toBe(short));
});
