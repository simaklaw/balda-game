import { describe, expect, it } from 'vitest';
// chipCount вынесен из chips.ts: тот импортирует pixi.js, а он не загружается в node-окружении.
import { chipCount } from '../src/ui/chipCount';

describe('chipCount', () => {
  it('не больше 12 и не больше разницы очков', () => {
    expect(chipCount(0)).toBe(0);
    expect(chipCount(5)).toBe(5);
    expect(chipCount(40)).toBe(12);
    expect(chipCount(-3)).toBe(0);
    expect(chipCount(3.9)).toBe(3);
  });
});
