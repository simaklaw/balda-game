import { Container, Graphics, Text } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { UI_FONT, palette } from '../theme';

const LIFE_MS = 2800;
const FADE_MS = 450;

/** Пузырёк с фразой-реакцией над доской: появляется у стороны игрока, гаснет сам. */
export class ReactionBubble extends Container {
  private until = 0;

  constructor(private readonly ticker: Ticker) {
    super();
    this.visible = false;
    this.eventMode = 'none';
    this.ticker.add(this.tick, this);
  }

  /** side: 0 — вы (слева), 1 — соперник (справа); left/right — границы, между которыми прижимается пузырёк. */
  show(text: string, side: 0 | 1, left: number, right: number, y: number): void {
    this.removeChildren().forEach((c) => c.destroy({ children: true }));
    const P = palette();
    const color = side === 0 ? P.player : P.ai;
    const t = new Text({ text, style: { fontFamily: UI_FONT, fontSize: 15, fontWeight: '600', fill: P.text } });
    const w = Math.ceil(t.width) + 24;
    const h = 34;
    const g = new Graphics().roundRect(0, 0, w, h, 12).fill({ color: P.panel }).stroke({ width: 2, color });
    t.position.set(12, (h - t.height) / 2);
    this.addChild(g, t);
    this.position.set(side === 0 ? left : Math.max(left, right - w), y);
    this.alpha = 1;
    this.visible = true;
    this.until = performance.now() + LIFE_MS;
  }

  private tick(): void {
    if (!this.visible) return;
    const left = this.until - performance.now();
    if (left <= 0) this.visible = false;
    else this.alpha = Math.min(1, left / FADE_MS);
  }

  override destroy(options?: Parameters<Container['destroy']>[0]): void {
    this.ticker.remove(this.tick, this);
    super.destroy(options);
  }
}
