import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { UI_FONT, palette } from '../theme';

export interface WordEntry {
  word: string;
  points: number;
}

const ROW_H = 24;
const HEAD_H = 26;

/**
 * Колонка слов игрока рядом с его карточкой: слова партии с очками, новое — внизу,
 * список листается пальцем/колесом, нажатие на слово открывает толкование.
 */
export class WordsColumn extends Container {
  private readonly frame = new Graphics();
  private readonly head: Text;
  private readonly viewport = new Container();
  private readonly content = new Container();
  private readonly mask_ = new Graphics();
  private readonly bar = new Graphics();
  private entries: WordEntry[] = [];
  private w = 0;
  private h = 0;
  private scrollY = 0;
  private stick = true;
  private dragY: number | null = null;
  private dragMoved = 0;

  constructor(
    private title: string,
    private readonly accent: () => number,
    private readonly onWord: (word: string) => void,
  ) {
    super();
    this.head = new Text({
      text: title,
      style: { fontFamily: UI_FONT, fontSize: 11, fontWeight: '600', letterSpacing: 1.5, fill: palette().textDim },
    });
    this.head.anchor.set(0, 0.5);
    this.viewport.eventMode = 'static';
    this.viewport.addChild(this.content, this.mask_, this.bar);
    this.content.mask = this.mask_;
    this.addChild(this.frame, this.head, this.viewport);
    this.viewport.on('pointerdown', (e) => {
      this.dragY = e.global.y;
      this.dragMoved = 0;
    });
    this.viewport.on('globalpointermove', (e) => {
      if (this.dragY === null) return;
      const d = e.global.y - this.dragY;
      this.dragY = e.global.y;
      this.dragMoved += Math.abs(d);
      if (this.dragMoved > 6) {
        this.scrollBy(-d);
        this.stick = this.scrollY >= this.maxScroll() - 1;
      }
    });
    const end = (e: { global: { y: number } }): void => {
      if (this.dragY !== null && this.dragMoved <= 6) this.tapAt(e.global.y);
      this.dragY = null;
    };
    this.viewport.on('pointerup', end);
    this.viewport.on('pointerupoutside', () => {
      this.dragY = null;
    });
    this.viewport.on('wheel', (e) => {
      this.scrollBy(e.deltaY);
      this.stick = this.scrollY >= this.maxScroll() - 1;
    });
  }

  private maxScroll(): number {
    return Math.max(0, this.entries.length * ROW_H - (this.h - HEAD_H - 8));
  }

  private scrollBy(d: number): void {
    this.scrollY = Math.min(this.maxScroll(), Math.max(0, this.scrollY + d));
    this.applyScroll();
  }

  private applyScroll(): void {
    this.content.y = -this.scrollY;
    this.bar.clear();
    const view = this.h - HEAD_H - 8;
    const total = this.entries.length * ROW_H;
    if (total > view && view > 0) {
      const bh = Math.max(20, (view * view) / total);
      const by = (this.scrollY / (total - view)) * (view - bh);
      this.bar.roundRect(this.w - 12, by, 3, bh, 1.5).fill({ color: palette().textDim, alpha: 0.6 });
    }
  }

  private tapAt(globalY: number): void {
    const local = this.viewport.toLocal({ x: 0, y: globalY });
    const i = Math.floor((local.y + this.scrollY) / ROW_H);
    const e = this.entries[i];
    if (e !== undefined && local.y >= 0) this.onWord(e.word);
  }

  setTitle(title: string): void {
    this.title = title;
    this.head.text = title;
  }

  setEntries(entries: readonly WordEntry[]): void {
    const grew = entries.length > this.entries.length;
    this.entries = entries.slice();
    this.redraw();
    if (grew && this.stick) this.scrollY = this.maxScroll();
    this.scrollY = Math.min(this.scrollY, this.maxScroll());
    this.applyScroll();
  }

  layout(x: number, y: number, w: number, h: number): void {
    this.position.set(x, y);
    this.w = w;
    this.h = h;
    this.frame.clear();
    this.frame
      .roundRect(0, 0, w, h, 8)
      .fill({ color: palette().panel, alpha: 0.55 })
      .stroke({ width: 1, color: palette().frameEdge, alpha: 0.5 });
    this.frame.rect(0, 0, 3, h).fill({ color: this.accent(), alpha: 0.9 });
    this.head.position.set(12, HEAD_H / 2 + 2);
    this.viewport.position.set(10, HEAD_H + 2);
    this.viewport.hitArea = new Rectangle(0, 0, w - 14, Math.max(0, h - HEAD_H - 8));
    this.mask_.clear().rect(0, 0, w - 14, Math.max(0, h - HEAD_H - 8)).fill({ color: 0xffffff });
    this.redraw();
    this.scrollY = Math.min(this.scrollY, this.maxScroll());
    this.applyScroll();
  }

  private redraw(): void {
    for (const c of this.content.removeChildren()) c.destroy();
    const P = palette();
    const innerW = this.w - 14;
    this.entries.forEach((e, i) => {
      const word = new Text({
        text: e.word.toUpperCase(),
        style: { fontFamily: UI_FONT, fontSize: 14, fontWeight: '600', fill: P.text },
      });
      word.anchor.set(0, 0.5);
      word.position.set(2, i * ROW_H + ROW_H / 2);
      // Длинное слово ужимается по ширине колонки.
      const room = innerW - 34;
      if (word.width > room) word.scale.set(room / word.width);
      const pts = new Text({
        text: '+' + e.points,
        style: { fontFamily: UI_FONT, fontSize: 12, fill: P.textDim },
      });
      pts.anchor.set(1, 0.5);
      pts.position.set(innerW - 4, i * ROW_H + ROW_H / 2);
      this.content.addChild(word, pts);
    });
    if (this.entries.length === 0) {
      const none = new Text({ text: 'пока нет слов', style: { fontFamily: UI_FONT, fontSize: 12, fill: P.textDim } });
      none.position.set(2, 4);
      this.content.addChild(none);
    }
  }
}
