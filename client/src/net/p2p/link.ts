import type { Dawg } from '@balda/shared';
import { parseServerMessage } from '../protocol';
import { decodeSignal, encodeSignal } from './codec';
import { HostGame } from './hostGame';
import type { ClientMessage, GameNet, GameNetHandlers, RoomState } from './types';

/** Игра с другом без сервера: WebRTC DataChannel, коды обмениваются через мессенджер. */

// STUN даёт прямое соединение, TURN — запасной путь через ретранслятор, когда у обоих
// мобильный интернет за общим NAT. Данные партии шифруются (DTLS), ретранслятор видит только трафик.
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    {
      urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    // Ещё публичные ретрансляторы: бесплатные и нестабильные, поэтому несколько — отбирает сам ICE.
    { urls: ['turn:freestun.net:3478', 'turns:freestun.net:5349'], username: 'free', credential: 'free' },
  ],
};
export const ICE_WAIT_MS = 6000;

/** Сколько кандидатов каждого типа собрано: host — локальные, srflx — через STUN, relay — через TURN. */
export function candidateSummary(sdp: string): { host: number; srflx: number; relay: number } {
  const count = (t: string): number => (sdp.match(new RegExp(`a=candidate:.* typ ${t}\\b`, 'g')) ?? []).length;
  return { host: count('host'), srflx: count('srflx'), relay: count('relay') };
}

function summaryText(sdp: string): string {
  const c = candidateSummary(sdp);
  return `маршруты: прямых ${c.host}, через STUN ${c.srflx}, через ретранслятор ${c.relay}`;
}

export interface LinkEvents {
  onStatus: (text: string, kind: 'info' | 'ok' | 'error') => void;
  /** Подробный журнал для диагностики (его можно скопировать и прислать разработчику). */
  onLog?: (line: string) => void;
  /** Связь установлена и партия началась: сцене партии отдаётся канал и стартовое состояние. */
  onReady: (net: GameNet, state: RoomState) => void;
}

export interface Link {
  /** Хост: создать код приглашения. Гость: создать ответ на код хоста. */
  createCode(input?: string): Promise<string>;
  /** Только хост: принять ответный код друга. */
  acceptAnswer(code: string): Promise<void>;
  close(): void;
}

export const p2pSupported = (): boolean => typeof RTCPeerConnection !== 'undefined';

function iceDone(pc: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const timer = setTimeout(resolve, ICE_WAIT_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

function sdpOf(pc: RTCPeerConnection): string {
  return pc.localDescription?.sdp ?? '';
}

export function createHostLink(name: string, dawg: Dawg, ev: LinkEvents): Link {
  let pc: RTCPeerConnection | null = null;
  let game: HostGame | null = null;
  let started = false;
  let guestName = '';
  const close = (): void => {
    game?.dispose();
    try { pc?.close(); } catch { /* уже закрыт */ }
    pc = null;
    game = null;
  };
  return {
    async createCode(): Promise<string> {
      close();
      started = false;
      const conn = new RTCPeerConnection(RTC_CONFIG);
      pc = conn;
      const dc = conn.createDataChannel('balda', { ordered: true });
      dc.onopen = () => {
        if (started) return;
        started = true;
        ev.onStatus('Связь установлена', 'ok');
        const g = new HostGame({
          dawg,
          hostName: name,
          guestName,
          sendToGuest: (m) => { if (dc.readyState === 'open') dc.send(JSON.stringify(m)); },
        });
        game = g;
        dc.onmessage = (e) => { if (typeof e.data === 'string') g.onGuestRaw(e.data); };
        ev.onReady(g.hostNet, g.hostState);
      };
      dc.onclose = () => game?.onGuestGone();
      conn.onconnectionstatechange = () => {
        if (conn.connectionState === 'failed') {
          if (!started) ev.onStatus('Не удалось соединиться (сеть или NAT). Попробуйте оба на одном Wi-Fi или создайте новый код', 'error');
          else game?.onGuestGone();
        }
      };
      ev.onStatus('Собираю код…', 'info');
      await conn.setLocalDescription(await conn.createOffer());
      await iceDone(conn);
      ev.onStatus(`Код готов: отправьте его другу и вставьте его ответ (${summaryText(sdpOf(conn))})`, 'ok');
      return encodeSignal({ type: 'offer', sdp: sdpOf(conn), name });
    },
    async acceptAnswer(code: string): Promise<void> {
      if (pc === null) throw new Error('Сначала создайте код');
      const s = decodeSignal(code, 'answer');
      // Повторное нажатие: ответ уже принят, ждём соединения, а не падаем на «wrong state».
      if (pc.signalingState === 'stable' && pc.remoteDescription !== null) {
        ev.onStatus(started ? 'Уже подключено' : `Ответ уже принят, жду соединения… (${pc.iceConnectionState})`, 'info');
        return;
      }
      if (pc.signalingState !== 'have-local-offer') throw new Error('Код приглашения устарел: создайте новый код и отправьте его другу заново');
      guestName = s.name;
      await pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      ev.onStatus('Подключаю… (до 30 секунд)', 'info');
    },
    close,
  };
}

export function createGuestLink(name: string, ev: LinkEvents): Link {
  let pc: RTCPeerConnection | null = null;
  return {
    async createCode(hostCode?: string): Promise<string> {
      const offer = decodeSignal(hostCode ?? '', 'offer');
      try { pc?.close(); } catch { /* уже закрыт */ }
      const conn = new RTCPeerConnection(RTC_CONFIG);
      pc = conn;
      let handlers: GameNetHandlers = { onMessage: () => undefined };
      let ready = false;
      const net: GameNet = {
        setHandlers: (next) => { handlers = { ...handlers, ...next }; },
        send: (msg: ClientMessage) => { if (channel?.readyState === 'open') channel.send(JSON.stringify(msg)); },
        reconnect: () => Promise.resolve(false),
        close: () => { try { conn.close(); } catch { /* уже закрыт */ } },
      };
      let channel: RTCDataChannel | null = null;
      conn.ondatachannel = (e) => {
        channel = e.channel;
        channel.onmessage = (m) => {
          if (typeof m.data !== 'string') return;
          const msg = parseServerMessage(m.data);
          if (msg === null) return;
          if (!ready) {
            if (msg.type === 'joined') {
              ready = true;
              ev.onStatus('Связь установлена', 'ok');
              ev.onReady(net, msg.state);
            }
            return;
          }
          handlers.onMessage(msg);
        };
        channel.onclose = () => handlers.onClose?.();
      };
      conn.onconnectionstatechange = () => {
        if (conn.connectionState === 'failed') {
          if (!ready) ev.onStatus('Не удалось соединиться (сеть или NAT). Попробуйте другую сеть или Wi-Fi', 'error');
          else handlers.onClose?.();
        }
      };
      await conn.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
      await conn.setLocalDescription(await conn.createAnswer());
      ev.onStatus('Собираю ответ…', 'info');
      await iceDone(conn);
      ev.onStatus(`Ответ готов: отправьте его хосту и ждите (${summaryText(sdpOf(conn))})`, 'ok');
      return encodeSignal({ type: 'answer', sdp: sdpOf(conn), name });
    },
    acceptAnswer: () => Promise.reject(new Error('Только для хоста')),
    close: () => { try { pc?.close(); } catch { /* уже закрыт */ } },
  };
}
