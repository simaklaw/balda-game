/**
 * Адрес WebSocket-сервера:
 * явный override (window.BALDA_WS_URL / localStorage) → иначе тот же хост.
 */
/** Адрес из сборки: `BALDA_WS_URL=wss://host/ws npm run build:yandex` (переезд сервера без правки кода). */
declare const __BALDA_WS_URL__: string | undefined;

export const DEFAULT_WS_URL = 'wss://balda-server-mrp1.onrender.com/ws';

function buildWsUrl(): string {
  const v = typeof __BALDA_WS_URL__ === 'undefined' ? '' : __BALDA_WS_URL__.trim();
  return /^wss?:\/\/\S+$/.test(v) ? v : DEFAULT_WS_URL;
}

/** Рабочий игровой сервер: клиент на GitHub Pages / площадках живёт на другом хосте, чем сервер. */
export const PRODUCTION_WS_URL = buildWsUrl();

function isLocalHost(host: string): boolean {
  const name = host.split(':')[0] ?? '';
  return name === 'localhost' || name === '127.0.0.1' || /^(192\.168|10)\./.test(name) || name.endsWith('.local');
}

export function resolveWsUrl(protocol: string, host: string, override: string | null, apk = false): string {
  const clean = override?.trim() ?? '';
  if (clean !== '') return clean;
  // В APK страница открыта с https://localhost, там сервера нет — всегда рабочий сервер.
  if (apk) return PRODUCTION_WS_URL;
  // Сервер раздаёт и клиента (локальная разработка, Docker) — тот же хост; иначе — рабочий сервер.
  if (!isLocalHost(host) && !host.endsWith('onrender.com')) return PRODUCTION_WS_URL;
  const secure = protocol === 'https:' || protocol === 'wss:';
  return (secure ? 'wss://' : 'ws://') + host + '/ws';
}

/** Override адреса из окружения страницы (для тестов и самостоятельного деплоя). */
export function detectWsOverride(): string | null {
  try {
    const global = window as { BALDA_WS_URL?: unknown };
    if (typeof global.BALDA_WS_URL === 'string' && global.BALDA_WS_URL !== '') {
      return global.BALDA_WS_URL;
    }
    const saved = localStorage.getItem('balda.ws');
    if (saved !== null && saved.trim() !== '') return saved;
  } catch {
    /* не браузерное окружение */
  }
  return null;
}
