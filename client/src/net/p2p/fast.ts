import type { Dawg } from '@balda/shared';
import { parseServerMessage } from '../protocol';
import { HostGame } from './hostGame';
import { RTC_CONFIG, candidateSummary } from './link';
import type { LinkEvents } from './link';
import { ChunkAssembler, chunkPayload, formatRoomCode, makeRoomCode, normalizeRoomCode, openRelay } from './room';
import type { Relay, RelayMsg } from './room';
import type { ClientMessage, GameNet, GameNetHandlers, ServerMessage } from './types';

/**
 * Быстрая игра с другом: хост показывает короткий код комнаты, гость вводит его.
 * Рукопожатие (предложение, ответ, ICE-кандидаты) идёт через публичный pub/sub по мере появления
 * кандидатов (trickle ICE) — проверка маршрутов стартует сразу, пока NAT-соответствия свежие.
 * Сами ходы идут напрямую между телефонами по DataChannel.
 */

const CONNECT_TIMEOUT_MS = 45000;
const FLUSH_MS = 250;
/** Через сколько после предложения хост переходит на запасной путь (через сервис обмена), если канал не поднялся. */
const FALLBACK_MS = 10000;
let chunkSeq = 0;
const nextId = (): string => Date.now().toString(36) + (chunkSeq++).toString(36);

export interface FastRoom {
  /** Код для показа (формат XXXX-XXXX); для гостя — тот, что он ввёл. */
  code: string;
  close(): void;
}

