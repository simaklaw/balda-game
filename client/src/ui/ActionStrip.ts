import { Container } from 'pixi.js';
import { palette } from '../theme';
import { Button } from './Button';

export type HintTier = 'cell' | 'letter' | 'word';

const TIERS: readonly { id: HintTier; label: string }[] = [
  { id: 'cell', label: 'Клетка' },
  { id: 'letter', label: 'Буква' },
  { id: 'word', label: 'Слово' },
];

export const STRIP_HEIGHT = 38;
const GAP = 6;
const SIDE_GAP = 12;

export interface ActionStripOptions {
  /** Секунды добавки времени по предложениям; пусто — группа скрыта (безлимитный режим). */
  timeSeconds: readonly number[];
  onHint: (tier: HintTier) => void;
  onTime: (index: number) => void;
}

/** Цена на кнопке видна в момент решения: число фишек («0 ф.» — бесплатно). */
export const priceCaption = (cost: number): string => cost + ' ф.';

/** Полоса над полем: три подсказки с ценой слева, добавление времени справа. */
export class ActionStrip extends Container {
  private readonly hints: Button[];
  private readonly times: Button[];

  constructor(private readonly options: ActionStripOptions) {
    super();
    this.hints = TIERS.map(
      (t) =>
        new Button({
          caption: t.label + '\n0 ф.',
          sfx: 'open',
          width: 60,
          height: STRIP_HEIGHT,
          color: palette().panel,
          fontSize: 11,
          onTap: () => options.onHint(t.id),
        }),
    );
    this.times = options.timeSeconds.map(
      (s, i) =>
        new Button({
          caption: '+' + s + ' с',
          sfx: 'open',
          width: 46,
          height: STRIP_HEIGHT,
          color: palette().panel,
          fontSize: 11,
          onTap: () => options.onTime(i),
        }),
    );
    this.addChild(...this.hints, ...this.times);
  }

  /** Обновить цены: стоимость подсказки и стоимости предложений времени. */
  setPrices(hintCost: number, timeCosts: readonly number[]): void {
    const price = priceCaption(hintCost);
    this.hints.forEach((b, i) => b.setCaption(TIERS[i]!.label + '\n' + price));
    this.times.forEach((b, i) => b.setCaption('+' + this.options.timeSeconds[i] + ' с\n' + priceCaption(timeCosts[i] ?? 0)));
  }

  setEnabled(value: boolean): void {
    for (const b of [...this.hints, ...this.times]) b.setEnabled(value);
  }

  /** Раскладка по ширине колонки: подсказки у левого края, время — у правого. */
  layoutIn(width: number): void {
    const nh = this.hints.length;
    const nt = this.times.length;
    const n = nh + nt;
    const gaps = GAP * (nh - 1) + (nt > 0 ? GAP * (nt - 1) + SIDE_GAP : 0);
    const bw = Math.max(36, Math.min(nt > 0 ? 66 : 80, Math.floor((width - gaps) / n)));
    let x = 0;
    for (const b of this.hints) {
      b.setWidth(bw);
      b.position.set(x, 0);
      x += bw + GAP;
    }
    let tx = width - (nt * bw + (nt - 1) * GAP);
    for (const b of this.times) {
      b.setWidth(bw);
      b.position.set(tx, 0);
      tx += timeW + GAP;
    }
  }
}
