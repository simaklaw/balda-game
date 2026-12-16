/**
 * Чистый расчёт раскладки игрового экрана: поле, HUD, подсказка слова,
 * панель управления, клавиатура. Три ветки: portrait, landscape-wide, landscape-compact.
 * Без импортов Pixi: модуль чистый и тестируемый в Node.
 */
import type { SafeInsets } from './safeArea';

export interface GameLayoutInput {
  width: number;
  height: number;
  boardSize: number;
  insets: SafeInsets;
  /** Высота клавиатуры портретной ветки (keyboardMetricsFor по полной ширине). */
  keyboardHeight: number;
  /** Кнопок в панели управления: в онлайн-партии их 4: отмена, пропуск, «OK», сдаться. */
  controlCount: number;
  /** Высота полосы действий над полем (подсказки/время); 0 или не задана — полосы нет. */
  stripHeight?: number;
}

/** Раскладка ветки до добавления центральной колонки. */
type BranchLayout = Omit<GameLayout, 'columnX' | 'columnW' | 'stripY'>;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type LayoutOrientation = 'portrait' | 'landscape-wide' | 'landscape-compact' | 'landscape-side' | 'desktop';

export interface GameLayout {
  orientation: LayoutOrientation;
  cellSize: number;
  boardX: number;
  boardY: number;
  hudY: number;
  timerX: number;
  timerY: number;
  wordPreviewX: number;
  wordPreviewY: number;
  /** Подсказка помещается отдельно от поля (иначе рисовать в HUD.status). */
  previewFits: boolean;
  controlX: number;
  controlY: number;
  controlWidth: number;
  controlHeight: number;
  controlGap: number;
  keyboardX: number;
  keyboardY: number;
  keyboardWidth: number;
  keyboardRows: readonly string[];
  /** Единый источник истины о клавиатуре: сцены и тесты берут метрики отсюда. */
  keyboard: KeyboardMetrics;
  /** Ряд клавиатуры влезает в отведённую ширину (и высоту). */
  keyboardFits: boolean;
  /** Центральная колонка: у всех веток, кроме desktop, это весь экран. */
  columnX: number;
  columnW: number;
  /** Верх полосы действий; −1 — полосы в этой раскладке нет. */
  stripY: number;
  fits: boolean;
  unfitReason: 'board-too-tall' | 'board-too-wide' | null;
  /** Колонки слов игроков по бокам (есть только там, где хватает места без ужимания поля). */
  wordsLeft?: Rect;
  wordsRight?: Rect;
  /** Портрет: слова игроков под доской, две колонки (скрываются, когда открыта клавиатура). */
  wordsBelow?: { left: Rect; right: Rect };
}

/** Ширина колонки слов у телефона в альбомной ориентации. */
export const WORDS_W_LANDSCAPE = 92;
const WORDS_GAP = 8;

/** Минимальный тап-таргет клавиши в узкой колонке. */
export const MIN_KEY_W = 28;
export const MIN_KEY_H = 32;
export const MAX_KEY_H = 64;
/** Мягкий минимум для portrait/compact: там ряд и так влезает. */
export const MIN_KEY_W_SOFT = 18;

export interface KeyboardMetrics {
  rows: readonly string[];
  keyWidth: number;
  keyHeight: number;
  gap: number;
  /** Высота всего блока клавиатуры. */
  height: number;
  /** Ширина самого длинного ряда — именно она обязана влезать. */
  rowWidth: number;
}

export const MIN_CELL = 34;
export const MAX_CELL = 110;
export const HUD_RESERVED = 84;
export const CONTROL_HEIGHT = 46;
export const KEYBOARD_GAP = 8;
export const CONTROL_BLOCK = 64;
export const MIN_CELL_COMPACT = 24;

const KEY_GAP = 5;
const HUD_COMPACT = 40;
const CONTROL_COMPACT = 40;
const KEY_GAP_COMPACT = 4;
const KEY_H_COMPACT = 34;
const PAD = 8;

