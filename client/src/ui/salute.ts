import { Container, Graphics, Text, Ticker } from 'pixi.js';
import { LETTER_FONT, palette, shade } from '../theme';
import { prefersReducedMotion } from './spring';

interface Bit {
  view: Container;
  vx: number;
  vy: number;
  vr: number;
}

const LIFE = 2.2;

/**
 * Типографский салют: из-за верхнего края высыпаются литеры лучшего слова игрока,
 * падают, отскакивают от низа и гаснут. Один Ticker, не дольше 2,2 с; при
 * «уменьшить анимации» не запускается.
 */
export function letterSalute(layer: Container, screenW: number, screenH: number, word: string, cell: number): void {
  if (prefersReducedMotion() || word.length === 0) return;
  const P = palette();
  const size = Math.max(22, Math.min(cell * 0.8, 46));
  const letters = [...word.toUpperCase()].slice(0, 12);
  const bits: Bit[] = [];
  const floor = screenH - size * 0.6;

  letters.forEach((ch, i) => {
    const c = new Container();
    const face = new Graphics()
      .roundRect(-size / 2, -size / 2 + size * 0.14, size, size * 0.86, 3)
      .fill({ color: shade(P.tileEdge, -0.1) })
      .roundRect(-size / 2, -size / 2, size, size * 0.86, 3)
      .fill({ color: i % 3 === 0 ? P.gold : P.cell });
    const t = new Text({
      text: ch,
      style: { fontFamily: LETTER_FONT, fontWeight: '700', fontSize: Math.round(size * 0.56), fill: P.letterText },
    });
    t.anchor.set(0.5);
    t.y = -size * 0.06;
    c.addChild(face, t);
    c.x = screenW * (0.18 + 0.64 * Math.random());
    c.y = -size - Math.random() * 120;
    c.alpha = 0;
    layer.addChild(c);
    bits.push({ view: c, vx: (Math.random() - 0.5) * 90, vy: 60 + Math.random() * 120, vr: (Math.random() - 0.5) * 5 });
  });

  let elapsed = 0;
  const tick = (tk: Ticker): void => {
    const dt = Math.min(0.05, tk.deltaMS / 1000);
    elapsed += dt;
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      if (b === undefined) continue;
      if (b.view.destroyed) {
        bits.splice(i, 1);
        continue;
      }
      b.vy += 900 * dt;
      b.vx *= 1 - 0.6 * dt;
      b.view.x += b.vx * dt;
      b.view.y += b.vy * dt;
      b.view.rotation += b.vr * dt;
      b.view.alpha = Math.min(1, b.view.alpha + dt * 6);
      if (b.view.y > floor) {
        b.view.y = floor;
        b.vy *= -0.34;
        b.vx *= 0.6;
        b.vr *= 0.5;
        if (Math.abs(b.vy) < 40) b.vy = 0;
      }
      if (elapsed > 1.5) b.view.alpha = Math.max(0, 1 - (elapsed - 1.5) / 0.7);
      if (elapsed >= LIFE) {
        b.view.destroy({ children: true });
        bits.splice(i, 1);
      }
    }
    if (bits.length === 0) Ticker.shared.remove(tick);
  };
  Ticker.shared.add(tick);
}
