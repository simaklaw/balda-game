import { shade } from '../theme';
import { linearGradient } from './gradients';

/** Минимум Graphics, который нужен плите (Graphics ему удовлетворяет; тесту хватает записи вызовов). */
export interface SlabCanvas {
  roundRect(x: number, y: number, w: number, h: number, r: number): SlabCanvas;
  rect(x: number, y: number, w: number, h: number): SlabCanvas;
  moveTo(x: number, y: number): SlabCanvas;
  lineTo(x: number, y: number): SlabCanvas;
  fill(style: unknown): SlabCanvas;
  stroke(style: unknown): SlabCanvas;
}

/** Мягкая тень: 5 слоёв с убывающей альфой и тем же скруглением (вместо жёсткой ступеньки). */
export function softShadow(g: SlabCanvas, x: number, y: number, w: number, h: number, r: number, color = 0x000000): void {
  for (let i = 5; i >= 1; i--) {
    g.roundRect(x + i * 0.6, y + i * 1.1, w - i * 0.3, h - i * 0.3, r + i * 0.4).fill({ color, alpha: 0.07 });
  }
}

export interface SlabSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Высота боковой грани (общая высота плиты — h, лицо — h − lip). */
  lip: number;
  radius: number;
  /** Цвет лица. */
  face: number;
  /** Цвет боковой грани. */
  edge: number;
  /** Гнездо вместо выступающей плиты. */
  recessed?: boolean;
  /** Блик по верхней кромке (по умолчанию да). */
  highlight?: boolean;
  /** Своя вертикальная заливка лица [верх, низ] (кнопки: наведение/нажатие). */
  faceGradient?: readonly [number, number];
  /** Какие слои рисовать: основание (тень + грань), лицо или всё (по умолчанию). */
  layer?: 'all' | 'base' | 'face';
}

/**
 * Единый материальный элемент: фишка, гнездо, плита кнопки. Радиусы, грань и
 * блик согласованы, потому что считаются в одном месте.
 */
export function drawSlab(g: SlabCanvas, s: SlabSpec): void {
  if (s.recessed === true) {
    g.roundRect(s.x, s.y, s.w, s.h, s.radius).fill({ color: shade(s.face, -0.35) });
    g.rect(s.x + 2, s.y + 1, s.w - 4, Math.max(2, Math.round(s.h * 0.06))).fill({ color: 0x000000, alpha: 0.4 });
    g.rect(s.x + 3, s.y + s.h - 2, s.w - 6, 1).fill({ color: 0xffffff, alpha: 0.07 });
    return;
  }
  const layer = s.layer ?? 'all';
  const faceH = s.h - s.lip;
  if (layer !== 'face') {
    // тень
    softShadow(g, s.x - 1, s.y + s.lip + 1, s.w + 2, faceH, s.radius + 1);
    // грань со скосом: светлее сверху, темнее у основания
    g.roundRect(s.x, s.y + s.lip, s.w, faceH, s.radius).fill(
      linearGradient(true, [[0, s.edge], [1, shade(s.edge, -0.2)]]),
    );
  }
  if (layer !== 'base') {
    const [top, bottom] = s.faceGradient ?? [shade(s.face, 0.05), shade(s.face, -0.05)];
    // лицо, освещённое сверху
    g.roundRect(s.x, s.y, s.w, faceH, s.radius).fill(linearGradient(true, [[0, top], [1, bottom]]));
    if (s.highlight !== false) {
      g.moveTo(s.x + s.radius, s.y + 1)
        .lineTo(s.x + s.w - s.radius, s.y + 1)
        .stroke({ width: 1, color: 0xffffff, alpha: 0.4 });
    }
  }
}
