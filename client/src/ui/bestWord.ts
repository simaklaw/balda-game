import type { MoveHistoryEntry } from '@balda/shared';

/** Самое «дорогое» слово игрока в партии (при равенстве очков — более длинное); '' если слов нет. */
export function bestWord(history: readonly MoveHistoryEntry[], player: number): string {
  let best: MoveHistoryEntry | null = null;
  for (const h of history) {
    if (h.player !== player || h.word === '') continue;
    if (best === null || h.points > best.points || (h.points === best.points && h.word.length > best.word.length)) {
      best = h;
    }
  }
  return best === null ? '' : best.word;
}
