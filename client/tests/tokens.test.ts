import { describe, expect, it } from 'vitest';
import { DUR, EASE, LIP, RADIUS, SPACE } from '../src/design/tokens';
import { tileMetrics } from '../src/ui/tileMetrics';

describe('токены', () => {
  it('шкала пространства строго возрастает', () => {
    const v = Object.values(SPACE);
    expect(v.every((x, i) => i === 0 || x > v[i - 1]!)).toBe(true);
  });
  it('радиусы и длительности упорядочены от малого к большому', () => {
    const r = Object.values(RADIUS);
    expect(r.every((x, i) => i === 0 || x > r[i - 1]!)).toBe(true);
    const d = Object.values(DUR);
    expect(d.every((x, i) => i === 0 || x > d[i - 1]!)).toBe(true);
    expect(LIP.tile).toBeGreaterThan(0);
  });
  it('кривые: 0→0, 1→1, out монотонна; back перелетает и возвращается', () => {
    for (const f of Object.values(EASE)) {
      expect(f(0)).toBeCloseTo(0, 5);
      expect(f(1)).toBeCloseTo(1, 5);
    }
    let prev = 0;
    for (let t = 0.1; t <= 1; t += 0.1) {
      expect(EASE.out(t)).toBeGreaterThanOrEqual(prev);
      prev = EASE.out(t);
    }
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(EASE.back))).toBeGreaterThan(1);
  });
  it('глиф/лицо литеры 0.65–0.71 для всех размеров клетки', () => {
    for (const cell of [34, 46, 52, 68, 74, 98, 110]) {
      const m = tileMetrics(cell);
      expect(m.glyph / m.face).toBeGreaterThanOrEqual(0.65);
      expect(m.glyph / m.face).toBeLessThanOrEqual(0.71);
    }
  });
});
