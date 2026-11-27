import type { Dawg } from '@balda/shared';
import { parseServerMessage } from '../protocol';
import { decodeSignal, encodeSignal } from './codec';
import { HostGame } from './hostGame';
import type { ClientMessage, GameNet, GameNetHandlers, RoomState } from './types';

/** Игра с другом без сервера: WebRTC DataChannel, коды обмениваются через мессенджер. */

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};
const ICE_WAIT_MS = 4000;

export interface LinkEvents {
  onStatus: (text: string, kind: 'info' | 'ok' | 'error') => void;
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
          if (!started) ev.onStatus('Не удалось соединиться (сеть или NAT). Попробуйте другую сеть или Wi-Fi', 'error');
          else game?.onGuestGone();
        }
      };
      ev.onStatus('Собираю код…', 'info');
      await conn.setLocalDescription(await conn.createOffer());
      await iceDone(conn);
      ev.onStatus('Код готов: отправьте его другу и вставьте его ответ', 'ok');
      return encodeSignal({ type: 'offer', sdp: sdpOf(conn), name });
    },
    async acceptAnswer(code: string): Promise<void> {
      if (pc === null) throw new Error('Сначала создайте код');
      const s = decodeSignal(code, 'answer');
      guestName = s.name;
      await pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      ev.onStatus('Подключаю…', 'info');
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
      ev.onStatus('Ответ готов: отправьте его хосту и ждите', 'ok');
      return encodeSignal({ type: 'answer', sdp: sdpOf(conn), name });
    },
    acceptAnswer: () => Promise.reject(new Error('Только для хоста')),
    close: () => { try { pc?.close(); } catch { /* уже закрыт */ } },
  };
}
