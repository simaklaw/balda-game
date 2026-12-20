import type { Board } from './board';
import type { Dawg } from './dawg';
import { CYRILLIC_LETTERS } from './letters';
import type { CellPos, GameConfig } from './types';

/** Предел обхода: при превышении считаем, что ход есть (лучше лишний таймер, чем ложный конец партии). */
const MAX_VISITED_NODES = 200_000;

/**
 * Есть ли на поле хотя бы один допустимый ход. Ходы не зависят от игрока (поле и список
 * использованных слов общие), поэтому «нет ходов» — это конец партии для обоих.
 * Останавливается на первом найденном ходе, поэтому на ранних стадиях работает за доли миллисекунды.
 */
export function hasLegalMove(
  board: Board,
  dawg: Dawg,
  config: GameConfig,
  usedWords: ReadonlySet<string>,
): boolean {
  let visited = 0;

  for (let row = 0; row < board.size; row++) {
    for (let col = 0; col < board.size; col++) {
      if (!board.isEmpty(row, col)) continue;
      const hasNeighbor = board
        .neighbors(row, col, config.allowDiagonal)
        .some((n) => !board.isEmpty(n.row, n.col));
      if (!hasNeighbor) continue;

      for (const letter of CYRILLIC_LETTERS) {
        const get = (pos: CellPos): string =>
          pos.row === row && pos.col === col ? letter : board.get(pos.row, pos.col);

        // Путь обязан пройти через новую клетку: начинаем с неё (слово можно «развернуть» с любого её конца
        // только если путь содержит клетку, поэтому достаточно обходить из всех стартов).
        const dfs = (pos: CellPos, path: CellPos[], word: string, node: number, usesNew: boolean): boolean => {
          if (++visited > MAX_VISITED_NODES) return true;
          if (usesNew && dawg.isWord(node) && word.length >= config.minWordLength && !usedWords.has(word)) {
            return true;
          }
          for (const n of board.neighbors(pos.row, pos.col, config.allowDiagonal)) {
            if (path.some((c) => c.row === n.row && c.col === n.col)) continue;
            const ch = get(n);
            if (ch === '') continue;
            const next = dawg.next(node, ch);
            if (next === -1) continue;
            if (dfs(n, [...path, n], word + ch, next, usesNew || (n.row === row && n.col === col))) return true;
          }
          return false;
        };

        for (let sr = 0; sr < board.size; sr++) {
          for (let sc = 0; sc < board.size; sc++) {
            const start: CellPos = { row: sr, col: sc };
            const ch = get(start);
            if (ch === '') continue;
            const startNode = dawg.next(dawg.rootId, ch);
            if (startNode === -1) continue;
            if (dfs(start, [start], ch, startNode, sr === row && sc === col)) return true;
          }
        }
      }
    }
  }
  return false;
}
