import { describe, expect, it } from 'vitest';
import { Dawg } from '@balda/shared';
import type { GameConfig } from '@balda/shared';
import { decodeSignal, encodeSignal } from '../src/net/p2p/codec';
import { HostGame } from '../src/net/p2p/hostGame';
import { candidateSummary } from '../src/net/p2p/link';
import { ChunkAssembler, chunkPayload, formatRoomCode, makeRoomCode, normalizeRoomCode, parseRelayEvent, topicFor } from '../src/net/p2p/room';

import type { ServerMessage } from '../src/net/protocol';

describe('код связи', () => {
  const sig = { type: 'offer' as const, sdp: 'v=0\r\no=- 1 2 IN IP4 0.0.0.0\r\na=ice-ufrag:абв\r\n', name: 'Анна' };
  it('чужое имя обрезается, слишком длинный код отклоняется', () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ t: 'offer', s: sig.sdp, n: 'Я'.repeat(200) }));
    const raw = 'BD1.' + btoa(String.fromCharCode(...bytes));
    expect(decodeSignal(raw, 'offer').name.length).toBe(24);
    expect(() => decodeSignal(encodeSignal(sig) + 'A'.repeat(30_000), 'offer')).toThrow(/слишком длинный/);
  });
  it('кодируется и читается обратно вместе с именем (в том числе кириллицей)', () => {
    expect(decodeSignal(encodeSignal(sig), 'offer')).toEqual(sig);
  });
  it('пробелы и переносы от мессенджера не мешают', () => {
    const code = encodeSignal(sig);
    const wrapped = code.slice(0, 20) + '\n  ' + code.slice(20, 60) + ' \r\n' + code.slice(60);
    expect(decodeSignal(wrapped, 'offer').sdp).toBe(sig.sdp);
  });
  it('посторонний текст, обрезанный код и перепутанные роли отклоняются понятной ошибкой', () => {
    expect(() => decodeSignal('привет', 'offer')).toThrow(/Не код/);
    expect(() => decodeSignal(encodeSignal(sig).slice(0, 30), 'offer')).toThrow(/повреждён/);
    expect(() => decodeSignal(encodeSignal(sig), 'answer')).toThrow(/код хоста/);
    expect(() => decodeSignal(encodeSignal({ ...sig, type: 'answer' }), 'offer')).toThrow(/ответный/);
  });
});

