import { describe, expect, it } from 'vitest';
import {
  COMPACT_ROWS,
  computeGameLayout,
  fitKeyboard,
  keyboardMetricsFor,
  keyboardRowsFor,
  MAX_CELL,
  MIN_CELL,
  MIN_CELL_COMPACT,
  MIN_KEY_W,
  KEYBOARD_GAP,
  PORTRAIT_ROWS,
  SQUARE_ROWS,
} from '../src/ui/layout';
import type { SafeInsets } from '../src/ui/safeArea';

const NO_INSETS: SafeInsets = { top: 0, bottom: 0, left: 0, right: 0 };
const PHONE_INSETS: SafeInsets = { top: 47, bottom: 34, left: 0, right: 0 };
const TABLET_INSETS: SafeInsets = { top: 24, bottom: 20, left: 20, right: 20 };

const SCREENS: readonly { width: number; height: number; insets: SafeInsets }[] = [
  { width: 320, height: 568, insets: NO_INSETS },
  { width: 320, height: 568, insets: PHONE_INSETS },
  { width: 360, height: 640, insets: NO_INSETS },
  { width: 390, height: 844, insets: PHONE_INSETS },
  { width: 568, height: 320, insets: NO_INSETS },
  { width: 568, height: 340, insets: NO_INSETS },
  { width: 640, height: 360, insets: NO_INSETS },
  { width: 640, height: 360, insets: PHONE_INSETS },
  { width: 667, height: 375, insets: NO_INSETS },
  { width: 736, height: 414, insets: NO_INSETS },
  { width: 844, height: 390, insets: PHONE_INSETS },
  { width: 768, height: 1024, insets: TABLET_INSETS },
  { width: 1024, height: 768, insets: TABLET_INSETS },
  { width: 1280, height: 800, insets: NO_INSETS },
];

describe('computeGameLayout — инварианты',
  () => {
  for (const screen of SCREENS) {
    for (const boardSize of [3, 5, 7] as const) {
      for (const controlCount of [3, 4] as const) {
        const label = `${screen.width}x${screen.height} поле ${boardSize} кнопок ${controlCount}`;
        it(label, () => {
          const innerW = screen.width - screen.insets.left - screen.insets.right;
          const layout = computeGameLayout({
            width: screen.width,
            height: screen.height,
            boardSize,
            insets: screen.insets,
            keyboardHeight: keyboardMetricsFor(innerW, PORTRAIT_ROWS).height,
            controlCount,
          });
          const kb = layout.keyboard; // единый источник истины

          if (!layout.fits) {
            expect(layout.unfitReason).not.toBeNull();
            return;
          }

          expect(layout.unfitReason).toBeNull();
          const minCell = layout.orientation === 'landscape-compact' || layout.orientation === 'landscape-side' ? MIN_CELL_COMPACT : MIN_CELL;
          expect(layout.cellSize).toBeGreaterThanOrEqual(minCell);
          expect(layout.cellSize).toBeLessThanOrEqual(MAX_CELL);

          const boardPx = layout.cellSize * boardSize;
          const rects = [layout.wordsLeft, layout.wordsRight, layout.wordsBelow?.left, layout.wordsBelow?.right];
          for (const r of rects) {
            if (r === undefined) continue;
            expect(r.h).toBeGreaterThanOrEqual(0);
            expect(r.x).toBeGreaterThanOrEqual(screen.insets.left);
            expect(r.x + r.w).toBeLessThanOrEqual(screen.width - screen.insets.right);
            expect(r.y + r.h).toBeLessThanOrEqual(screen.height - screen.insets.bottom);
          }
          if (layout.wordsBelow !== undefined) {
            const { left, right } = layout.wordsBelow;
            expect(left.y).toBeGreaterThanOrEqual(layout.boardY + layout.cellSize * boardSize);
            expect(left.y + left.h).toBeLessThanOrEqual(layout.controlY);
            expect(left.x + left.w).toBeLessThanOrEqual(right.x);
          }
          expect(layout.boardX).toBeGreaterThanOrEqual(screen.insets.left);
          expect(layout.boardX + boardPx).toBeLessThanOrEqual(screen.width - screen.insets.right);
          expect(layout.boardY + boardPx).toBeLessThanOrEqual(screen.height - screen.insets.bottom);
          expect(layout.controlY + layout.controlHeight).toBeLessThanOrEqual(
            screen.height - screen.insets.bottom,
          );
          expect(layout.keyboardY).toBeGreaterThanOrEqual(screen.insets.top);
          expect(layout.keyboardX).toBeGreaterThanOrEqual(screen.insets.left);
          // Ряд клавиатуры обязан влезать в отведённую ширину и в экран.
          expect(kb.rowWidth).toBeLessThanOrEqual(layout.keyboardWidth);
          expect(layout.keyboardX + kb.rowWidth).toBeLessThanOrEqual(
            screen.width - screen.insets.right,
          );
          expect(layout.keyboardFits).toBe(true);
          expect(layout.keyboardRows).toEqual(kb.rows);

          if (layout.orientation === 'portrait' || layout.orientation === 'desktop') {
            expect(layout.boardY + boardPx).toBeLessThanOrEqual(layout.keyboardY - KEYBOARD_GAP);
            expect(layout.keyboardY + kb.height).toBeLessThanOrEqual(layout.controlY);
          } else if (layout.orientation === 'landscape-wide') {
            expect(layout.keyboardX).toBeGreaterThanOrEqual(layout.boardX + boardPx);
            expect(kb.keyWidth).toBeGreaterThanOrEqual(MIN_KEY_W);
            expect(layout.keyboardY + kb.height).toBeLessThanOrEqual(layout.controlY);
          } else if (layout.orientation === 'landscape-side') {
            expect(layout.keyboardX).toBeGreaterThanOrEqual(layout.boardX + boardPx);
            expect(layout.keyboardY + kb.height).toBeLessThanOrEqual(layout.controlY);
            expect(layout.controlX).toBeGreaterThanOrEqual(layout.boardX + boardPx);
          } else {
            expect(layout.boardY + boardPx).toBeLessThanOrEqual(layout.keyboardY);
            expect(layout.keyboardRows).toHaveLength(2);
          }
        });
      }
    }
  }
});

