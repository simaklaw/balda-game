import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DISPLAY_FONT, FONT_FAMILY, LETTER_FONT, UI_FONT } from '../src/theme';

describe('гарнитуры по ролям', () => {
  it('UI — гротеск, буквы и заголовки — антиква', () => {
    expect(UI_FONT).toMatch(/sans-serif$/);
    expect(LETTER_FONT).toMatch(/serif$/);
    expect(DISPLAY_FONT).toMatch(/serif$/);
    expect(FONT_FAMILY).toBe(UI_FONT);
  });

  it('все UI-компоненты используют UI_FONT, а не устаревший алиас', () => {
    const dir = new URL('../src/ui/', import.meta.url);
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      expect(readFileSync(new URL(f, dir), 'utf8'), f).not.toMatch(/\bFONT_FAMILY\b/);
    }
  });

  it('файлы шрифтов в сабсете: каждый < 32 КБ (было ~40 КБ)', () => {
    for (const f of ['PlexSerif-Bold.woff', 'Lora-BoldItalic.woff']) {
      const size = readFileSync(new URL('../public/fonts/' + f, import.meta.url)).length;
      expect(size, f).toBeLessThan(32 * 1024);
    }
  });
});
