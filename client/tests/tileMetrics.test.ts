import { describe, expect, it } from 'vitest';
import { tileMetrics } from '../src/ui/tileMetrics';

const CELLS = [34, 46, 52, 68, 74, 98, 110];

describe('tileMetrics', () => {
  it.each(CELLS)('клетка %i: плотность глифа на лице постоянна', (cell) => {
    const m = tileMetrics(cell);
    expect(m.glyph / m.face).toBeGreaterThanOrEqual(0.63);
    expect(m.glyph / m.face).toBeLessThanOrEqual(0.69);
  });

  it.each(CELLS)('клетка %i: зазор — доля клетки, радиус не «круглит» литеру', (cell) => {
    const m = tileMetrics(cell);
    // Верхняя граница чуть шире плана (0.065 → 0.07): зазор целый, на клетке 46 это 3/46 ≈ 0.0652.
    expect(m.gap / cell).toBeGreaterThanOrEqual(0.045);
    expect(m.gap / cell).toBeLessThanOrEqual(0.07);
    expect(m.radius).toBeLessThanOrEqual(m.slot * 0.08);
  });

  it.each(CELLS)('клетка %i: всё целое и положительное, слот + 2 зазора = клетка', (cell) => {
    const m = tileMetrics(cell);
    for (const v of Object.values(m)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThan(0);
    }
    expect(m.slot + m.gap * 2).toBe(cell);
    expect(m.face + m.lip).toBe(m.slot);
  });

  it('разброс плотности глифа между размерами доски — меньше 4 п.п. (было 12)', () => {
    const d = CELLS.map((c) => {
      const m = tileMetrics(c);
      return m.glyph / m.face;
    });
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(0.04);
  });
});
