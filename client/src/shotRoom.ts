/**
 * Тестовая комната для скриншотов (`?shots=1`): настоящая партия «Балды» между двумя
 * игроками (ходы подбирает движок), собранная в RoomState, и сеть-заглушка.
 * В игре не участвует: используется только стендом съёмки.
 */
import { Game, defaultConfigFor, findAiMove, pickStartWord } from '@balda/shared';
import type { CellPos, Dawg } from '@balda/shared';
import type { GameNet } from './net/GameNet';
import type { RoomState, ServerMessage } from './net/protocol';
import type { ShotSpec } from './shots';

export interface ShotRoom {
  state: RoomState;
  net: GameNet;
  /** Для состояния «word»: готовый ход, который сцена выстраивает в выделение. */
  pending: { cell: CellPos; letter: string; path: CellPos[] } | null;
  /** Для состояния «over»: сообщение, завершающее партию. */
  gameOver: Extract<ServerMessage, { type: 'game-over' }> | null;
}

export function buildShotRoom(spec: ShotSpec, dawg: Dawg, size: 3 | 5 | 7 = 5): ShotRoom {
  const config = defaultConfigFor(size);
  const g = new Game(dawg, config, pickStartWord(size, Math.random), 2);
  const step = (player: 0 | 1, level: 'easy' | 'hard'): void => {
    const c = findAiMove(g.board, g.dawg, g.config, g.usedWords, level, Math.random);
    if (c === null) g.pass(player);
    else g.submitMove({ letter: c.letter, cell: c.cell, path: c.path, player });
  };
  if (spec.state === 'over') {
    for (let i = 0; i < 80 && g.status === 'playing'; i++) step(g.currentPlayer === 1 ? 1 : 0, 'easy');
  } else {
    for (let i = 0; i < 6; i++) step(i % 2 === 0 ? 0 : 1, 'easy');
  }
  let pending: ShotRoom['pending'] = null;
  if (spec.state === 'word' && g.status === 'playing') {
    const c = findAiMove(g.board, g.dawg, g.config, g.usedWords, 'hard', Math.random);
    if (c !== null) pending = { cell: c.cell, letter: c.letter, path: c.path };
  }
  const rows: string[][] = [];
  for (let r = 0; r < size; r++) {
    const row: string[] = [];
    for (let c = 0; c < size; c++) row.push(g.board.get(r, c));
    rows.push(row);
  }
  const state: RoomState = {
    roomId: 'SHOT',
    size,
    board: rows,
    players: [
      { name: 'Игрок', score: g.players[0]!.score, connected: true },
      { name: 'Соперник', score: g.players[1]!.score, connected: true },
    ],
    currentPlayer: g.status === 'playing' ? 0 : g.currentPlayer,
    status: g.status,
    history: g.history.map((h) => ({ ...h })),
    winner: g.winner,
    endReason: g.endReason,
    turnDeadline: spec.state === 'over' ? null : Date.now() + 83_000,
    you: 0,
  };
  const gameOver: ShotRoom['gameOver'] =
    spec.state === 'over'
      ? {
          type: 'game-over',
          winner: g.winner,
          scores: [g.players[0]!.score, g.players[1]!.score],
          reason: g.endReason,
          deltaRating: [g.winner === 0 ? 12 : g.winner === 1 ? -12 : 0, g.winner === 1 ? 12 : g.winner === 0 ? -12 : 0],
          deltaChips: [0, 0],
        }
      : null;
  const net: GameNet = {
    setHandlers: () => undefined,
    send: () => undefined,
    reconnect: () => Promise.resolve(false),
    close: () => undefined,
  };
  return { state, net, pending, gameOver };
}
