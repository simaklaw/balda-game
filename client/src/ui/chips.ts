import { Container, Graphics, Ticker } from 'pixi.js';
import { sound } from '../audio/Sound';
import { palette, shade } from '../theme';
import { chipCount } from './chipCount';
import { prefersReducedMotion } from './spring';

export interface Point {
  x: number;
  y: number;
}

interface Chip {
  g: Graphics;
  t: number;
  delay: number;
  cx: number;
  cy: number;
  spin: number;
}

const DURATION = 0.52;

/**
 * Перелёт заготовок от карточки проигравшего к победителю. Очки в Балде не
 * переходят — счёт проигравшего не меняется, растёт только бейдж победителя
 * (onLand вызывается по мере прилёта). Один Ticker; при «уменьшить анимации»
 * итог показывается мгновенно.
 */
export function transferChips(
  layer: Container,
  from: Point,
  to: Point,
  margin: number,
  onLand: (landed: number) => void,
  onDone?: () => void,
): void {
  const n = chipCount(margin);
  if (n === 0) {
    onDone?.();
    return;
  }
  if (prefersReducedMotion()) {
    for (let i = 1; i <= n; i++) onLand(i);
    onDone?.();
    return;
  }
  const P = palette();
  const r = 7;
  const chips: Chip[] = Array.from({ length: n }, (_, i) => {
    const g = new Graphics()
      .circle(0, 0, r)
      .fill({ color: P.gold })
      .circle(0, 0, r)
      .stroke({ width: 1, color: shade(P.gold, -0.35) })
      .circle(0, -r * 0.25, r * 0.62)
      .fill({ color: shade(P.gold, 0.22), alpha: 0.5 })
      .rect(-r * 0.5, -0.5, r, 1)
      .fill({ color: shade(P.gold, -0.4), alpha: 0.6 });
    g.position.set(from.x + (Math.random() - 0.5) * 18, from.y + (Math.random() - 0.5) * 8);
    g.alpha = 0;
    layer.addChild(g);
    return {
      g,
      t: 0,
      delay: i * 0.045,
      // У каждой заготовки своя дуга.
      cx: (from.x + to.x) / 2 + (Math.random() - 0.5) * 60,
      cy: Math.min(from.y, to.y) - 70 - Math.random() * 55,
      spin: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 3),
    };
  });

  let landed = 0;
  const tick = (tk: Ticker): void => {
    const dt = Math.min(0.05, tk.deltaMS / 1000);
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i];
      if (c === undefined) continue;
      if (c.g.destroyed) {
        chips.splice(i, 1);
        continue;
      }
      c.t += dt;
      if (c.t < c.delay) continue;
      const p = Math.min(1, (c.t - c.delay) / DURATION);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const u = 1 - e;
      c.g.x = u * u * from.x + 2 * u * e * c.cx + e * e * to.x;
      c.g.y = u * u * from.y + 2 * u * e * c.cy + e * e * to.y;
      c.g.rotation = e * c.spin;
      c.g.scale.set(1 - 0.3 * Math.sin(Math.PI * e));
      c.g.alpha = Math.min(1, p * 8);
      if (p >= 1) {
        c.g.destroy();
        chips.splice(i, 1);
        landed++;
        // Звон не нарастает по громкости, растёт только по высоте.
        sound.play('select', landed);
        onLand(landed);
      }
    }
    if (chips.length === 0) {
      Ticker.shared.remove(tick);
      onDone?.();
    }
  };
  Ticker.shared.add(tick);
}
