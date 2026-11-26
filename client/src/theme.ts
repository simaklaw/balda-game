/** Палитры тёмной и светлой темы и управление активной темой. */

export interface Palette {
  bg: number;
  panel: number;
  panelBorder: number;
  accent: number;
  accentDark: number;
  ai: number;
  cell: number;
  cellBorder: number;
  cellEmpty: number;
  cellNew: number;
  cellPath: number;
  text: number;
  textDim: number;
  letterText: number;
  danger: number;
  success: number;
  /** Цвет игрока в HUD (у соперника — ai). */
  player: number;
  /** Золото: выделения, заголовок, кольцо новой буквы. */
  gold: number;
  /** Нижняя грань фишки (объём). */
  tileEdge: number;
  /** Центр фонового свечения. */
  bgGlow: number;
  /** Рама доски (орех) и её кромка (латунь). */
  frame: number;
  frameEdge: number;
  /** Перламутровый отлив: три тона градиента (шампань → розовое золото → лаванда). */
  sheen: readonly [number, number, number];
}

export type ThemeKind = 'dark' | 'light';

const DARK_A: Palette = {
  // «Ночная типография»: чернильный баклажан, слоновая бумага, шампань, рубин и перламутр.
  bg: 0x08060c,
  panel: 0x241c30,
  panelBorder: 0x4a3b57,
  accent: 0xa51f40,
  accentDark: 0x6a1129,
  ai: 0xbba9dc,
  cell: 0xf2e9d7,
  cellBorder: 0xd9cbb0,
  cellEmpty: 0x110c17,
  cellNew: 0xc72c4e,
  cellPath: 0xdcb46c,
  text: 0xf3eadb,
  textDim: 0xa59bb0,
  letterText: 0x17121a,
  danger: 0xff8493,
  success: 0x93d4ac,
  player: 0xe6c98a,
  gold: 0xe6c98a,
  tileEdge: 0xb4a283,
  bgGlow: 0x2b1733,
  frame: 0x33253c,
  frameEdge: 0xbb9c62,
  sheen: [0xf2d89a, 0xe9a8bb, 0xb7a2ea],
};

const LIGHT_A: Palette = {
  // Дневная версия: жемчуг и шампань, глубокий рубин и аметист для акцентов.
  bg: 0xe8dfd6,
  panel: 0xfbf6ee,
  panelBorder: 0xcdb9a3,
  accent: 0x9d1d3d,
  accentDark: 0x6c1229,
  ai: 0x5b4a7c,
  cell: 0xfffaf0,
  cellBorder: 0xdccfb6,
  cellEmpty: 0x2b2230,
  cellNew: 0xa81f40,
  cellPath: 0xb98a3a,
  text: 0x1e1721,
  textDim: 0x655a6b,
  letterText: 0x17121a,
  danger: 0xa81f40,
  success: 0x35704c,
  player: 0x9d1d3d,
  gold: 0x8a6626,
  tileEdge: 0xc7b793,
  bgGlow: 0xf8f0ea,
  frame: 0x3b2d40,
  frameEdge: 0xc4a46a,
  sheen: [0xd9b36a, 0xd68aa2, 0x8f78c9],
};


