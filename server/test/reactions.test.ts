import { describe, expect, it } from 'vitest';
import { Dawg, REACTIONS, REACTION_COOLDOWN_MS } from '@balda/shared';
import { Room } from '../src/Room';
import type { PlayerConnection } from '../src/Room';
import { parseClientMessage } from '../src/protocol';
import type { ServerMessage } from '../src/protocol';

class Conn implements PlayerConnection {
  messages: ServerMessage[] = [];
  send(msg: ServerMessage): void {
    this.messages.push(msg);
  }
  reactions() {
    return this.messages.filter((m) => m.type === 'reaction');
  }
}

function fullRoom() {
  const room = new Room({
    id: 'R',
    dawg: Dawg.fromWords(['бал', 'сок', 'лак']),
    config: { boardSize: 3, allowDiagonal: false, minWordLength: 3, maxSkipsInRow: 3 },
    turnMs: 0,
    reconnectMs: 0,
  });
  const a = new Conn();
  const b = new Conn();
  const pa = room.addPlayer(a, 'А');
  const pb = room.addPlayer(b, 'Б');
  return { room, a, b, pa, pb };
}

describe('быстрые реакции', () => {
  it('parseClientMessage принимает только известный id', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'react', id: 0 }))).toEqual({ type: 'react', id: 0 });
    expect(parseClientMessage(JSON.stringify({ type: 'react', id: REACTIONS.length }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'react', id: -1 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'react', id: 'x' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'react' }))).toBeNull();
  });

  it('реакция уходит обоим игрокам с индексом отправителя', () => {
    const { room, a, b, pa } = fullRoom();
    room.react(pa.playerId, 2, 10_000);
    expect(a.reactions()).toEqual([{ type: 'reaction', from: pa.index, id: 2 }]);
    expect(b.reactions()).toEqual([{ type: 'reaction', from: pa.index, id: 2 }]);
  });

  it('ограничение частоты: не чаще раза в REACTION_COOLDOWN_MS на игрока', () => {
    const { room, a, b, pa, pb } = fullRoom();
    room.react(pa.playerId, 0, 10_000);
    room.react(pa.playerId, 1, 10_000 + REACTION_COOLDOWN_MS - 1);
    room.react(pb.playerId, 3, 10_000 + 5); // у соперника свой счётчик
    room.react(pa.playerId, 4, 10_000 + REACTION_COOLDOWN_MS);
    expect(a.reactions().map((m) => (m.type === 'reaction' ? m.id : -1))).toEqual([0, 3, 4]);
    expect(b.reactions()).toHaveLength(3);
  });

  it('чужой playerId и неизвестный id игнорируются', () => {
    const { room, a } = fullRoom();
    room.react('нет-такого', 0, 10_000);
    room.react('x', 999, 10_000);
    expect(a.reactions()).toHaveLength(0);
  });

  it('первая реакция проходит даже при now=0', () => {
    const { room, a, pa } = fullRoom();
    room.react(pa.playerId, 1, 0);
    expect(a.reactions()).toHaveLength(1);
  });

  it('в неполной комнате реакция отбрасывается', () => {
    const room = new Room({ id: 'S', dawg: Dawg.fromWords(['бал']), turnMs: 0, reconnectMs: 0 });
    const a = new Conn();
    const pa = room.addPlayer(a, 'А');
    room.react(pa.playerId, 0, 10_000);
    expect(a.reactions()).toHaveLength(0);
  });

  it('после конца партии реакция отбрасывается', () => {
    const { room, a, pa } = fullRoom();
    room.leave(pa.playerId);
    room.react(pa.playerId, 0, 10_000);
    expect(a.reactions()).toHaveLength(0);
  });
});

describe('resync и path в истории', () => {
  it('resync шлёт игроку актуальный state, чужому playerId — ничего', () => {
    const { room, a, pa } = fullRoom();
    const before = a.messages.length;
    room.resync(pa.playerId);
    room.resync('нет-такого');
    expect(a.messages.length).toBe(before + 1);
    expect(a.messages[a.messages.length - 1]?.type).toBe('state');
  });
});
