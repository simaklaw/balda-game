/** Физическая клавиатура и озвучивание состояния для скринридеров (D8). */

export type KeyAction =
  | { kind: 'letter'; letter: string }
  | { kind: 'submit' }
  | { kind: 'cancel' };

export interface KeyLike {
  key: string;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/** Раскладка ЙЦУКЕН по физическим клавишам: работает и при включённой латинской раскладке. */
const CODE_TO_RU: Record<string, string> = {
  KeyQ: 'й', KeyW: 'ц', KeyE: 'у', KeyR: 'к', KeyT: 'е', KeyY: 'н', KeyU: 'г', KeyI: 'ш', KeyO: 'щ', KeyP: 'з',
  BracketLeft: 'х', BracketRight: 'ъ', KeyA: 'ф', KeyS: 'ы', KeyD: 'в', KeyF: 'а', KeyG: 'п', KeyH: 'р',
  KeyJ: 'о', KeyK: 'л', KeyL: 'д', Semicolon: 'ж', Quote: 'э', KeyZ: 'я', KeyX: 'ч', KeyC: 'с', KeyV: 'м',
  KeyB: 'и', KeyN: 'т', KeyM: 'ь', Comma: 'б', Period: 'ю', Backquote: 'ё',
};

const CYRILLIC = /^[а-яё]$/;

export function mapKey(e: KeyLike): KeyAction | null {
  if (e.ctrlKey === true || e.metaKey === true || e.altKey === true) return null;
  if (e.key === 'Enter') return { kind: 'submit' };
  if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Delete') return { kind: 'cancel' };
  const k = e.key.toLowerCase();
  if (CYRILLIC.test(k)) return { kind: 'letter', letter: k };
  const ru = CODE_TO_RU[e.code];
  if (ru !== undefined && /^[a-z[\];',.`]$/.test(k)) return { kind: 'letter', letter: ru };
  return null;
}

/** Живая область: сообщает смену статуса, не повторяя одно и то же сообщение. */
let live: HTMLElement | null = null;
let last = '';

export function announce(text: string): void {
  if (typeof document === 'undefined' || text === last) return;
  last = text;
  if (live === null || !document.body.contains(live)) {
    live = document.createElement('div');
    live.className = 'sr-only';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    document.body.appendChild(live);
  }
  live.textContent = text;
}

export function resetAnnouncements(): void {
  last = '';
}
