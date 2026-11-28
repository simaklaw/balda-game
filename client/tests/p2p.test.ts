import { describe, expect, it } from 'vitest';
import { Dawg } from '@balda/shared';
import type { GameConfig } from '@balda/shared';
import { decodeSignal, encodeSignal } from '../src/net/p2p/codec';
import { HostGame } from '../src/net/p2p/hostGame';
import { candidateSummary } from '../src/net/p2p/link';
import type { ServerMessage } from '../src/net/protocol';

describe('код связи', () => {
  const sig = { type: 'offer' as const, sdp: 'v=0\r\no=- 1 2 IN IP4 0.0.0.0\r\na=ice-ufrag:абв\r\n', name: 'Анна' };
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
