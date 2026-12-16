import { Container, Graphics, Text } from 'pixi.js';
import type { CellPos } from '@balda/shared';
import { LETTER_FONT, palette, shade, themeKind } from '../theme';
import { RedrawGate, boardSignature, renderStats } from './redrawGate';
import { linearGradient } from './gradients';
import { softShadow } from './Slab';
import { tileMetrics } from './tileMetrics';

export interface BoardHighlight {
  newCell: CellPos | null;
  previewLetter: string | null;
  path: CellPos[];
  aiCell: CellPos | null;
  /** Full AI path for highlighting */
  aiPath: CellPos[];
  /** Show plus sign hint on empty cells */
  showPlaceable: boolean;
  /** Пошаговый показ только что составленного слова: клетки пути и сколько из них уже показано. */
  reveal?: { cells: CellPos[]; shown: number } | null;
}

const NO_HIGHLIGHT: BoardHighlight = {
  newCell: null,
  previewLetter: null,
  path: [],
  aiCell: null,
  aiPath: [],
  showPlaceable: false,
};

const ORTHO_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/**
 * Drawing board: grid, letters and highlights for cells.
 * Перестраивается под новый размер клетки (поворот экрана) через setCellSize;
 * после перестроения сцена вызывает sync() для перерисовки букв.
 */
export class BoardView extends Container {
  private readonly boardSize: number;
  private cellSize: number;
  private overlay: Graphics;
  private tiles: Graphics;
  private hints: Graphics = new Graphics();
  private readonly lastFill = new WeakMap<Text, number>();
  private readonly tilesGate = new RedrawGate();
  private readonly hintsGate = new RedrawGate();
  private impact: Graphics = new Graphics();
  private letterViews: Text[][] = [];
  private cellGraphics: Graphics[][] = [];

  constructor(boardSize: number, cellSize: number) {
    super();
    this.boardSize = boardSize;
    this.cellSize = cellSize;
    this.overlay = new Graphics();
    this.tiles = new Graphics();
    this.build();
  }

  get boardPixelSize(): number {
    return this.totalSize();
  }

  /** Перестроить поле под новый размер клетки (поворот/resize экрана). */
  setCellSize(cellSize: number): void {
    if (cellSize === this.cellSize) return;
    this.cellSize = cellSize;
    this.build();
  }

  private build(): void {
    for (const child of [...this.children]) child.destroy({ children: true });
    this.removeChildren();

    const grid = new Graphics();
    const total = this.totalSize();
    const P = palette();
    // Лист бумаги в клетку в рамке. Бумага светлая в обеих темах, гнёзд нет.
    const inset = 3;
    softShadow(grid, 0, 4, total, total, 5);
    softShadow(grid, 0, 8, total, total, 5);
    grid.roundRect(0, 0, total, total, 5).fill({ color: P.frame });
    const night = themeKind() === 'dark';
    grid.roundRect(0.5, 0.5, total - 1, total - 1, 5).stroke({ width: 1, color: night ? P.panelBorder : P.frameEdge, alpha: night ? 0.7 : 0.9 });
    const paper = total - inset * 2;
    grid.rect(inset, inset, paper, paper).fill(linearGradient(true, [[0, P.sheet], [1, P.sheetShade]]));
    grid.rect(inset + 0.5, inset + 0.5, paper - 1, paper - 1).stroke({ width: 1, color: P.cellEmpty, alpha: 0.35 });
    // Лист «утоплен» в рамку: мягкая внутренняя тень по краям, сверху сильнее.
    for (let k = 0; k < 5; k++) {
      grid
        .rect(inset + k, inset + k, paper - k * 2, paper - k * 2)
        .stroke({ width: 1, color: 0x000000, alpha: 0.2 * (1 - k / 5) });
    }
    grid.rect(inset, inset, paper, 2).fill({ color: 0x000000, alpha: 0.12 });
    // Линии клетки по границам ячеек и реперный крест в центре каждой.
    for (let i = 1; i < this.boardSize; i++) {
      const p = i * this.cellSize;
      grid.rect(inset, p - 0.5, paper, 1).fill({ color: P.sheetLine, alpha: 0.24 });
      grid.rect(p - 0.5, inset, 1, paper).fill({ color: P.sheetLine, alpha: 0.24 });
    }
    for (let row = 0; row < this.boardSize; row++) {
      for (let col = 0; col < this.boardSize; col++) {
        const cx = col * this.cellSize + this.cellSize / 2;
        const cy = row * this.cellSize + this.cellSize / 2;
        grid.rect(cx - 4, cy - 0.5, 8, 1).fill({ color: P.sheetLine, alpha: 0.4 });
        grid.rect(cx - 0.5, cy - 4, 1, 8).fill({ color: P.sheetLine, alpha: 0.4 });
      }
    }
    this.overlay = new Graphics();
    this.tiles = new Graphics();
    this.hints = new Graphics();
    this.impact = new Graphics();
    // Размер/тема изменились — фишки и подсказки перерисуются при ближайшем sync().
    this.tilesGate.reset();
    this.hintsGate.reset();
    this.addChild(grid, this.tiles, this.hints, this.overlay, this.impact);

    this.letterViews = [];
    this.cellGraphics = [];
    for (let row = 0; row < this.boardSize; row++) {
      const rowViews: Text[] = [];
      const rowGraphics: Graphics[] = [];
      for (let col = 0; col < this.boardSize; col++) {
        const letterView = new Text({
          text: '',
          style: {
            fontFamily: LETTER_FONT,
            fontWeight: '700',
            fontSize: tileMetrics(this.cellSize).glyph,
            fill: palette().letterText,
          },
        });
        letterView.anchor.set(0.5);
        const { x, y } = this.cellOrigin(row, col);
        const m = tileMetrics(this.cellSize);
        letterView.position.set(x + m.slot / 2, y + m.slot / 2);
        letterView.visible = false;
        this.addChild(letterView);
        rowViews.push(letterView);

        const cellGfx = new Graphics();
        cellGfx.visible = false;
        this.addChild(cellGfx);
        rowGraphics.push(cellGfx);
      }
      this.letterViews.push(rowViews);
      this.cellGraphics.push(rowGraphics);
    }
  }

