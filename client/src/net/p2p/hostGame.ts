import { Room } from '../../../../server/src/Room';
import type { Dawg, GameConfig } from '@balda/shared';
import { parseClientMessage } from '../../../../server/src/protocol';
import type { ClientMessage, GameNet, GameNetHandlers, RoomState, ServerMessage } from './types';

export interface HostGameOptions {
  dawg: Dawg;
  hostName: string;
  guestName: string;
  /** Отправка сообщения гостю по каналу. */
  sendToGuest: (msg: ServerMessage) => void;
  config?: GameConfig;
  turnMs?: number;
  startWord?: string;
}

/**
 * Партия «с другом»: комната (та же Room, что и на сервере) живёт в браузере хоста.
 * Хост играет через hostNet, гость — через канал. Правила и словарь проверяет хост.
 */
export class HostGame {
  readonly hostNet: GameNet;
  readonly hostState: RoomState;
  private readonly room: Room;
  private readonly hostId: string;
  private readonly guestId: string;
  private readonly guestConn: { send: (m: ServerMessage) => void };
  private handlers: GameNetHandlers = { onMessage: () => undefined };
  private ended = false;

  constructor(o: HostGameOptions) {
    this.room = new Room({ id: 'FRIEND', dawg: o.dawg, config: o.config, turnMs: o.turnMs, startWord: o.startWord });
    const hostConn = { send: (m: ServerMessage): void => this.handlers.onMessage(m) };
    this.guestConn = { send: (m) => { if (!this.ended) o.sendToGuest(m); } };
    const host = this.room.addPlayer(hostConn, o.hostName);
    const guest = this.room.addPlayer(this.guestConn, o.guestName);
    this.hostId = host.playerId;
    this.guestId = guest.playerId;
    this.hostState = this.room.stateFor(host.index);
    o.sendToGuest({
      type: 'joined',
      roomId: this.room.id,
      playerId: guest.playerId,
      token: guest.token,
      you: guest.index,
      state: this.room.stateFor(guest.index),
    });
    this.hostNet = {
      setHandlers: (next) => { this.handlers = { ...this.handlers, ...next }; },
      send: (msg) => this.apply(this.hostId, msg),
      reconnect: () => Promise.resolve(false),
      close: () => this.dispose(),
    };
  }

  /** Сообщение от гостя (сырой JSON из канала). */
  onGuestRaw(raw: string): void {
    const msg = parseClientMessage(raw);
    if (msg !== null) this.apply(this.guestId, msg);
  }

  onGuestGone(): void {
    if (!this.ended) this.room.handleDisconnect(this.guestConn);
  }

  dispose(): void {
    if (this.ended) return;
    this.ended = true;
    this.room.dispose();
  }

  private apply(playerId: string, msg: ClientMessage): void {
    if (this.ended) return;
    if (msg.type === 'move') this.room.move(playerId, { path: msg.path, cell: msg.cell, letter: msg.letter });
    else if (msg.type === 'pass') this.room.pass(playerId);
    else if (msg.type === 'react') this.room.react(playerId, msg.id);
    else if (msg.type === 'leave') this.room.leave(playerId);
  }
}
