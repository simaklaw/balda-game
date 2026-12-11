import { Container } from 'pixi.js';
import { Button } from './Button';
import { keyboardMetricsFor, PORTRAIT_ROWS } from './layout';
import type { KeyboardMetrics } from './layout';
import { palette } from '../theme';


/**
 * Кастомная экранная клавиатура: 32 буквы (без «ё»), раскладка ЙЦУКЕН.
 * Решает ключевую проблему мобильных версий — системная клавиатура
 * никогда не появляется и не перекрывает игровое поле.
 * Перестраивается под новую ширину экрана (поворот) через setWidth.
 */
export class KeyboardView extends Container {
  private keys: Button[] = [];
  private keyboardHeightValue = 0;
  private readonly onLetter: (letter: string) => void;

  constructor(width: number, onLetter: (letter: string) => void) {
    super();
    this.onLetter = onLetter;
    this.build(keyboardMetricsFor(width, PORTRAIT_ROWS), width);
  }

  get keyboardHeight(): number {
    return this.keyboardHeightValue;
  }

  /** Применить готовые метрики из раскладки; width — ширина колонки, внутри которой центрируется ряд. */
  applyMetrics(m: KeyboardMetrics, width: number): void {
    if (
      this.keys.length > 0 &&
      Math.abs(width - this.builtWidth) < 0.5 &&
      m.rows.join('') === this.builtRows &&
      m.keyWidth === this.builtKeyW &&
      m.keyHeight === this.builtKeyH
    ) {
      return;
    }
    this.build(m, width);
  }

  private builtWidth = 0;
  private builtRows = '';
  private builtKeyW = 0;
  private builtKeyH = 0;

  private build(m: KeyboardMetrics, width: number): void {
    for (const key of this.keys) key.destroy({ children: true });
    this.removeChildren();
    this.keys = [];
    const { keyWidth, keyHeight, gap, rows } = m;
    this.builtWidth = width;
    this.builtRows = rows.join('');
    this.builtKeyW = keyWidth;
    this.builtKeyH = keyHeight;
    let y = 0;
    for (const row of rows) {
      const letters = row.split('');
      const rowWidth = letters.length * keyWidth + (letters.length - 1) * gap;
      let x = Math.max(0, Math.floor((width - rowWidth) / 2));
      for (const letter of letters) {
        const key = new Button({
          caption: letter.toUpperCase(),
          shape: 'tile',
          width: keyWidth,
          height: keyHeight,
          color: palette().panel,
          fontSize: Math.max(15, Math.floor(Math.min(keyHeight * 0.42, keyWidth * 0.62))),
          sfx: 'key',
          onTap: () => this.onLetter(letter),
        });
        key.position.set(x, y);
        this.addChild(key);
        this.keys.push(key);
        x += keyWidth + gap;
      }
      y += keyHeight + gap;
    }
    this.keyboardHeightValue = Math.max(0, y - gap);
  }
}