describe('партия с другом у хоста', () => {
  const CONFIG: GameConfig = { boardSize: 3, allowDiagonal: false, minWordLength: 2, maxSkipsInRow: 3 };
  const make = () => {
    const toGuest: ServerMessage[] = [];
    const toHost: ServerMessage[] = [];
    const g = new HostGame({
      dawg: Dawg.fromWords(['бал', 'ак', 'ол', 'бо', 'сок', 'лак']),
      hostName: 'Хост',
      guestName: 'Гость',
      sendToGuest: (m) => toGuest.push(m),
      config: CONFIG,
      turnMs: 0,
      startWord: 'бал',
    });
    g.hostNet.setHandlers({ onMessage: (m) => toHost.push(m) });
    return { g, toGuest, toHost };
  };

  it('реакция гостя и хоста уходит обоим с индексом отправителя', () => {
    const { g, toGuest, toHost } = make();
    g.onGuestRaw('{"type":"react","id":2}');
    expect(toHost).toContainEqual({ type: 'reaction', from: 1, id: 2 });
    expect(toGuest).toContainEqual({ type: 'reaction', from: 1, id: 2 });
    g.hostNet.send({ type: 'react', id: 0 });
    expect(toHost).toContainEqual({ type: 'reaction', from: 0, id: 0 });
    expect(toGuest).toContainEqual({ type: 'reaction', from: 0, id: 0 });
    g.dispose();
  });

  it('реакция с неизвестным id игнорируется, ход не меняется, после dispose — тишина', () => {
    const { g, toGuest, toHost } = make();
    const before = toGuest.length + toHost.length;
    g.onGuestRaw('{"type":"react","id":99}');
    g.onGuestRaw('{"type":"react","id":"x"}');
    expect(toGuest.length + toHost.length).toBe(before);
    g.hostNet.send({ type: 'react', id: 1 });
    expect(toHost.filter((m) => m.type === 'state')).toHaveLength(0);
    g.dispose();
    const after = toGuest.length + toHost.length;
    g.onGuestRaw('{"type":"react","id":3}');
    expect(toGuest.length + toHost.length).toBe(after);
  });

  it('хост — игрок 0, гость сразу получает joined со своим слотом', () => {
    const { g, toGuest } = make();
    expect(g.hostState.you).toBe(0);
    const joined = toGuest.find((m) => m.type === 'joined');
    expect(joined?.type === 'joined' && joined.you).toBe(1);
    expect(joined?.type === 'joined' && joined.state.players.map((p) => p.name)).toEqual(['Хост', 'Гость']);
    g.dispose();
  });

  it('ход передаётся от хоста к гостю и обратно, оба видят одно состояние', () => {
    const { g, toGuest, toHost } = make();
    g.hostNet.send({ type: 'pass' });
    const guestState = [...toGuest].reverse().find((m) => m.type === 'state');
    const hostState = [...toHost].reverse().find((m) => m.type === 'state');
    expect(guestState?.type === 'state' && guestState.state.currentPlayer).toBe(1);
    expect(hostState?.type === 'state' && hostState.state.currentPlayer).toBe(1);
    g.onGuestRaw(JSON.stringify({ type: 'pass' }));
    // Два пропуска подряд — партия окончена по правилам, итог видят оба.
    expect(toHost.some((m) => m.type === 'game-over')).toBe(true);
    expect(toGuest.some((m) => m.type === 'game-over')).toBe(true);
    g.dispose();
  });

  it('гость не может ходить вне очереди, мусор из канала игнорируется', () => {
    const { g, toGuest } = make();
    const before = toGuest.length;
    g.onGuestRaw('{не json');
    g.onGuestRaw(JSON.stringify({ type: 'evil' }));
    g.onGuestRaw(JSON.stringify({ type: 'pass' })); // сейчас ход хоста
    const errors = toGuest.slice(before).filter((m) => m.type === 'error');
    expect(errors.length).toBe(1);
    g.dispose();
  });

  it('после закрытия партия ничего не шлёт гостю', () => {
    const { g, toGuest } = make();
    g.dispose();
    const n = toGuest.length;
    g.hostNet.send({ type: 'pass' });
    g.onGuestGone();
    expect(toGuest.length).toBe(n);
  });
});


describe('сводка маршрутов', () => {
  it('считает кандидатов по типам', () => {
    const sdp = [
      'a=candidate:1 1 udp 2122260223 192.168.0.5 5000 typ host',
      'a=candidate:2 1 udp 1686052607 85.1.2.3 5000 typ srflx raddr 192.168.0.5 rport 5000',
      'a=candidate:3 1 udp 41885439 5.6.7.8 49000 typ relay raddr 85.1.2.3 rport 5000',
      'a=candidate:4 1 tcp 1518280447 192.168.0.5 9 typ host tcptype active',
    ].join('\r\n');
    expect(candidateSummary(sdp)).toEqual({ host: 2, srflx: 1, relay: 1 });
    expect(candidateSummary('')).toEqual({ host: 0, srflx: 0, relay: 0 });
  });
});


describe('код комнаты', () => {
  it('генерируется из однозначных символов нужной длины', () => {
    for (let i = 0; i < 200; i++) {
      const c = makeRoomCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      expect(normalizeRoomCode(c)).toBe(c);
    }
  });
  it('ввод с дефисом, пробелами и в нижнем регистре принимается', () => {
    expect(normalizeRoomCode(' k7m2-qx4r ')).toBe('K7M2QX4R');
    expect(formatRoomCode('K7M2QX4R')).toBe('K7M2-QX4R');
    expect(topicFor('K7M2QX4R')).toBe('balda-p2p-K7M2QX4R');
  });
  it('неверные коды отклоняются', () => {
    expect(normalizeRoomCode('K7M2QX4')).toBeNull();
    expect(normalizeRoomCode('K7M2QX40')).toBeNull(); // 0 нет в алфавите
    expect(normalizeRoomCode('')).toBeNull();
  });
});

