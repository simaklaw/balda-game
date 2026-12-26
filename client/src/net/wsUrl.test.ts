import { describe, expect, it } from 'vitest';
import { PRODUCTION_WS_URL, resolveWsUrl } from './wsUrl';
import { parseServerMessage } from './protocol';

describe('resolveWsUrl', () => {
  it('http-страница → ws://тот же хост/ws', () => {
    expect(resolveWsUrl('http:', 'localhost:5173', null)).toBe('ws://localhost:5173/ws');
  });

  it('https-страница → wss://', () => {
    expect(resolveWsUrl('https:', 'balda-server-mrp1.onrender.com', null)).toBe(
      'wss://balda-server-mrp1.onrender.com/ws',
    );
  });

  it('со статического хоста (Pages, площадки) — рабочий сервер', () => {
    expect(resolveWsUrl('https:', 'simaklaw.github.io', null)).toBe(PRODUCTION_WS_URL);
  });

  it('в APK (страница на localhost) — рабочий сервер, override всё равно главнее', () => {
    expect(resolveWsUrl('https:', 'localhost', null, true)).toBe(PRODUCTION_WS_URL);
    expect(resolveWsUrl('https:', 'localhost', 'wss://x.test/ws', true)).toBe('wss://x.test/ws');
  });

  it('явный override побеждает', () => {
    expect(resolveWsUrl('https:', 'games.example', 'ws://10.0.0.1:3001/ws')).toBe(
      'ws://10.0.0.1:3001/ws',
    );
  });

  it('пустой override игнорируется', () => {
    expect(resolveWsUrl('http:', 'localhost:5173', '  ')).toBe('ws://localhost:5173/ws');
  });
});

/** Минимально валидный RoomState для строгого parseServerMessage. */
function minimalState(overrides: Record<string, unknown> = {}) {
  return {
    roomId: 'ABCDE',
    size: 3,
    board: [
      ['', '', ''],
      ['б', 'а', 'л'],
      ['', '', ''],
    ],
    players: [
      { name: 'A', score: 0, connected: true },
      { name: 'B', score: 0, connected: true },
    ],
    currentPlayer: 0,
    status: 'playing',
    history: [],
    winner: null,
    endReason: null,
    turnDeadline: null,
    you: 0,
    ...overrides,
  };
}

describe('parseServerMessage', () => {
  it('разбирает state', () => {
    const raw = JSON.stringify({ type: 'state', state: minimalState() });
    const msg = parseServerMessage(raw);
    expect(msg).not.toBeNull();
    if (msg === null) return;
    expect(msg.type).toBe('state');
    if (msg.type === 'state') {
      expect(msg.state.roomId).toBe('ABCDE');
      expect(msg.state.size).toBe(3);
    }
  });

  it('отбрасывает state без board/players', () => {
    const raw = JSON.stringify({ type: 'state', state: { roomId: 'ABCDE', you: 0 } });
    expect(parseServerMessage(raw)).toBeNull();
  });

  it('отбрасывает мусор', () => {
    expect(parseServerMessage('not json')).toBeNull();
    expect(parseServerMessage('{"type":"hack"}')).toBeNull();
    expect(parseServerMessage('42')).toBeNull();
  });
});

describe('адрес сервера из сборки', () => {
  it('без BALDA_WS_URL — сервер по умолчанию', () => {
    expect(PRODUCTION_WS_URL).toBe('wss://balda-server-mrp1.onrender.com/ws');
  });
});
