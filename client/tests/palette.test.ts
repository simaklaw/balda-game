import { describe, expect, it } from 'vitest';
import { DARK, LIGHT, contrastRatio, luminance, textColorOn } from '../src/theme';
import { ACCENTS } from '../src/variants';
import type { VariantId } from '../src/variants';

const hue = (c: number): number => {
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

describe.each([
  ['тёмная', DARK],
  ['светлая', LIGHT],
])('палитра: %s', (_name, P) => {
  it('поверхности различимы по яркости', () => {
    expect(Math.abs(luminance(P.panel) - luminance(P.bg))).toBeGreaterThanOrEqual(0.02);
    expect(Math.abs(luminance(P.frame) - luminance(P.panel))).toBeGreaterThanOrEqual(0.02);
    expect(Math.abs(luminance(P.panel) - luminance(P.cellEmpty))).toBeGreaterThanOrEqual(0.015);
  });
  it('текст и нетекстовые элементы выше порогов', () => {
    expect(contrastRatio(P.text, P.panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(P.textDim, P.panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(P.textDim, P.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(P.letterText, P.cell)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(P.accent, P.panel)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(P.tileEdge, P.cell)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(P.ai, P.panel)).toBeGreaterThanOrEqual(3);
  });
  it('один акцент: новая литера = акцент; перламутр — один тон', () => {
    expect(P.cellNew).toBe(P.accent);
    expect(new Set(P.sheen).size).toBe(1);
  });
  it('подпись на заливке акцента читается (≥ 4.5:1)', () => {
    for (const fill of [P.accent, P.accentDark, P.panel]) {
      expect(contrastRatio(textColorOn(fill), fill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe.each(Object.keys(ACCENTS) as VariantId[])('вариант акцента %s', (id) => {
  const a = ACCENTS[id];
  it('тон 22–32°, одинаков в обеих темах (±5°)', () => {
    expect(hue(a.hot)).toBeGreaterThanOrEqual(22);
    expect(hue(a.hot)).toBeLessThanOrEqual(33);
    expect(Math.abs(hue(a.hot) - hue(a.day))).toBeLessThanOrEqual(5);
  });
  it('подпись на оранжевом: тёмная ночью, читаемая днём (≥ 4.5:1), акцент виден на панели', () => {
    expect(contrastRatio(textColorOn(a.hot), a.hot)).toBeGreaterThanOrEqual(4.5);
    expect(textColorOn(a.hot)).toBe(0x1a1509); // белый на ярком апельсине — провал
    expect(contrastRatio(textColorOn(a.day), a.day)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(a.hot, DARK.panel)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(a.day, LIGHT.panel)).toBeGreaterThanOrEqual(3);
  });
});