// ВРЕМЕННО (только для сравнительных скриншотов): палитра B из плана дизайна, ?pal=B.
const DARK_B: Palette = {
  bg: 0x101112, panel: 0x2b2e32, panelBorder: 0x4e5359, accent: 0xe2452b, accentDark: 0xb8331e, ai: 0x8fa3b0,
  cell: 0xf2efe8, cellBorder: 0xd8d4cb, cellEmpty: 0x0a0b0c, cellNew: 0xe2452b, cellPath: 0xc8c4bc,
  text: 0xedeae3, textDim: 0x9ea3a7, letterText: 0x141618, danger: 0xe2452b, success: 0x6fbf8a,
  player: 0xc8c4bc, gold: 0xc8c4bc, tileEdge: 0x7a7f84, bgGlow: 0x1a1d20, frame: 0x3c4045, frameEdge: 0x8a8f94,
  sheen: [0xc8c4bc, 0xc8c4bc, 0xc8c4bc],
};
const LIGHT_B: Palette = {
  bg: 0xdad5ca, panel: 0xf2efe8, panelBorder: 0xa9a296, accent: 0xc1341c, accentDark: 0x9e2814, ai: 0x5a6b78,
  cell: 0xfaf8f3, cellBorder: 0xe2ded5, cellEmpty: 0xc6c0b2, cellNew: 0xc1341c, cellPath: 0x6e7377,
  text: 0x141618, textDim: 0x565b5f, letterText: 0x141618, danger: 0xc1341c, success: 0x3f7a55,
  player: 0x6e7377, gold: 0x6e7377, tileEdge: 0x8a8f93, bgGlow: 0xe8e4da, frame: 0xbeb8aa, frameEdge: 0x8a8f93,
  sheen: [0x6e7377, 0x6e7377, 0x6e7377],
};
const PAL_B = typeof location !== 'undefined' && location.search.includes('pal=B');
export const DARK: Palette = PAL_B ? DARK_B : DARK_A;
export const LIGHT: Palette = PAL_B ? LIGHT_B : LIGHT_A;

let current: Palette = DARK;

/** Активная палитра. Все компоненты читают цвета через этот геттер. */
export function palette(): Palette {
  return current;
}

export function themeKind(): ThemeKind {
  return current === DARK ? 'dark' : 'light';
}

export function setTheme(kind: ThemeKind): void {
  current = kind === 'dark' ? DARK : LIGHT;
}

/**
 * UI: кнопки, подписи, статусы, история — гротеск, читается на 12–14 px.
 * Системный стек (Roboto/SF/Segoe со всей кириллицей) без загрузки файлов;
 * "Golos Text" подхватится первым, если его файл будет добавлен в public/fonts.
 */
export const UI_FONT =
  '"Golos Text", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
/** Алиас UI_FONT для обратной совместимости. */
export const FONT_FAMILY = UI_FONT;
/** Буквы фишек и заголовок: «книжная» гарнитура, есть на всех платформах. */
export const LETTER_FONT = '"Plex Serif", Georgia, "Times New Roman", serif';
/** Заголовки и счёт: наклонный жирный Lora. */
export const DISPLAY_FONT = '"Lora", Georgia, serif';

/** Относительная яркость цвета 0..1 (для выбора цвета текста на заливке). */
export function luminance(color: number): number {
  const ch = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch((color >> 16) & 255) + 0.7152 * ch((color >> 8) & 255) + 0.0722 * ch(color & 255);
}

/** Смешать цвет с чёрным (amount<0) или белым (amount>0): amount в [-1, 1]. */
export function shade(color: number, amount: number): number {
  const target = amount < 0 ? 0 : 255;
  const t = Math.min(1, Math.abs(amount));
  const mix = (c: number): number => Math.round(c + (target - c) * t);
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255);
}

const hex = (c: number): string => '#' + c.toString(16).padStart(6, '0');

/** CSS-фон страницы: мягкое свечение в центре, синхронно с темой. */
export function pageBackground(): string {
  const p = current;
  return 'radial-gradient(ellipse at 50% 38%, ' + hex(p.bgGlow) + ' 0%, ' + hex(p.bg) + ' 70%)';
}

/** Линейная интерполяция двух цветов, t в [0, 1]. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (shift: number): number => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * k);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Контраст WCAG между двумя цветами (1…21). */
export function contrastRatio(a: number, b: number): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const INK = 0x1a1509;
const IVORY = 0xf6efdc;

/** Цвет подписи на заливке: тот из двух (чернила/слоновая кость), у кого контраст выше. */
export function textColorOn(fill: number): number {
  return contrastRatio(INK, fill) >= contrastRatio(IVORY, fill) ? INK : IVORY;
}