export const PORTRAIT_ROWS: readonly string[] = ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
export const COMPACT_ROWS: readonly string[] = ['йцукенгшщзхъфыва', 'пролджэячсмитьбю'];
/** 32 буквы без «ё», 4 ряда по 8 — для узкой колонки. */
export const SQUARE_ROWS: readonly string[] = ['йцукенгш', 'щзхъфыва', 'пролджэя', 'чсмитьбю'];

/** Порядок подбора: от привычной раскладки к самой компактной. */
const ROW_CANDIDATES: readonly (readonly string[])[] = [PORTRAIT_ROWS, COMPACT_ROWS, SQUARE_ROWS];

export function keyboardRowsFor(width: number): readonly string[] {
  return width >= 420 ? PORTRAIT_ROWS : COMPACT_ROWS;
}

function gapFor(rows: readonly string[]): number {
  return rows.length === 3 ? KEY_GAP : KEY_GAP_COMPACT;
}

/**
 * Метрики клавиатуры для заданной раскладки и ширины.
 * Ширина клавиши НЕ клампится вверх: если ряд не влезает, это видно по
 * rowWidth > width, и вызывающий обязан отреагировать (keyboardFits = false).
 */
export function keyboardMetricsFor(
  width: number,
  rows: readonly string[] = PORTRAIT_ROWS,
): KeyboardMetrics {
  const longest = rows.reduce((max, row) => Math.max(max, row.length), 1);
  const gap = gapFor(rows);
  const keyWidth = Math.floor((width - gap * (longest - 1)) / longest);
  const wanted = Math.round(keyWidth * 1.15);
  let keyHeight: number;
  if (rows.length === 3) keyHeight = Math.min(MAX_KEY_H, Math.max(42, wanted));
  else if (rows.length <= 2) keyHeight = KEY_H_COMPACT;
  else keyHeight = Math.min(MAX_KEY_H, Math.max(MIN_KEY_H, wanted));
  return {
    rows,
    keyWidth,
    keyHeight,
    gap,
    height: rows.length * keyHeight + (rows.length - 1) * gap,
    rowWidth: longest * keyWidth + (longest - 1) * gap,
  };
}

/**
 * Подбирает первую раскладку, влезающую по ширине и высоте с приемлемым
 * тап-таргетом. null — ни одна не влезла: конфигурация недоступна.
 */
export function fitKeyboard(width: number, maxHeight: number): KeyboardMetrics | null {
  for (const rows of ROW_CANDIDATES) {
    const longest = rows.reduce((max, row) => Math.max(max, row.length), 1);
    const gap = gapFor(rows);
    const keyWidth = Math.floor((width - gap * (longest - 1)) / longest);
    if (keyWidth < MIN_KEY_W) continue;
    const rowWidth = longest * keyWidth + (longest - 1) * gap;
    if (rowWidth > width) continue;
    const wanted = Math.min(MAX_KEY_H, Math.max(MIN_KEY_H, Math.round(keyWidth * 1.15)));
    const allowed = Math.floor((maxHeight - gap * (rows.length - 1)) / rows.length);
    const keyHeight = Math.min(wanted, allowed);
    if (keyHeight < MIN_KEY_H) continue;
    return {
      rows,
      keyWidth,
      keyHeight,
      gap,
      height: rows.length * keyHeight + (rows.length - 1) * gap,
      rowWidth,
    };
  }
  return null;
}

/** Человеческий текст для экрана «не помещается». */
export function unfitMessage(reason: 'board-too-tall' | 'board-too-wide' | null): string {
  if (reason === null) return '';
  return 'Поле не помещается на экране — поверните устройство или выберите поле поменьше.';
}

function controlWidthFor(available: number, controlCount: number, gap: number): number {
  return Math.min(
    118,
    Math.max(64, Math.floor((available - gap * (controlCount - 1)) / controlCount)),
  );
}

/** Окно настольного браузера: поле и всё управление — одна центральная колонка. */
export const DESKTOP_MIN_W = 1100;
export const DESKTOP_MIN_H = 600;
export const DESKTOP_COLUMN_MAX = 520;

