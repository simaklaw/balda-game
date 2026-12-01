import { describe, expect, it } from 'vitest';
import { DARK, LIGHT, contrastRatio, luminance, textColorOn } from '../src/theme';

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
  });
  it('лист светлый в обеих темах, линии клетки видны, буква читается на бумаге', () => {
    if (_name === 'тёмная') {
      // Ночью лист графитовый и слит с фоном; светлыми остаются только литеры.
      expect(luminance(P.sheet)).toBeLessThan(0.05);
      expect(Math.abs(luminance(P.sheet) - luminance(P.bg))).toBeLessThan(0.05);
      expect(contrastRatio(P.cell, P.sheet)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(P.sheetLine, P.sheet)).toBeGreaterThanOrEqual(2.5);
    } else {
      expect(luminance(P.sheet)).toBeGreaterThan(0.8);
      expect(luminance(P.sheetShade)).toBeGreaterThan(0.7);
      expect(contrastRatio(P.sheetLine, P.sheet)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(P.letterText, P.sheet)).toBeGreaterThanOrEqual(7);
    }
    expect(contrastRatio(P.tileEdge, P.sheet)).toBeGreaterThanOrEqual(3);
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
  it('подпись на заливке читается (≥ 4.5:1)', () => {
    for (const fill of [P.accent, P.accentDark, P.panel]) {
      expect(contrastRatio(textColorOn(fill), fill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('акцент апельсин', () => {
  it('точные значения владельца', () => {
    expect(DARK.accent).toBe(0xff7a18);
    expect(LIGHT.accent).toBe(0xa6480c);
  });
  it('тон 25° ± 3°, разница между темами ≤ 3°', () => {
    expect(Math.abs(hue(DARK.accent) - 25)).toBeLessThanOrEqual(3);
    expect(Math.abs(hue(LIGHT.accent) - 25)).toBeLessThanOrEqual(3);
    expect(Math.abs(hue(DARK.accent) - hue(LIGHT.accent))).toBeLessThanOrEqual(3);
  });
  it('ночью подпись чернильная (белая на ярком апельсине — 2.6:1), днём светлая', () => {
    expect(textColorOn(DARK.accent)).toBe(0x1a1509);
    expect(textColorOn(LIGHT.accent)).toBe(0xfff8f0);
  });
});
