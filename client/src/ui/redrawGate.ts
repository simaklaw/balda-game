import type { CellPos } from '@balda/shared';

/** Счётчики перерисовок поля (для ?perf=1). */
export const renderStats = { tileRedraws: 0, pathRedraws: 0 };

/** Запоминает ключ последней отрисовки: changed() истинно, только если ключ новый. */
export class RedrawGate {
  private last: string | null = null;

  changed(key: string): boolean {
    if (key === this.last) return false;
    this.last = key;
    return true;
  }

  /** Форсировать перерисовку (смена размера клетки, пересборка поля). */
  reset(): void {
    this.last = null;
  }
}

/** Подпись состояния доски: буквы по клеткам + позиция новой литеры. */
export function boardSignature(
  size: number,
  get: (row: number, col: number) => string,
  newCell: CellPos | null,
): string {
  let s = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) s += get(r, c) || '.';
  }
  return newCell === null ? s : s + '|' + newCell.row + ',' + newCell.col;
}