export function computeGameLayout(input: GameLayoutInput): GameLayout {
  const { width, height, insets, keyboardHeight, controlCount } = input;
  const innerW = width - insets.left - insets.right;
  const innerH = height - insets.top - insets.bottom;

  if (innerW >= DESKTOP_MIN_W && innerH >= DESKTOP_MIN_H) {
    return layoutDesktop(input);
  }
  let base: BranchLayout =
    innerW > innerH && innerH >= 340
      ? layoutLandscapeWide(input)
      : innerW > innerH
        ? pickLowLandscape(input)
        : layoutPortrait(input, keyboardHeight, controlCount);
  let words: Pick<GameLayout, 'wordsLeft' | 'wordsRight' | 'wordsBelow'> = {};
  if (base.orientation === 'landscape-wide') {
    // Колонки слов по краям — только если поле при этом не уменьшается и клавиатура влезает.
    const edge = WORDS_W_LANDSCAPE + WORDS_GAP;
    const narrowed = layoutLandscapeWide(
      { ...input, insets: { ...insets, left: insets.left + edge, right: insets.right + edge } },
      0.62,
    );
    if (narrowed.fits && narrowed.cellSize >= base.cellSize) {
      base = narrowed;
      const top = insets.top + 56;
      const h = Math.max(0, height - top - insets.bottom - 12);
      words = {
        wordsLeft: { x: insets.left + 12, y: top, w: WORDS_W_LANDSCAPE, h },
        wordsRight: { x: width - insets.right - 12 - WORDS_W_LANDSCAPE, y: top, w: WORDS_W_LANDSCAPE, h },
      };
    }
  }
  if (base.orientation === 'portrait') {
    const top = base.boardY + base.cellSize * input.boardSize + 36;
    const h = base.controlY - 10 - top;
    const colW = Math.floor((width - insets.left - insets.right - 32 - 8) / 2);
    if (base.fits && h >= 96 && colW >= 120) {
      const x0 = insets.left + 16;
      words = { wordsBelow: { left: { x: x0, y: top, w: colW, h }, right: { x: x0 + colW + 8, y: top, w: colW, h } } };
    }
  }
  const stripY = base.orientation === 'portrait' && (input.stripHeight ?? 0) > 0 ? insets.top + HUD_RESERVED : -1;
  return { ...base, ...words, columnX: 0, columnW: width, stripY };
}

/**
 * Десктоп: портретный стек в центральной колонке ≤ 520 px по центру окна.
 * Боковые колонки (слова, задание) — отдельные оформленные объекты, не часть этой раскладки.
 */
function layoutDesktop(input: GameLayoutInput): GameLayout {
  const { width, insets, controlCount } = input;
  const innerW = width - insets.left - insets.right;
  const colW = Math.min(DESKTOP_COLUMN_MAX, innerW);
  const columnX = insets.left + Math.floor((innerW - colW) / 2);
  const kbHeight = keyboardMetricsFor(colW, PORTRAIT_ROWS).height;
  const p = layoutPortrait(
    { ...input, width: colW, insets: { top: insets.top, bottom: insets.bottom, left: 0, right: 0 } },
    kbHeight,
    controlCount,
  );
  return {
    ...p,
    orientation: 'desktop',
    boardX: p.boardX + columnX,
    timerX: p.timerX + columnX,
    wordPreviewX: p.wordPreviewX + columnX,
    controlX: p.controlX + columnX,
    keyboardX: p.keyboardX + columnX,
    columnX,
    columnW: colW,
    stripY: (input.stripHeight ?? 0) > 0 ? insets.top + HUD_RESERVED : -1,
    ...desktopWords(input, columnX, colW, p.boardY, p.cellSize * input.boardSize),
  };
}

