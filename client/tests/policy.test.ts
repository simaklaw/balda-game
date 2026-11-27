import { describe, expect, it } from 'vitest';
import { MODE_POLICY, canEnterMode } from '../src/economy/policy';
import { TABLES } from '../src/economy/tables';

describe('экономика режимов', () => {
  it('бесплатно — только против бота и во временном тестовом режиме', () => {
    expect(canEnterMode('bot', 0)).toBe(true);
    expect(canEnterMode('friend-test', 0)).toBe(true);
    expect(canEnterMode('online', 0)).toBe(false);
  });
  it('онлайн требует ставку не ниже первого стола', () => {
    const first = TABLES[0]!.stake;
    expect(MODE_POLICY.online.minStake).toBe(first);
    expect(canEnterMode('online', first - 1)).toBe(false);
    expect(canEnterMode('online', first)).toBe(true);
  });
  it('временным помечен только тестовый режим', () => {
    expect(Object.entries(MODE_POLICY).filter(([, p]) => p.temporary).map(([k]) => k)).toEqual(['friend-test']);
  });
});