  private totalSize(): number {
    return this.boardSize * this.cellSize;
  }

  private cellOrigin(row: number, col: number): { x: number; y: number } {
    const { gap } = tileMetrics(this.cellSize);
    return { x: col * this.cellSize + gap, y: row * this.cellSize + gap };
  }

  /** Convert local coordinates to cell position (or null if outside). */
  cellAt(localX: number, localY: number): CellPos | null {
    const col = Math.floor(localX / this.cellSize);
    const row = Math.floor(localY / this.cellSize);
    if (row < 0 || col < 0 || row >= this.boardSize || col >= this.boardSize) return null;
    return { row, col };
  }

  /** Set pulse animation scale for a cell */
  setPulse(row: number, col: number, scale: number): void {
    const view = this.letterViews[row]?.[col];
    if (view !== undefined) view.scale.set(scale);
    // Оттиск: расходящееся киноварное кольцо вокруг только что поставленной литеры.
    const g = this.impact;
    g.clear();
    if (scale > 1.002) {
      const k = Math.min(1, (scale - 1) / 0.4);
      const size = tileMetrics(this.cellSize).slot;
      const grow = (1 - k) * size * 0.35 + 2;
      const { x, y } = this.cellOrigin(row, col);
      g.roundRect(x - grow, y - grow, size + grow * 2, size + grow * 2, 6 + grow).stroke({
        width: 2 + k * 2,
        color: palette().cellNew,
        alpha: Math.min(0.85, k * 0.9),
      });
    }
  }

  /**
   * Обновить поле. Три независимых слоя: фишки и подсказки перерисовываются только
   * при изменении доски (ход, старт, размер, тема), путь и метки — при каждом
   * изменении выделения. Тексты букв обновляются «по месту».
   */
  sync(get: (row: number, col: number) => string, highlight: BoardHighlight = NO_HIGHLIGHT): void {
    const key = boardSignature(this.boardSize, get, highlight.newCell) + '|' + themeKind();
    if (this.tilesGate.changed(key)) {
      this.redrawTiles(get, highlight.newCell);
      renderStats.tileRedraws++;
    }
    if (this.hintsGate.changed(key + '|' + (highlight.showPlaceable ? 1 : 0))) {
      this.redrawHints(get, highlight);
    }
    this.redrawPath(highlight);
    renderStats.pathRedraws++;
    this.syncLetters(get, highlight);
  }

  private isNewCell(h: BoardHighlight, row: number, col: number): boolean {
    return h.newCell !== null && h.newCell.row === row && h.newCell.col === col;
  }