/** Колонки слов по бокам центральной колонки; нет места — нет колонок. */
function desktopWords(input: GameLayoutInput, columnX: number, colW: number, boardY: number, boardPx: number): Pick<GameLayout, 'wordsLeft' | 'wordsRight'> {
  const { width, height, insets } = input;
  const room = columnX - insets.left - 32;
  const w = Math.min(240, room);
  if (w < 140) return {};
  // Колонки по высоте доски: ниже — только клавиатура и кнопки, пустые колонки там не нужны.
  const y = boardY;
  const h = Math.max(0, Math.min(boardPx, height - y - insets.bottom - 16));
  return {
    wordsLeft: { x: columnX - 16 - w, y, w, h },
    wordsRight: { x: Math.min(width - insets.right - w - 16, columnX + colW + 16), y, w, h },
  };
}

function layoutPortrait(
  input: GameLayoutInput,
  keyboardHeight: number,
  controlCount: number,
): BranchLayout {
  const { width, height, boardSize, insets } = input;
  const strip = (input.stripHeight ?? 0) > 0 ? (input.stripHeight ?? 0) + 6 : 0;
  const reservedTop = HUD_RESERVED + insets.top + strip;
  const reservedBottom = keyboardHeight + CONTROL_BLOCK + KEYBOARD_GAP + insets.bottom;

  const cellFromWidth = Math.floor((width - 20 - insets.left - insets.right) / boardSize);
  const cellFromHeight = Math.floor((height - reservedTop - reservedBottom) / boardSize);
  const rawCell = Math.min(cellFromWidth, cellFromHeight);

  let cellSize: number;
  let fits = true;
  let unfitReason: 'board-too-tall' | 'board-too-wide' | null = null;
  if (rawCell < MIN_CELL) {
    fits = false;
    unfitReason = cellFromHeight < MIN_CELL ? 'board-too-tall' : 'board-too-wide';
    cellSize = MIN_CELL;
  } else {
    cellSize = Math.min(MAX_CELL, rawCell);
  }

  const boardPx = cellSize * boardSize;
  // Доска по центру свободной области между HUD и клавиатурой (но не дальше 40 px вниз).
  const freeH = height - reservedTop - reservedBottom;
  const boardY = reservedTop + Math.max(0, Math.min(60, Math.floor((freeH - boardPx) / 2)));
  const boardX = Math.max(insets.left, Math.floor((width - boardPx) / 2));
  const controlGap = 8;
  const controlWidth = controlWidthFor(
    width - 32 - insets.left - insets.right,
    controlCount,
    controlGap,
  );
  const controlY = height - 58 - insets.bottom;
  const keyboardY = height - CONTROL_BLOCK - insets.bottom - keyboardHeight;
  const total = controlWidth * controlCount + controlGap * (controlCount - 1);
  const controlX = Math.floor((width - total) / 2);

  const keyboard = keyboardMetricsFor(width - insets.left - insets.right, PORTRAIT_ROWS);
  const keyboardFits =
    keyboard.rowWidth <= width - insets.left - insets.right &&
    keyboard.keyWidth >= MIN_KEY_W_SOFT &&
    keyboard.height <= keyboardHeight + 1;

  const previewBelow = boardY + boardPx + 8;
  const previewFits = previewBelow + 24 <= Math.min(keyboardY, controlY);

  return {
    orientation: 'portrait',
    cellSize,
    boardX,
    boardY,
    hudY: insets.top,
    timerX: width / 2,
    timerY: 60 + insets.top,
    wordPreviewX: width / 2,
    wordPreviewY: previewFits ? previewBelow : controlY - 28,
    previewFits,
    controlX,
    controlY,
    controlWidth,
    controlHeight: CONTROL_HEIGHT,
    controlGap,
    keyboardX: insets.left,
    keyboardY,
    keyboardWidth: width - insets.left - insets.right,
    keyboardRows: PORTRAIT_ROWS,
    keyboard,
    keyboardFits,
    fits: fits && keyboardFits,
    unfitReason: fits && !keyboardFits ? 'board-too-wide' : unfitReason,
  };
}

