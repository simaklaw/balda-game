import { describe, expect, it } from 'vitest';
import { RedrawGate, boardSignature } from '../src/ui/redrawGate';

const board = (rows: string[]) => (r: number, c: number) => rows[r]?.[c] === '.' ? '' : (rows[r]?.[c] ?? '');

describe('RedrawGate', () => {
  it('неизменившаяся доска не вызывает перерисовку, изменившаяся — ровно один раз', () => {
    const gate = new RedrawGate();
    let redraws = 0;
    const sync = (rows: string[]): void => {
      if (gate.changed(boardSignature(3, board(rows), null))) redraws++;
    };
    sync(['...', 'кот', '...']);
    sync(['...', 'кот', '...']);
    sync(['...', 'кот', '...']);
    expect(redraws).toBe(1);
    sync(['.а.', 'кот', '...']);
    sync(['.а.', 'кот', '...']);
    expect(redraws).toBe(2);
  });

  it('reset() форсирует перерисовку (смена размера клетки)', () => {
    const gate = new RedrawGate();
    expect(gate.changed('a')).toBe(true);
    expect(gate.changed('a')).toBe(false);
    gate.reset();
    expect(gate.changed('a')).toBe(true);
  });

  it('подпись учитывает позицию новой литеры', () => {
    const get = board(['...', '.к.', '...']);
    expect(boardSignature(3, get, null)).not.toBe(boardSignature(3, get, { row: 0, col: 0 }));
    expect(boardSignature(3, get, { row: 0, col: 0 })).not.toBe(boardSignature(3, get, { row: 1, col: 0 }));
  });
});