describe('десктоп: одна центральная колонка', () => {
  for (const [w, h] of [[1280, 800], [1366, 768], [1920, 1080], [1100, 600]] as const) {
    for (const n of [3, 5, 7] as const) {
      it(`${w}x${h} поле ${n}`, () => {
        const l = computeGameLayout({
          width: w, height: h, boardSize: n, insets: NO_INSETS,
          keyboardHeight: keyboardMetricsFor(w, PORTRAIT_ROWS).height, controlCount: 4,
        });
        expect(l.orientation).toBe('desktop');
        expect(l.columnW).toBeLessThanOrEqual(520);
        expect(l.columnX * 2 + l.columnW).toBe(w); // колонка строго по центру окна
        const boardPx = l.cellSize * n;
        // всё внутри колонки и центрировано в ней
        expect(l.boardX).toBeGreaterThanOrEqual(l.columnX);
        expect(l.boardX + boardPx).toBeLessThanOrEqual(l.columnX + l.columnW);
        expect(Math.abs(l.boardX * 2 + boardPx - w)).toBeLessThanOrEqual(1);
        expect(l.keyboardX).toBeGreaterThanOrEqual(l.columnX);
        expect(l.keyboardX + l.keyboard.rowWidth).toBeLessThanOrEqual(l.columnX + l.columnW);
        const controls = l.controlWidth * 4 + l.controlGap * 3;
        expect(l.controlX).toBeGreaterThanOrEqual(l.columnX);
        expect(l.controlX + controls).toBeLessThanOrEqual(l.columnX + l.columnW);
        expect(l.timerX).toBe(w / 2);
        if (l.fits) expect(l.cellSize).toBeGreaterThanOrEqual(MIN_CELL);
      });
    }
  }

  it('1280×800 поле 5: лист не меньше 90 px клетка', () => {
    const l = computeGameLayout({
      width: 1280, height: 800, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(1280, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(l.cellSize).toBeGreaterThanOrEqual(90);
  });

  it('планшет 1024×768 остаётся landscape-wide', () => {
    const l = computeGameLayout({
      width: 1024, height: 768, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(1024, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(l.orientation).toBe('landscape-wide');
    expect(l.columnX).toBe(0);
    expect(l.columnW).toBe(1024);
  });
});

describe('полоса действий над полем', () => {
  for (const [w, h, ins] of [[390, 844, PHONE_INSETS], [360, 640, NO_INSETS], [1280, 800, NO_INSETS], [320, 568, NO_INSETS]] as const) {
    for (const n of [3, 5, 7] as const) {
      it(`${w}x${h} поле ${n}: полоса выше поля, ниже HUD, поле влезает`, () => {
        const l = computeGameLayout({
          width: w, height: h, boardSize: n, insets: ins, stripHeight: 38,
          keyboardHeight: keyboardMetricsFor(w - ins.left - ins.right, PORTRAIT_ROWS).height, controlCount: 4,
        });
        expect(l.stripY).toBeGreaterThanOrEqual(ins.top + 84);
        expect(l.boardY).toBeGreaterThanOrEqual(l.stripY + 38);
        if (l.fits) {
          expect(l.cellSize).toBeGreaterThanOrEqual(MIN_CELL);
          expect(l.boardY + l.cellSize * n).toBeLessThanOrEqual(l.keyboardY - KEYBOARD_GAP);
        }
      });
    }
  }

  it('без stripHeight раскладка прежняя и полосы нет', () => {
    const l = computeGameLayout({
      width: 390, height: 844, boardSize: 5, insets: PHONE_INSETS,
      keyboardHeight: keyboardMetricsFor(390, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(l.stripY).toBe(-1);
  });

  it('в ландшафтных раскладках полосы нет', () => {
    const l = computeGameLayout({
      width: 844, height: 390, boardSize: 5, insets: NO_INSETS, stripHeight: 38,
      keyboardHeight: keyboardMetricsFor(844, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(l.stripY).toBe(-1);
  });
});

describe('computeGameLayout — контрольные значения',
  () => {
  it('320×568 n=3/5/7',
    () => {
    for (const [n, cell, bottom, kby] of [
      [3, 92, 360, 368],
      [5, 55, 359, 368],
      [7, 39, 358, 368],
    ] as const) {
      const kb = keyboardMetricsFor(320);
      const layout = computeGameLayout({
        width: 320,
        height: 568,
        boardSize: n,
        insets: NO_INSETS,
        keyboardHeight: kb.height,
        controlCount: 4,
      });
      expect(layout.fits).toBe(true);
      expect(layout.cellSize).toBe(cell);
      expect(layout.boardY + layout.cellSize * n).toBe(bottom);
      expect(layout.keyboardY).toBe(kby);
    }
  });

  it('landscape compact and wide',
    () => {
    const c = computeGameLayout({
      width: 568, height: 320, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(568).height, controlCount: 4,
    });
    // Боковая раскладка даёт поле крупнее стопки (27).
    expect(c.orientation).toBe('landscape-side');
    expect(c.cellSize).toBeGreaterThan(27);

    const w = computeGameLayout({
      width: 1024, height: 768, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(1024).height, controlCount: 4,
    });
    expect(w.orientation).toBe('landscape-wide');
    // На планшете по краям встают колонки слов, поле при этом не уменьшается.
    expect(w.cellSize).toBeGreaterThanOrEqual(94);
    expect(w.wordsLeft).toBeDefined();
    expect(w.wordsRight).toBeDefined();
    expect(w.keyboardX).toBeGreaterThanOrEqual(w.boardX + w.cellSize * 5);
  });

  it('колонки слов: есть на телефоне 844×390 и не лезут в клавиатуру; на 640×360 их нет', () => {
    const phone = computeGameLayout({
      width: 844, height: 390, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(844, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(phone.fits).toBe(true);
    expect(phone.wordsLeft).toBeDefined();
    expect(phone.wordsRight).toBeDefined();
    const wl = phone.wordsLeft;
    const wr = phone.wordsRight;
    if (wl === undefined || wr === undefined) throw new Error('нет колонок');
    expect(wl.x + wl.w).toBeLessThanOrEqual(phone.boardX);
    expect(phone.keyboardX + phone.keyboard.rowWidth).toBeLessThanOrEqual(wr.x);
    expect(wr.x + wr.w).toBeLessThanOrEqual(844);
    expect(phone.keyboardFits).toBe(true);

    const small = computeGameLayout({
      width: 640, height: 360, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(640, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(small.wordsLeft).toBeUndefined();
  });

  it('портрет: слова под доской — между подсказкой и кнопками, не перекрывают их', () => {
    const l = computeGameLayout({
      width: 390, height: 844, boardSize: 5, insets: PHONE_INSETS,
      keyboardHeight: keyboardMetricsFor(390, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(l.orientation).toBe('portrait');
    const b = l.wordsBelow;
    if (b === undefined) throw new Error('нет колонок под доской');
    const boardBottom = l.boardY + l.cellSize * 5;
    expect(b.left.y).toBeGreaterThanOrEqual(boardBottom + 24);
    expect(b.left.y + b.left.h).toBeLessThanOrEqual(l.controlY);
    expect(b.left.x + b.left.w).toBeLessThanOrEqual(b.right.x);
    expect(b.right.x + b.right.w).toBeLessThanOrEqual(390);
  });

  it('десктоп: колонки слов начинаются на уровне доски и не выше неё', () => {
    const d = computeGameLayout({
      width: 1650, height: 1000, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(520, PORTRAIT_ROWS).height, controlCount: 4,
    });
    expect(d.orientation).toBe('desktop');
    const wl = d.wordsLeft;
    if (wl === undefined) throw new Error('нет колонок');
    expect(wl.y).toBe(d.boardY);
    expect(wl.h).toBeLessThanOrEqual(d.cellSize * 5);
  });

  it('keyboardRowsFor',
    () => {
    expect(keyboardRowsFor(498)).toHaveLength(3);
    expect(keyboardRowsFor(360)).toHaveLength(2);
  });
});

describe('keyboardMetricsFor',
  () => {
  it('высота 3 рядов',
    () => {
    for (const width of [320, 360, 390, 768, 1280]) {
      const m = keyboardMetricsFor(width);
      expect(m.keyWidth).toBeGreaterThanOrEqual(18);
      expect(m.keyHeight).toBeGreaterThanOrEqual(42);
      expect(m.height).toBe(3 * m.keyHeight + 2 * 5);
    }
  });
});

describe('регрессия: клавиатура за экраном в landscape-wide', () => {
  for (const [w, h, n, colW] of [
    [640, 360, 5, 299],
    [640, 360, 7, 297],
    [568, 340, 5, 252],
    [667, 375, 5, 311],
    [736, 414, 5, 345],
  ] as const) {
    it(`${w}x${h} поле ${n}`, () => {
      const l = computeGameLayout({
        width: w,
        height: h,
        boardSize: n,
        insets: NO_INSETS,
        keyboardHeight: keyboardMetricsFor(w, PORTRAIT_ROWS).height,
        controlCount: 4,
      });
      expect(l.orientation).toBe('landscape-wide');
      expect(l.keyboardWidth).toBe(colW);
      expect(l.keyboard.rowWidth).toBeLessThanOrEqual(colW);
      expect(l.keyboardX + l.keyboard.rowWidth).toBeLessThanOrEqual(w);
      expect(l.keyboard.keyWidth).toBeGreaterThanOrEqual(MIN_KEY_W);
      expect(l.keyboardFits).toBe(true);
      expect(l.fits).toBe(true);
    });
  }
});

describe('раскладки клавиатуры', () => {
  it('все содержат ровно 32 буквы без «ё»', () => {
    const expected = new Set(PORTRAIT_ROWS.join(''));
    expect(expected.size).toBe(32);
    expect(expected.has('ё')).toBe(false);
    for (const rows of [PORTRAIT_ROWS, COMPACT_ROWS, SQUARE_ROWS]) {
      const joined = rows.join('');
      expect(joined.length).toBe(32);
      expect(new Set(joined)).toEqual(expected);
    }
  });

  it('fitKeyboard не клампит ширину вверх', () => {
    expect(fitKeyboard(200, 400)).toBeNull();
    const ok = fitKeyboard(299, 186);
    expect(ok).not.toBeNull();
    expect(ok!.rowWidth).toBeLessThanOrEqual(299);
    expect(ok!.keyWidth).toBeGreaterThanOrEqual(MIN_KEY_W);
  });

  it('keyboardMetricsFor считает по фактическим рядам и честно показывает переполнение', () => {
    const sq = keyboardMetricsFor(299, SQUARE_ROWS);
    expect(sq.rows).toHaveLength(4);
    expect(sq.rowWidth).toBeLessThanOrEqual(299);
    const tooNarrow = keyboardMetricsFor(299, COMPACT_ROWS);
    expect(tooNarrow.rowWidth).toBeLessThan(348);
    expect(keyboardMetricsFor(200, COMPACT_ROWS).keyWidth).toBeLessThan(18);
  });

  it('портретные метрики не изменились на привычных ширинах', () => {
    for (const [w, kw, kh] of [[320, 22, 42], [360, 25, 42], [390, 27, 42]] as const) {
      const m = keyboardMetricsFor(w);
      expect(m.keyWidth).toBe(kw);
      expect(m.keyHeight).toBe(kh);
    }
  });
});

describe('низкий альбом с полосой браузера', () => {
  it('телефон ~755x298: поле 5x5 помещается (раньше — «Поле не помещается»)', () => {
    const l = computeGameLayout({
      width: 755, height: 298, boardSize: 5, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(755).height, controlCount: 4,
    });
    expect(l.fits).toBe(true);
    expect(l.orientation).toBe('landscape-side');
    expect(l.cellSize).toBeGreaterThanOrEqual(40);
  });
  it('7x7 на 640x300 помещается или честно сообщает причину', () => {
    const l = computeGameLayout({
      width: 640, height: 300, boardSize: 7, insets: NO_INSETS,
      keyboardHeight: keyboardMetricsFor(640).height, controlCount: 4,
    });
    expect(l.fits || l.unfitReason !== null).toBe(true);
  });
});