class Negotiator {
  readonly pc: RTCPeerConnection;
  private pending: RTCIceCandidateInit[] = [];
  private batch: RTCIceCandidateInit[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private haveRemote = false;
  received = { host: 0, srflx: 0, relay: 0 };

  constructor(private readonly relay: Relay, private readonly role: 'h' | 'g', private readonly ev: LinkEvents, onFailed: () => void) {
    this.pc = new RTCPeerConnection(RTC_CONFIG);
    this.pc.onicecandidate = (e) => {
      if (e.candidate !== null) this.batch.push(e.candidate.toJSON());
      this.scheduleFlush(e.candidate === null);
    };
    const log = (s: string): void => ev.onLog?.(s);
    this.pc.onicegatheringstatechange = () => log(`сбор маршрутов: ${this.pc.iceGatheringState}`);
    this.pc.onicecandidateerror = (e) => {
      const x = e as RTCPeerConnectionIceErrorEvent;
      log(`ошибка сервера ${x.url ?? ''}: ${x.errorCode} ${x.errorText ?? ''}`);
    };
    this.pc.oniceconnectionstatechange = () => {
      const st = this.pc.iceConnectionState;
      log(`ICE: ${st}`);
      if (st === 'checking') ev.onStatus('Проверяю маршруты между телефонами…', 'info');
      if (st === 'failed') onFailed();
    };
    this.pc.onconnectionstatechange = () => {
      log(`соединение: ${this.pc.connectionState}`);
      if (this.pc.connectionState === 'failed') {
        void this.pairs().then((t) => log(t));
        onFailed();
      }
    };
  }

  private scheduleFlush(now: boolean): void {
    if (now) return this.flush();
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush(): void {
    if (this.flushTimer !== null) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (this.batch.length === 0) return;
    this.relay.send({ from: this.role, k: 'ice', c: this.batch });
    this.batch = [];
  }

  /** Принять удалённое описание и разобрать накопленных кандидатов. */
  async setRemote(desc: RTCSessionDescriptionInit): Promise<void> {
    await this.pc.setRemoteDescription(desc);
    this.haveRemote = true;
    for (const c of this.pending.splice(0)) await this.add(c);
  }

  async addRemote(list: RTCIceCandidateInit[]): Promise<void> {
    for (const c of list) {
      const t = /typ (host|srflx|relay)/.exec(c.candidate ?? '')?.[1] as 'host' | 'srflx' | 'relay' | undefined;
      if (t !== undefined) this.received[t]++;
      if (this.haveRemote) await this.add(c);
      else this.pending.push(c);
    }
  }

  private async add(c: RTCIceCandidateInit): Promise<void> {
    try {
      await this.pc.addIceCandidate(c);
    } catch {
      /* кандидат от прошлой попытки или неподдерживаемый — пропускаем */
    }
  }

  /** Состояние пар кандидатов: сколько проверок идёт, провалилось, удалось. */
  async pairs(): Promise<string> {
    const counts: Record<string, number> = {};
    try {
      const stats = await this.pc.getStats();
      stats.forEach((r: { type?: string; state?: string }) => {
        if (r.type === 'candidate-pair' && r.state !== undefined) counts[r.state] = (counts[r.state] ?? 0) + 1;
      });
    } catch {
      /* статистика недоступна */
    }
    const text = Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ');
    return `пары кандидатов: ${text === '' ? 'нет' : text}`;
  }

  summary(): string {
    const l = candidateSummary(this.pc.localDescription?.sdp ?? '');
    const r = this.received;
    return `у вас: прямых ${l.host}, STUN ${l.srflx}, ретранслятор ${l.relay}; у друга: прямых ${r.host}, STUN ${r.srflx}, ретранслятор ${r.relay}`;
  }

  close(): void {
    if (this.flushTimer !== null) clearTimeout(this.flushTimer);
    try {
      this.pc.close();
    } catch {
      /* уже закрыт */
    }
  }
}

const failText = (n: Negotiator): string =>
  `Не удалось соединиться. Попробуйте ещё раз или переключитесь на «Вручную». ${n.summary()}`;

export function startFastHost(name: string, dawg: Dawg, ev: LinkEvents): FastRoom {
  const raw = makeRoomCode();
  let neg: Negotiator | null = null;
  let game: HostGame | null = null;
  let guestName = '';
  let started = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let viaRelay = false;
  const assembler = new ChunkAssembler();

  const relay = openRelay(
    raw,
    async (e) => {
      if (closed || e.kind === 'open') {
        if (!closed) ev.onStatus('Комната открыта. Отправьте код другу и ждите…', 'ok');
        return;
      }
      const m: RelayMsg = e.msg;
      if (m.from !== 'g') return;
      if (m.k === 'hello' && neg === null) await begin(m.name);
      else if (m.k === 'answer' && neg !== null) {
        guestName = m.name ?? guestName;
        await neg.setRemote({ type: 'answer', sdp: m.sdp });
      } else if (m.k === 'ice' && neg !== null) await neg.addRemote(m.c);
      else if (m.k === 'd' && viaRelay) {
        const text = assembler.push(m);
        if (text !== null) game?.onGuestRaw(text);
      }
    },
    () => ev.onStatus('Нет связи с сервисом обмена (ntfy.sh). Используйте вкладку «Вручную»', 'error'),
    (line) => ev.onLog?.(line),
  );

  /** Партия начинается: комната в браузере хоста, ходы гостя приходят по каналу или через сервис обмена. */
  function startGame(sendToGuest: (m: ServerMessage) => void): void {
    started = true;
    if (timeout !== null) clearTimeout(timeout);
    if (fallbackTimer !== null) clearTimeout(fallbackTimer);
    const g = new HostGame({
      dawg,
      hostName: name,
      guestName: guestName === '' ? 'Гость' : guestName,
      sendToGuest,
    });
    game = g;
    ev.onReady(g.hostNet, g.hostState);
  }

  /** Запасной путь: прямой канал не поднялся (мобильные сети режут UDP) — играем через сервис обмена. */
  function fallbackToRelay(): void {
    if (started || closed) return;
    viaRelay = true;
    ev.onLog?.('прямой канал не поднялся — играем через сервис-посредник');
    neg?.close();
    ev.onStatus('Связь установлена (через сервис-посредник)', 'ok');
    startGame((msg) => {
      for (const part of chunkPayload('h', JSON.stringify(msg), nextId())) relay.send(part);
    });
  }

  async function begin(name0: string): Promise<void> {
    guestName = name0;
    ev.onStatus('Друг вошёл, соединяю…', 'info');
    const n = new Negotiator(relay, 'h', ev, () => {
      if (!started) fallbackToRelay();
      else if (!viaRelay) game?.onGuestGone();
    });
    neg = n;
    const dc = n.pc.createDataChannel('balda', { ordered: true });
    dc.onopen = () => {
      if (started) return;
      ev.onStatus('Связь установлена', 'ok');
      startGame((msg) => {
        if (dc.readyState === 'open') dc.send(JSON.stringify(msg));
      });
      dc.onmessage = (me) => {
        if (typeof me.data === 'string') game?.onGuestRaw(me.data);
      };
      relay.close();
    };
    dc.onclose = () => {
      if (!viaRelay) game?.onGuestGone();
    };
    fallbackTimer = setTimeout(fallbackToRelay, FALLBACK_MS);
    timeout = setTimeout(() => {
      if (!started && !closed) ev.onStatus(failText(n), 'error');
    }, CONNECT_TIMEOUT_MS);
    await n.pc.setLocalDescription(await n.pc.createOffer());
    relay.send({ from: 'h', k: 'offer', sdp: n.pc.localDescription?.sdp ?? '', name });
  }

  return {
    code: formatRoomCode(raw),
    close(): void {
      closed = true;
      if (timeout !== null) clearTimeout(timeout);
      if (fallbackTimer !== null) clearTimeout(fallbackTimer);
      relay.close();
      neg?.close();
      game?.dispose();
    },
  };
}

export function startFastGuest(name: string, codeInput: string, ev: LinkEvents): FastRoom {
  const raw = normalizeRoomCode(codeInput);
  if (raw === null) throw new Error('Код комнаты — 8 символов, например K7M2-QX4R');
  let neg: Negotiator | null = null;
  let ready = false;
  let closed = false;
  let gotOffer = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let helloTimer: ReturnType<typeof setInterval> | null = null;
  let handlers: GameNetHandlers = { onMessage: () => undefined };
  let channel: RTCDataChannel | null = null;
  let viaRelay = false;
  const assembler = new ChunkAssembler();

  const net: GameNet = {
    setHandlers: (next) => {
      handlers = { ...handlers, ...next };
    },
    send: (msg: ClientMessage) => {
      if (viaRelay) {
        for (const part of chunkPayload('g', JSON.stringify(msg), nextId())) relay.send(part);
      } else if (channel?.readyState === 'open') channel.send(JSON.stringify(msg));
    },
    reconnect: () => Promise.resolve(false),
    close: () => {
      neg?.close();
      relay.close();
    },
  };

  const sayHello = (): void => relay.send({ from: 'g', k: 'hello', name });
  const relay = openRelay(
    raw,
    async (e) => {
      if (closed) return;
      if (e.kind === 'open') {
        ev.onStatus('Ищу комнату…', 'info');
        sayHello();
        helloTimer ??= setInterval(() => {
          if (!gotOffer) sayHello();
        }, 4000);
        return;
      }
      const m = e.msg;
      if (m.from !== 'h') return;
      if (m.k === 'offer' && neg === null) {
        gotOffer = true;
        ev.onStatus('Комната найдена, соединяю…', 'info');
        const n = new Negotiator(relay, 'g', ev, () => {
          // До начала партии сбой прямого канала — не ошибка: хост сам переключится на запасной путь.
          if (ready && !viaRelay) handlers.onClose?.();
        });
        neg = n;
        n.pc.ondatachannel = (de) => {
          channel = de.channel;
          channel.onmessage = (me) => {
            if (typeof me.data !== 'string') return;
            const msg = parseServerMessage(me.data);
            if (msg === null) return;
            if (viaRelay) return;
            if (!ready) {
              if (msg.type === 'joined') {
                ready = true;
                if (timeout !== null) clearTimeout(timeout);
                ev.onStatus('Связь установлена', 'ok');
                ev.onReady(net, msg.state);
                relay.close();
              }
              return;
            }
            handlers.onMessage(msg);
          };
          channel.onclose = () => {
            if (!viaRelay) handlers.onClose?.();
          };
        };
        timeout = setTimeout(() => {
          if (!ready && !closed) ev.onStatus(failText(n), 'error');
        }, CONNECT_TIMEOUT_MS);
        await n.setRemote({ type: 'offer', sdp: m.sdp });
        await n.pc.setLocalDescription(await n.pc.createAnswer());
        relay.send({ from: 'g', k: 'answer', sdp: n.pc.localDescription?.sdp ?? '', name });
      } else if (m.k === 'ice' && neg !== null) await neg.addRemote(m.c);
      else if (m.k === 'd') {
        const text = assembler.push(m);
        const msg = text === null ? null : parseServerMessage(text);
        if (msg === null) return;
        if (!ready) {
          if (msg.type !== 'joined') return;
          ready = true;
          viaRelay = true;
          if (timeout !== null) clearTimeout(timeout);
          neg?.close();
          ev.onLog?.('играем через сервис-посредник');
          ev.onStatus('Связь установлена (через сервис-посредник)', 'ok');
          ev.onReady(net, msg.state);
        } else if (viaRelay) handlers.onMessage(msg);
      }
    },
    () => ev.onStatus('Нет связи с сервисом обмена (ntfy.sh). Используйте вкладку «Вручную»', 'error'),
    (line) => ev.onLog?.(line),
  );

  return {
    code: formatRoomCode(raw),
    close(): void {
      closed = true;
      if (timeout !== null) clearTimeout(timeout);
      if (helloTimer !== null) clearInterval(helloTimer);
      relay.close();
      neg?.close();
    },
  };
}