  /** Фишки: только бумажные плиты уже стоящих букв (новая литера рисуется слоем пути). */
  private redrawTiles(get: (row: number, col: number) => string, newCell: CellPos | null): void {
    const { slot: size, radius } = tileMetrics(this.cellSize);
    const { tiles } = this;
    tiles.clear();
    const P = palette();
    for (let row = 0; row < this.boardSize; row++) {
      for (let col = 0; col < this.boardSize; col++) {
        if (get(row, col) === '' || (newCell !== null && newCell.row === row && newCell.col === col)) continue;
        const { x, y } = this.cellOrigin(row, col);
        // Плоская литера: без тени и боковой грани — ровное лицо с тонкой рамкой (комфортно для глаз).
        tiles.roundRect(x, y, size, size, radius).fill({ color: P.cell });
        tiles.roundRect(x + 0.5, y + 0.5, size - 1, size - 1, radius).stroke({ width: 1.5, color: P.tileEdge, alpha: 0.55 });
      }
    }
  }

  /** Подсказки «сюда можно поставить букву». */
  private redrawHints(get: (row: number, col: number) => string, highlight: BoardHighlight): void {
    const { slot: size, radius } = tileMetrics(this.cellSize);
    const g = this.hints;
    g.clear();
    if (!highlight.showPlaceable) return;
    const gold = palette().tileEdge; // на светлой бумаге подсказка — нейтральный графит, не золото
    for (let row = 0; row < this.boardSize; row++) {
      for (let col = 0; col < this.boardSize; col++) {
        if (get(row, col) !== '' || this.isNewCell(highlight, row, col) || !this.hasLetteredNeighbor(get, row, col)) continue;
        const { x, y } = this.cellOrigin(row, col);
        const cx = x + size / 2;
        const cy = y + size / 2;
        const arm = Math.max(7, Math.floor(size * 0.15));
        g.roundRect(x, y, size, size, radius).fill({ color: gold, alpha: 0.1 });
        g.roundRect(x + 2, y + 2, size - 4, size - 4, Math.max(4, radius - 2)).stroke({ width: 1.5, color: gold, alpha: 0.35 });
        g.rect(cx - arm, cy - 1.5, arm * 2, 3).fill({ color: gold, alpha: 0.75 });
        g.rect(cx - 1.5, cy - arm, 3, arm * 2).fill({ color: gold, alpha: 0.75 });
      }
    }
  }

  /** Выделение: новая литера, путь игрока и ход бота — обход только по самим клеткам пути. */
  private redrawPath(highlight: BoardHighlight): void {
    const { slot: size, radius } = tileMetrics(this.cellSize);
    const lip = 0;
    const o = this.overlay;
    o.clear();
    const P = palette();
    const newCell = highlight.newCell;
    if (newCell !== null) {
      const { x, y } = this.cellOrigin(newCell.row, newCell.col);
      // Новая буква: оранжевая рамка и оранжевая буква — отличается от остальных.
      // Выбранная в слово (как и любая) закрашивается сплошным оранжевым, повторный тап снимает.
      const picked = highlight.path.some((c) => c.row === newCell.row && c.col === newCell.col);
      if (picked) {
        o.roundRect(x - 3, y - 3, size + 6, size + 6, radius + 3).stroke({ width: 5, color: P.cellNew, alpha: 0.3 });
        o.roundRect(x, y, size, size, radius).fill({ color: P.cellNew });
      } else {
        o.roundRect(x, y, size, size, radius).fill({ color: P.cell });
        o.roundRect(x + 1.5, y + 1.5, size - 3, size - 3, radius).stroke({ width: 3, color: P.cellNew });
      }
    }
    // Путь: графитовая плита с светлой буквой (контраст ≥ 4.5 в обеих темах).
    const pathFill = themeKind() === 'dark' ? 0x6d747c : shade(P.gold, -0.12);
    for (const c of highlight.path) {
      if (this.isNewCell(highlight, c.row, c.col)) continue;
      const { x, y } = this.cellOrigin(c.row, c.col);
      o.roundRect(x, y, size, size - lip, radius).fill({ color: pathFill });
      o.roundRect(x + 4, y + 4, size - 8, size - lip - 8, 1.5).stroke({ width: 1, color: P.cell, alpha: 0.5 });
    }
    this.drawReveal(o, highlight.reveal ?? null, size, radius);
    const ai = highlight.aiCell;
    for (const c of highlight.aiPath) {
      if (this.isNewCell(highlight, c.row, c.col) || (ai !== null && ai.row === c.row && ai.col === c.col)) continue;
      const { x, y } = this.cellOrigin(c.row, c.col);
      o.roundRect(x, y, size, size - lip, radius).fill({ color: P.ai, alpha: 0.2 });
      o.roundRect(x, y, size, size - lip, radius).stroke({ width: 2, color: P.ai, alpha: 0.75 });
    }
    if (ai !== null && !this.isNewCell(highlight, ai.row, ai.col)) {
      const { x, y } = this.cellOrigin(ai.row, ai.col);
      o.roundRect(x - 1, y - 1, size + 2, size - lip + 2, radius).stroke({ width: 3.5, color: P.ai });
    }
  }

