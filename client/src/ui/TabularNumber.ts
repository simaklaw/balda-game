import { Container, Text } from 'pixi.js';
import type { TextStyleOptions } from 'pixi.js';
import { DISPLAY_FONT } from '../theme';

/**
 * Число с одинаковой шириной цифр (табличные цифры): счёт не «дёргается»
 * при переходе 9 → 10. Выравнивается по правому краю: начало координат — правая
 * граница, центр по вертикали.
 */
export class TabularNumber extends Container {
  private readonly digits: Text[] = [];
  private readonly advance: number;
  private value = -1;

  constructor(
    private readonly size: number,
    private color: number,
  ) {
    super();
    const probe = new Text({ text: '0', style: this.style() });
    let widest = 0;
    for (const d of '0123456789') {
      probe.text = d;
      widest = Math.max(widest, probe.width);
    }
    probe.destroy();
    this.advance = Math.ceil(widest);
    this.setValue(0);
  }

  private style(): TextStyleOptions {
    return {
      fontFamily: DISPLAY_FONT,
      fontSize: this.size,
      fontWeight: '700',
      fontStyle: 'italic',
      fill: this.color,
    };
  }

  setColor(color: number): void {
    this.color = color;
    for (const d of this.digits) d.style.fill = color;
  }

  setValue(value: number): void {
    const v = Math.max(0, Math.floor(value));
    if (v === this.value) return;
    this.value = v;
    const s = String(v);
    while (this.digits.length < s.length) {
      const t = new Text({ text: '', style: this.style() });
      t.anchor.set(0.5);
      this.addChild(t);
      this.digits.push(t);
    }
    this.digits.forEach((t, i) => {
      const ch = s[i] ?? '';
      t.visible = ch !== '';
      if (ch === '') return;
      t.text = ch;
      t.x = -(s.length - i) * this.advance + this.advance / 2;
    });
  }

  /** Ширина числа в пикселях. */
  get numberWidth(): number {
    return String(Math.max(0, this.value)).length * this.advance;
  }
}
