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
  | { from: 'h' | 'g'; k: 'ice'; c: RTCIceCandidateInit[] }
  /** Кусок данных партии, когда прямой канал не поднялся (запасной путь через сервис обмена). */
  | { from: 'h' | 'g'; k: 'd'; id: string; i: number; n: number; d: string };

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
  const x = m as { from?: unknown; k?: unknown; sdp?: unknown; name?: unknown; c?: unknown; id?: unknown; i?: unknown; n?: unknown; d?: unknown };
  if (x === null || typeof x !== 'object' || (x.from !== 'h' && x.from !== 'g')) return null;
  const from = x.from;
  if (x.k === 'hello') return { kind: 'msg', msg: { from, k: 'hello', name: typeof x.name === 'string' ? x.name : '' } };
  if ((x.k === 'offer' || x.k === 'answer') && typeof x.sdp === 'string' && x.sdp !== '') {
    return { kind: 'msg', msg: { from, k: x.k, sdp: x.sdp, name: typeof x.name === 'string' ? x.name : undefined } };
  }
  if (x.k === 'd' && typeof x.id === 'string' && typeof x.d === 'string' && Number.isInteger(x.i) && Number.isInteger(x.n)) {
    return { kind: 'msg', msg: { from, k: 'd', id: x.id, i: x.i as number, n: x.n as number, d: x.d } };
  }
  if (x.k === 'ice' && Array.isArray(x.c)) {
    const c = x.c.filter((i): i is RTCIceCandidateInit => i !== null && typeof i === 'object' && typeof (i as { candidate?: unknown }).candidate === 'string');
    return { kind: 'msg', msg: { from, k: 'ice', c } };
  }
  return null;
}

/** Размер куска: сообщение сервиса обмена ограничено ~4 КБ, а JSON внутри JSON ещё и экранируется. */
export const CHUNK_SIZE = 1800;

/** Режет строку на куски для отправки через сервис обмена. */
export function chunkPayload(from: 'h' | 'g', text: string, id: string): RelayMsg[] {
  const n = Math.max(1, Math.ceil(text.length / CHUNK_SIZE));
  const out: RelayMsg[] = [];
  for (let i = 0; i < n; i++) out.push({ from, k: 'd', id, i, n, d: text.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE) });
  return out;
}

/** Собирает куски обратно в сообщения (порядок доставки сохраняется, но на всякий случай индексируем). */
export class ChunkAssembler {
  private readonly parts = new Map<string, { n: number; got: Map<number, string> }>();

  /** Возвращает полную строку, когда пришли все куски; иначе null. */
  push(m: Extract<RelayMsg, { k: 'd' }>): string | null {
    if (m.n < 1 || m.n > 200 || m.i < 0 || m.i >= m.n) return null;
    let e = this.parts.get(m.id);
    if (e === undefined) {
      e = { n: m.n, got: new Map() };
      this.parts.set(m.id, e);
    }
    e.got.set(m.i, m.d);
    if (e.got.size < e.n) return null;
    this.parts.delete(m.id);
    let text = '';
    for (let i = 0; i < e.n; i++) text += e.got.get(i) ?? '';
    return text;
  }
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
  let es: EventSource | null = null;
  let lastId = '';
  let reconnects = 0;
  const timer = setTimeout(() => {
    if (!opened && !closed) onUnavailable();
  }, 8000);

  /** Подписка с автопереподключением: мобильная сеть и сам сервис иногда обрывают поток, а ходы терять нельзя. */
  const connect = (): void => {
    if (closed) return;
    const source = new EventSource(`${url}/sse${lastId === '' ? '' : `?since=${encodeURIComponent(lastId)}`}`);
    es = source;
    source.onerror = () => {
      log(`сервис обмена: ошибка канала (состояние ${source.readyState})`);
      if (source.readyState === 2 && !closed && reconnects < 40) {
        reconnects++;
        source.close();
        setTimeout(connect, 1500);
      }
    };
    source.onmessage = (e: MessageEvent<string>) => {
      try {
        const id = (JSON.parse(e.data) as { id?: unknown }).id;
        if (typeof id === 'string') lastId = id;
      } catch {
        /* не JSON — разберёт parseRelayEvent */
      }
      const ev = parseRelayEvent(e.data);
      if (ev === null) return;
      if (ev.kind === 'msg') log(`← ${ev.msg.from}:${ev.msg.k}`);
      if (ev.kind === 'open') opened = true;
      void Promise.resolve(on(ev)).catch(() => undefined);
    };
    source.addEventListener('open', () => {
      opened = true;
      log('сервис обмена: канал открыт');
      void Promise.resolve(on({ kind: 'open' })).catch(() => undefined);
    });
  };
  connect();
  let chain: Promise<unknown> = Promise.resolve();
  return {
    send(msg) {
      if (closed) return;
      // Строго по очереди: порядок «предложение → кандидаты» важен.
      chain = chain.then(async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const r = await fetch(url, { method: 'POST', body: JSON.stringify(msg) });
            log(`→ ${msg.from}:${msg.k} HTTP ${r.status}`);
            if (r.ok || (r.status < 500 && r.status !== 429)) return;
          } catch (err: unknown) {
            log(`→ ${msg.from}:${msg.k} ошибка сети: ${String(err)}`);
          }
          await new Promise((res) => setTimeout(res, 800 * attempt));
        }
      });
    },
    close() {
      closed = true;
      clearTimeout(timer);
      es?.close();
    },
  };
}
