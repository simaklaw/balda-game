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
  /** Лист в клетку: бумага всегда светлая, меняется только освещение комнаты. */
  sheet: number;
  sheetShade: number;
  sheetLine: number;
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

/**
 * Единственный акцент: апельсин, тон 25° ± 3°. Ночью яркий (подпись чернильная),
 * днём жжёный (подпись светлая). Темы меняют яркость, не тон.
 */
const ACCENT = {
  hot: 0xff7a18,
  hot2: 0xff9a45,
  hotDk: 0xd95f08,
  day: 0xa6480c,
  day2: 0xd06a1c,
  dayDk: 0x8f3f08,
} as const;

export const DARK: Palette = {
  // «Апельсин на графите»: холодный графит цеха, тёплая бумага литер, один апельсиновый акцент.
  bg: 0x14161a,
  panel: 0x2b2f35,
  panelBorder: 0x4a5058,
  accent: ACCENT.hot,
  accentDark: ACCENT.hotDk,
  ai: 0x7da3c9,
  cell: 0xf5f1e7,
  cellBorder: 0xe3ddcf,
  cellEmpty: 0x0b0d10,
  // Ночью лист — тот же графит, чуть светлее фона: поле влито в экран, светятся только литеры.
  sheet: 0x2d3238,
  sheetShade: 0x23272c,
  sheetLine: 0x6a737d,
  cellNew: ACCENT.hot,
  cellPath: 0xc8c4bc,
  text: 0xefece5,
  textDim: 0x9ba1a8,
  letterText: 0x15171b,
  danger: ACCENT.hot2,
  success: 0x5fa872,
  player: 0xc8c4bc,
  gold: 0xc8c4bc,
  tileEdge: 0x7c838a,
  bgGlow: 0x1e2126,
  frame: 0x3c4249,
  frameEdge: 0x8a9096,
  sheen: [0xc8c4bc, 0xc8c4bc, 0xc8c4bc],
};

export const LIGHT: Palette = {
  // Дневная версия: тёплый крем и коричневые чернила (палитра сайта студии), тот же апельсин, затемнённый.
  bg: 0xf6e4cf,
  panel: 0xfff9f2,
  panelBorder: 0xd9c4aa,
  accent: ACCENT.day,
  accentDark: ACCENT.dayDk,
  ai: 0x5a6b78,
  cell: 0xfffbf3,
  cellBorder: 0xe2d8c6,
  cellEmpty: 0xc9bfac,
  sheet: 0xfffdf6,
  sheetShade: 0xf2eada,
  sheetLine: 0x6e82a0,
  cellNew: ACCENT.day,
  cellPath: 0x5f6468,
  text: 0x321c04,
  textDim: 0x6b5238,
  letterText: 0x15171b,
  danger: ACCENT.dayDk,
  success: 0x35704c,
  player: 0x5f6468,
  gold: 0x5f6468,
  tileEdge: 0x8d8574,
  bgGlow: 0xfff9f2,
  frame: 0xbdb2a0,
  frameEdge: 0x45403a,
  sheen: [0x8a8478, 0x8a8478, 0x8a8478],
};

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
/** Светлая подпись для средних заливок: ярче слоновой кости (запасной вариант). */
const PAPER = 0xfff8f0;

/**
 * Цвет подписи на заливке: чернила или слоновая кость — у кого контраст выше;
 * если и он ниже 4.5:1 (средние тона), берётся ярко-светлая подпись.
 */
export function textColorOn(fill: number): number {
  const ink = contrastRatio(INK, fill);
  const ivory = contrastRatio(IVORY, fill);
  const best = Math.max(ink, ivory);
  if (best < 4.5 && contrastRatio(PAPER, fill) > best) return PAPER;
  return ink >= ivory ? INK : IVORY;
}