describe('события комнаты', () => {
  const ev = (m: unknown) => JSON.stringify({ event: 'message', message: JSON.stringify(m) });
  it('разбирает приветствие, предложение, ответ и кандидатов', () => {
    expect(parseRelayEvent(ev({ from: 'g', k: 'hello', name: 'Аня' }))).toEqual({ kind: 'msg', msg: { from: 'g', k: 'hello', name: 'Аня' } });
    expect(parseRelayEvent(ev({ from: 'h', k: 'offer', sdp: 'v=0', name: 'Хост' }))).toEqual({ kind: 'msg', msg: { from: 'h', k: 'offer', sdp: 'v=0', name: 'Хост' } });
    const ice = parseRelayEvent(ev({ from: 'g', k: 'ice', c: [{ candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host' }, 5, null] }));
    expect(ice).toEqual({ kind: 'msg', msg: { from: 'g', k: 'ice', c: [{ candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host' }] } });
  });
  it('служебное «open» распознаётся, мусор и чужие форматы — нет', () => {
    expect(parseRelayEvent(JSON.stringify({ event: 'open' }))).toEqual({ kind: 'open' });
    expect(parseRelayEvent(JSON.stringify({ event: 'keepalive' }))).toBeNull();
    expect(parseRelayEvent('не json')).toBeNull();
    expect(parseRelayEvent(ev({ from: 'x', k: 'hello' }))).toBeNull();
    expect(parseRelayEvent(ev({ from: 'h', k: 'offer', sdp: '' }))).toBeNull();
    expect(parseRelayEvent(JSON.stringify({ event: 'message', message: 'просто текст' }))).toBeNull();
  });
});

describe('запасной путь через сервис обмена', () => {
  it('длинное сообщение режется на куски и собирается обратно в исходном виде', () => {
    const text = JSON.stringify({ type: 'state', pad: 'ы'.repeat(5000) });
    const parts = chunkPayload('h', text, 'a1');
    expect(parts.length).toBeGreaterThan(2);
    const asm = new ChunkAssembler();
    let out: string | null = null;
    for (const p of parts) {
      if (p.k !== 'd') throw new Error('ожидался кусок данных');
      // каждый кусок проходит через формат сервиса: JSON в JSON
      const ev = parseRelayEvent(JSON.stringify({ event: 'message', message: JSON.stringify(p) }));
      if (ev?.kind !== 'msg' || ev.msg.k !== 'd') throw new Error('кусок не распознан');
      out = asm.push(ev.msg);
    }
    expect(out).toBe(text);
  });

  it('куски в перепутанном порядке тоже собираются, чужой идентификатор не мешает', () => {
    const parts = chunkPayload('g', 'x'.repeat(4000), 'b2').filter((p) => p.k === 'd');
    const asm = new ChunkAssembler();
    const [first, ...rest] = parts;
    expect(first).toBeDefined();
    expect(asm.push({ from: 'g', k: 'd', id: 'other', i: 0, n: 2, d: 'zz' })).toBeNull();
    let out: string | null = null;
    for (const p of [...rest].reverse()) if (p.k === 'd') out = asm.push(p);
    expect(out).toBeNull();
    if (first?.k === 'd') out = asm.push(first);
    expect(out).toBe('x'.repeat(4000));
  });

  it('битые куски отбрасываются', () => {
    const asm = new ChunkAssembler();
    expect(asm.push({ from: 'h', k: 'd', id: 'c', i: 5, n: 2, d: 'a' })).toBeNull();
    expect(parseRelayEvent(JSON.stringify({ event: 'message', message: JSON.stringify({ from: 'h', k: 'd', id: 1 }) }))).toBeNull();
  });

});
