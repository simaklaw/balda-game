import { describe, expect, it } from 'vitest';
import type { MoveHistoryEntry } from '@balda/shared';
import { bestWord } from '../src/ui/bestWord';

const m = (player: number, word: string, points: number): MoveHistoryEntry => ({
  player,
  word,
  points,
  letter: word[0] ?? '',
  cell: { row: 0, col: 0 },
});

describe('bestWord', () => {
  it('пусто без ходов игрока', () => {
    expect(bestWord([], 0)).toBe('');
    expect(bestWord([m(1, 'кот', 3)], 0)).toBe('');
  });
  it('берёт слово с максимумом очков только у своего игрока', () => {
    expect(bestWord([m(0, 'кот', 3), m(1, 'бегемот', 7), m(0, 'ворона', 6)], 0)).toBe('ворона');
  });
  it('при равенстве очков — более длинное', () => {
    expect(bestWord([m(0, 'кот', 4), m(0, 'коты', 4)], 0)).toBe('коты');
  });
});
