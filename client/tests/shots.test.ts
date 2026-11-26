import { describe, expect, it } from 'vitest';
import { parseShot, rng } from '../src/shots';

describe('режим съёмки', () => {
  it('rng детерминирован: одинаковый seed — одинаковая последовательность', () => {
    const a = rng(20260101);
    const b = rng(20260101);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(rng(1)()).not.toBe(rng(2)());
    const v = rng(7)();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });

  it('без ?shots=1 режим выключен', () => {
    expect(parseShot('')).toBeNull();
    expect(parseShot('?theme=day')).toBeNull();
  });

  it('разбирает тему, экран, состояние и seed; мусор — значения по умолчанию', () => {
    expect(parseShot('?shots=1&theme=day&screen=menu&state=word&seed=5')).toEqual({ theme: 'day', screen: 'menu', state: 'word', seed: 5 });
    expect(parseShot('?shots=1&state=boom&seed=x')).toEqual({ theme: 'night', screen: 'game', state: 'idle', seed: 20260101 });
  });
});