function layoutLandscapeWide(input: GameLayoutInput, boardShare = 0.46): BranchLayout {
  const { width, height, boardSize, insets, controlCount } = input;
  const innerW = width - insets.left - insets.right;
  const innerH = height - insets.top - insets.bottom;
  const availH = innerH - 72;
  const availW = Math.floor(innerW * boardShare);
  const rawCell = Math.min(Math.floor(availH / boardSize), Math.floor(availW / boardSize));

  let boardFits = true;
  let unfitReason: 'board-too-tall' | 'board-too-wide' | null = null;
  let cellSize: number;
  if (rawCell < MIN_CELL) {
    boardFits = false;
    unfitReason = Math.floor(availH / boardSize) < MIN_CELL ? 'board-too-tall' : 'board-too-wide';
    cellSize = Math.max(1, rawCell);
  } else {
    cellSize = Math.min(MAX_CELL, rawCell);
  }

  const boardX = insets.left + 16;
  const boardY = insets.top + 56;
  const colX = boardX + cellSize * boardSize + 24;
  const colW = width - colX - insets.right - 16;
  const controlGap = 8;
  const perButton = Math.floor((colW - controlGap * (controlCount - 1)) / controlCount);
  const controlWidth = Math.min(118, Math.max(1, perButton));
  const buttonsFit = perButton >= 40;
  const controlY = height - 58 - insets.bottom;
  const previewY = insets.top + 80;
  const keyboardY = previewY + 28;
  // Клавиатура обязана поместиться между подсказкой и панелью управления.
  const keyboardMaxH = controlY - keyboardY - KEYBOARD_GAP;
  const colWidth = Math.max(0, colW);
  const fitted = fitKeyboard(colWidth, keyboardMaxH);
  const keyboard = fitted ?? keyboardMetricsFor(colWidth, COMPACT_ROWS);
  const keyboardFits =
    fitted !== null &&
    keyboard.rowWidth <= colWidth &&
    keyboard.keyWidth >= MIN_KEY_W &&
    keyboard.height <= keyboardMaxH;
  const fits = boardFits && colW >= 80 && buttonsFit && keyboardFits;

  return {
    orientation: 'landscape-wide',
    cellSize,
    boardX,
    boardY,
    hudY: insets.top,
    timerX: colX + colW / 2,
    timerY: insets.top + 56,
    wordPreviewX: colX + colW / 2,
    wordPreviewY: previewY,
    previewFits: true,
    controlX: colX,
    controlY,
    controlWidth,
    controlHeight: CONTROL_HEIGHT,
    controlGap,
    keyboardX: colX,
    keyboardY,
    keyboardWidth: colWidth,
    keyboardRows: keyboard.rows,
    keyboard,
    keyboardFits,
    fits,
    unfitReason: fits ? null : (unfitReason ?? 'board-too-wide'),
  };
}

/** Низкий альбом: стопка (поле над клавиатурой) или боковая раскладка — что даёт поле крупнее или хоть что-то помещает. */
function pickLowLandscape(input: GameLayoutInput): BranchLayout {
  const stacked = layoutLandscapeCompact(input);
  const side = layoutLandscapeSide(input);
  return side.fits && (!stacked.fits || side.cellSize > stacked.cellSize) ? side : stacked;
}

/**
 * Низкий альбом (полоса браузера съедает высоту): поле слева на всю доступную высоту,
 * справа колонка с подсказкой, клавиатурой и кнопками; карточки игроков сверху.
 */