  /** Показ слова от первой буквы к последней: клетки по порядку, между ними стрелки. */
  private drawReveal(o: Graphics, reveal: { cells: CellPos[]; shown: number } | null, size: number, radius: number): void {
    if (reveal === null) return;
    const P = palette();
    const n = Math.min(reveal.shown, reveal.cells.length);
    const centers = reveal.cells.slice(0, n).map((c) => {
      const { x, y } = this.cellOrigin(c.row, c.col);
      return { x, y, cx: x + size / 2, cy: y + size / 2 };
    });
    centers.forEach((c, i) => {
      const last = i === n - 1;
      o.roundRect(c.x, c.y, size, size, radius).fill({ color: P.accent, alpha: last ? 0.45 : 0.28 });
      o.roundRect(c.x + 1.5, c.y + 1.5, size - 3, size - 3, radius).stroke({ width: last ? 4 : 3, color: P.accent });
    });
    const w = Math.max(3, Math.round(size * 0.07));
    const head = Math.max(6, size * 0.16);
    for (let i = 1; i < centers.length; i++) {
      const a = centers[i - 1]!;
      const b = centers[i]!;
      const dx = Math.sign(b.cx - a.cx);
      const dy = Math.sign(b.cy - a.cy);
      const x1 = a.cx + dx * size * 0.34;
      const y1 = a.cy + dy * size * 0.34;
      const x2 = b.cx - dx * size * 0.34;
      const y2 = b.cy - dy * size * 0.34;
      o.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: w, color: P.accentDark, cap: 'round' });
      // Наконечник: треугольник в конце, поперёк направления.
      const px = -dy;
      const py = dx;
      o.moveTo(x2 + dx * head * 0.6, y2 + dy * head * 0.6)
        .lineTo(x2 - dx * head * 0.4 + px * head * 0.7, y2 - dy * head * 0.4 + py * head * 0.7)
        .lineTo(x2 - dx * head * 0.4 - px * head * 0.7, y2 - dy * head * 0.4 - py * head * 0.7)
        .closePath()
        .fill({ color: P.accentDark });
    }
  }

  /** Тексты букв: меняем только то, что действительно изменилось. */
  private syncLetters(get: (row: number, col: number) => string, highlight: BoardHighlight): void {
    const { slot: size } = tileMetrics(this.cellSize);
    const lip = 0;
    const P = palette();
    const inPath = new Set(highlight.path.map((c) => c.row * this.boardSize + c.col));
    for (let row = 0; row < this.boardSize; row++) {
      for (let col = 0; col < this.boardSize; col++) {
        const view = this.letterViews[row]![col]!;
        const isNew = this.isNewCell(highlight, row, col);
        const letter = (isNew ? (highlight.previewLetter ?? '') : get(row, col)).toUpperCase();
        if (view.text !== letter) view.text = letter;
        const visible = letter !== '';
        if (view.visible !== visible) view.visible = visible;
        const fill = isNew ? (inPath.has(row * this.boardSize + col) ? 0xffffff : P.accentDark) : inPath.has(row * this.boardSize + col) ? P.cell : P.letterText;
        if (this.lastFill.get(view) !== fill) {
          view.style.fill = fill;
          this.lastFill.set(view, fill);
        }
        const { x, y } = this.cellOrigin(row, col);
        view.position.set(x + size / 2, y + size / 2 - lip / 2);
      }
    }
  }

  /** Check if cell has at least one lettered neighbor */
  private hasLetteredNeighbor(
    get: (row: number, col: number) => string,
    row: number,
    col: number,
  ): boolean {
    for (const [dr, dc] of ORTHO_DIRS) {
      const r = row + dr;
      const c = col + dc;
      if (r >= 0 && c >= 0 && r < this.boardSize && c < this.boardSize && get(r, c) !== '') {
        return true;
      }
    }
    return false;
  }
}
