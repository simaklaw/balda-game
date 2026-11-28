/** Комната для быстрой игры с другом: короткий код, обмен «рукопожатием» через публичный pub/sub. */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O и 1/I — путаются при диктовке
export const ROOM_CODE_LENGTH = 8;
export const RELAY_BASE = 'https://ntfy.sh';

export function makeRoomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length) % ALPHABET.length]!;
  return s;
}

/** Нормализует ввод: регистр, дефисы, пробелы. Возвращает null, если это не код комнаты. */
export function normalizeRoomCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of s) if (!ALPHABET.includes(ch)) return null;
  return s;
}

export function formatRoomCode(code: string): string {
  return code.slice(0, 4) + '-' + code.slice(4);
}

export const topicFor = (code: string): string => `balda-p2p-${code}`;

export type RelayMsg =
  | { from: 'h' | 'g'; k: 'hello'; name: string }
  | { from: 'h' | 'g'; k: 'offer' | 'answer'; sdp: string; name?: string }
  | { from: 'h' | 'g'; k: 'ice'; c: RTCIceCandidateInit[] };

export type RelayEvent = { kind: 'open' } | { kind: 'msg'; msg: RelayMsg };

/** Разбор события SSE от ntfy; мусор и чужие сообщения отбрасываются. */
export function parseRelayEvent(data: string): RelayEvent | null {
  let o: unknown;
  try {
    o = JSON.parse(data);
  } catch {
    return null;
  }
  const ev = o as { event?: unknown; message?: unknown };
  if (ev === null || typeof ev !== 'object') return null;
  if (ev.event === 'open') return { kind: 'open' };
  if (ev.event !== 'message' || typeof ev.message !== 'string') return null;
  let m: unknown;
  try {
    m = JSON.parse(ev.message);
  } catch {
    return null;
  }
  const x = m as { from?: unknown; k?: unknown; sdp?: unknown; name?: unknown; c?: unknown };
  if (x === null || typeof x !== 'object' || (x.from !== 'h' && x.from !== 'g')) return null;
  const from = x.from;
  if (x.k === 'hello') return { kind: 'msg', msg: { from, k: 'hello', name: typeof x.name === 'string' ? x.name : '' } };
  if ((x.k === 'offer' || x.k === 'answer') && typeof x.sdp === 'string' && x.sdp !== '') {
    return { kind: 'msg', msg: { from, k: x.k, sdp: x.sdp, name: typeof x.name === 'string' ? x.name : undefined } };
  }
  if (x.k === 'ice' && Array.isArray(x.c)) {
    const c = x.c.filter((i): i is RTCIceCandidateInit => i !== null && typeof i === 'object' && typeof (i as { candidate?: unknown }).candidate === 'string');
    return { kind: 'msg', msg: { from, k: 'ice', c } };
  }
  return null;
}

export interface Relay {
  send(msg: RelayMsg): void;
  close(): void;
}

/** Подписка на комнату + отправка. Ошибка сообщается один раз, если канал так и не открылся. */
export function openRelay(
  code: string,
  on: (e: RelayEvent) => void | Promise<void>,
  onUnavailable: () => void,
  log: (line: string) => void = () => undefined,
): Relay {
  const url = `${RELAY_BASE}/${topicFor(code)}`;
  let closed = false;
  let opened = false;
  const es = new EventSource(`${url}/sse`);
  const timer = setTimeout(() => {
    if (!opened && !closed) onUnavailable();
  }, 8000);
  es.onerror = () => log(`сервис обмена: ошибка канала (состояние ${es.readyState})`);
  es.onmessage = (e: MessageEvent<string>) => {
    const ev = parseRelayEvent(e.data);
    if (ev === null) return;
    if (ev.kind === 'msg') log(`← ${ev.msg.from}:${ev.msg.k}`);
    if (ev.kind === 'open') opened = true;
    void Promise.resolve(on(ev)).catch(() => undefined);
  };
  es.addEventListener('open', () => {
    opened = true;
    log('сервис обмена: канал открыт');
    void Promise.resolve(on({ kind: 'open' })).catch(() => undefined);
  });
  let chain: Promise<unknown> = Promise.resolve();
  return {
    send(msg) {
      if (closed) return;
      // Строго по очереди: порядок «предложение → кандидаты» важен.
      chain = chain.then(() =>
        fetch(url, { method: 'POST', body: JSON.stringify(msg) }).then(
          (r) => log(`→ ${msg.from}:${msg.k} HTTP ${r.status}`),
          (err: unknown) => log(`→ ${msg.from}:${msg.k} ошибка сети: ${String(err)}`),
        ),
      );
    },
    close() {
      closed = true;
      clearTimeout(timer);
      es.close();
    },
  };
}
