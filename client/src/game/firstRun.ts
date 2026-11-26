import type { Difficulty } from '@balda/shared';

export const PLAYED_KEY = 'balda.played';

/** Первая партия всегда простая: 3×3 и лёгкий бот, чтобы новичок увидел ходы, а не шум. */
export function firstGameSelection<T extends { boardSize: 3 | 5 | 7; difficulty: Difficulty }>(
  selection: T,
  firstRun: boolean,
): T {
  return firstRun ? { ...selection, boardSize: 3, difficulty: 'easy' } : selection;
}

/** Подпись в меню: до первой партии — про разминку, сразу после неё — один раз про 5×5. */
export function menuNote(firstRun: boolean, justFinishedFirst: boolean): string | null {
  if (firstRun) return 'Первая партия: 3×3, разминка';
  if (justFinishedFirst) return 'Попробуйте 5×5 — поле побольше';
  return null;
}
