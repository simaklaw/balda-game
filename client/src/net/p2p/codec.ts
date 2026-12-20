/** Код связи для игры с другом: описание WebRTC-соединения + имя игрока, одной строкой. */

export const CODE_PREFIX = 'BD1.';

export interface Signal {
  type: 'offer' | 'answer';
  sdp: string;
  name: string;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeSignal(s: Signal): string {
  return CODE_PREFIX + toBase64(JSON.stringify({ t: s.type, s: s.sdp, n: s.name.slice(0, MAX_NAME_LENGTH) }));
}

const MAX_NAME_LENGTH = 24;
const MAX_CODE_LENGTH = 20_000;

/** Бросает Error, если код повреждён или это не тот тип (ответ вместо приглашения и наоборот). */
export function decodeSignal(code: string, expected: Signal['type']): Signal {
  const clean = code.replace(/\s+/g, '');
  if (!clean.startsWith(CODE_PREFIX)) throw new Error('Не код игры «Балда»');
  // Код приходит от другого человека: огромная вставка не должна подвешивать разбор.
  if (clean.length > MAX_CODE_LENGTH) throw new Error('Код слишком длинный: скопируйте только код игры');
  let data: unknown;
  try {
    data = JSON.parse(fromBase64(clean.slice(CODE_PREFIX.length)));
  } catch {
    throw new Error('Код повреждён: скопируйте его целиком');
  }
  const o = data as { t?: unknown; s?: unknown; n?: unknown };
  if (o === null || typeof o !== 'object' || (o.t !== 'offer' && o.t !== 'answer') || typeof o.s !== 'string' || o.s === '') {
    throw new Error('Код повреждён: скопируйте его целиком');
  }
  if (o.t !== expected) {
    throw new Error(expected === 'offer' ? 'Это ответный код — здесь нужен код друга-хоста' : 'Это код хоста — здесь нужен ответный код');
  }
  // Имя чужое: обрезаем так же, как при кодировании, чтобы оно не ломало вёрстку.
  return { type: o.t, sdp: o.s, name: typeof o.n === 'string' ? o.n.slice(0, MAX_NAME_LENGTH) : '' };
}
