import { describe, expect, it } from 'vitest';
import { firstGameSelection, menuNote } from '../src/game/firstRun';

const user = { boardSize: 7 as const, difficulty: 'hard' as const, timeControl: 'classic' as const };

describe('первая партия', () => {
  it('на первом запуске выбор игрока не применяется: 3×3 и easy, остальное сохраняется', () => {
    expect(firstGameSelection(user, true)).toEqual({ boardSize: 3, difficulty: 'easy', timeControl: 'classic' });
  });
  it('дальше выбор игрока применяется как есть', () => {
    expect(firstGameSelection(user, false)).toBe(user);
  });
  it('подписи меню', () => {
    expect(menuNote(true, false)).toContain('3×3');
    expect(menuNote(false, true)).toContain('5×5');
    expect(menuNote(false, false)).toBeNull();
  });
});