function layoutLandscapeSide(input: GameLayoutInput): BranchLayout {
  const { width, height, boardSize, insets, controlCount } = input;
  const innerW = width - insets.left - insets.right;
  const innerH = height - insets.top - insets.bottom;
  const hudH = 42;
  const availH = innerH - hudH - 2 * PAD;
  const rawCell = Math.min(Math.floor(availH / boardSize), Math.floor((innerW * 0.5) / boardSize));
  const boardFits = rawCell >= MIN_CELL_COMPACT;
  const cellSize = boardFits ? Math.min(MAX_CELL, rawCell) : Math.max(1, rawCell);
  const boardPx = cellSize * boardSize;
  const boardX = insets.left + PAD;
  const boardY = insets.top + hudH + PAD;
  const colX = boardX + boardPx + 16;
  const colW = Math.max(0, width - insets.right - PAD - colX);
  const controlGap = 8;
  const perButton = Math.floor((colW - controlGap * (controlCount - 1)) / controlCount);
  const controlWidth = Math.min(118, Math.max(1, perButton));
  const buttonsFit = perButton >= 40;
  const controlY = boardY + boardPx - CONTROL_COMPACT;
  const total = controlWidth * controlCount + controlGap * (controlCount - 1);
  const controlX = colX + Math.max(0, Math.floor((colW - total) / 2));
  const previewY = boardY;
  const keyboardY = previewY + 26;
  const keyboardMaxH = controlY - keyboardY - KEYBOARD_GAP;
  const fitted = fitKeyboard(colW, keyboardMaxH);
  const keyboard = fitted ?? keyboardMetricsFor(colW, SQUARE_ROWS);
  const keyboardFits = fitted !== null && keyboard.rowWidth <= colW && keyboard.height <= keyboardMaxH;
  const fits = boardFits && colW >= 200 && buttonsFit && keyboardFits;
  return {
    orientation: 'landscape-side',
    cellSize,
    boardX,
    boardY,
    hudY: insets.top,
    timerX: width / 2,
    timerY: insets.top + 4,
    wordPreviewX: colX + colW / 2,
    wordPreviewY: previewY,
    previewFits: true,
    controlX,
    controlY,
    controlWidth,
    controlHeight: CONTROL_COMPACT,
    controlGap,
    keyboardX: colX,
    keyboardY,
    keyboardWidth: colW,
    keyboardRows: keyboard.rows,
    keyboard,
    keyboardFits,
    fits,
    unfitReason: fits ? null : boardFits ? 'board-too-wide' : 'board-too-tall',
  };
}

function layoutLandscapeCompact(input: GameLayoutInput): BranchLayout {
  const { width, height, boardSize, insets, controlCount } = input;
  const innerW = width - insets.left - insets.right;
  const kbdH = 2 * KEY_H_COMPACT + KEY_GAP_COMPACT;
  const availH =
    height - insets.top - insets.bottom - HUD_COMPACT - CONTROL_COMPACT - kbdH - 4 * PAD;
  const rawCell = Math.min(Math.floor(availH / boardSize), Math.floor((innerW - 2 * PAD) / boardSize));
  const keyboard = keyboardMetricsFor(innerW, COMPACT_ROWS);
  const keyboardFits = keyboard.rowWidth <= innerW && keyboard.keyWidth >= MIN_KEY_W_SOFT;
  const boardFits = rawCell >= MIN_CELL_COMPACT;
  const fits = boardFits && keyboardFits;
  const cellSize = boardFits ? rawCell : Math.max(1, rawCell);
  const boardPx = cellSize * boardSize;
  const boardY = insets.top + HUD_COMPACT + PAD;
  const boardX = Math.max(insets.left, Math.floor((width - boardPx) / 2));
  const keyboardY = boardY + boardPx + PAD;
  const controlY = keyboardY + kbdH + PAD;
  const controlGap = 8;
  const keyboardWidth = Math.max(0, innerW);
  const controlWidth = controlWidthFor(keyboardWidth - 16, controlCount, controlGap);
  const total = controlWidth * controlCount + controlGap * (controlCount - 1);
  const controlX = Math.max(insets.left, Math.floor((width - total) / 2));

  return {
    orientation: 'landscape-compact',
    cellSize,
    boardX,
    boardY,
    hudY: insets.top,
    timerX: width / 2,
    timerY: insets.top + 4,
    wordPreviewX: width / 2,
    wordPreviewY: keyboardY - 4,
    previewFits: false,
    controlX,
    controlY,
    controlWidth,
    controlHeight: CONTROL_COMPACT,
    controlGap,
    keyboardX: insets.left,
    keyboardY,
    keyboardWidth,
    keyboardRows: COMPACT_ROWS,
    keyboard,
    keyboardFits,
    fits,
    unfitReason: fits ? null : boardFits ? 'board-too-wide' : 'board-too-tall',
  };
}
