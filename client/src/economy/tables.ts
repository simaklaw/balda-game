import type { Difficulty } from '@balda/shared';
import { ECON } from './econ';

/** Стол: ставка, сложность бота и размер поля задаются столом, а не отдельными селекторами. */
export interface Table {
  readonly id: number;
  readonly stake: number;
  readonly difficulty: Difficulty;
  readonly boardSize: 3 | 5 | 7;
}

/** Числовой метод организации: по возрастанию ставки (выбор по кошельку). */
export const TABLES: readonly Table[] = [
  { id: 1, stake: 100, difficulty: 'easy', boardSize: 3 },
  { id: 2, stake: 250, difficulty: 'easy', boardSize: 5 },
  { id: 3, stake: 500, difficulty: 'medium', boardSize: 3 },
  { id: 4, stake: 1000, difficulty: 'medium', boardSize: 5 },
  { id: 5, stake: 2500, difficulty: 'medium', boardSize: 7 },
  { id: 6, stake: 5000, difficulty: 'hard', boardSize: 5 },
  { id: 7, stake: 7500, difficulty: 'hard', boardSize: 7 },
  { id: 8, stake: 10000, difficulty: 'hard', boardSize: 7 },
];

export const DIFFICULTY_CAPTION: Record<Difficulty, string> = { easy: 'Легко', medium: 'Средне', hard: 'Сложно' };

export const tablePayout = (t: Table): number => t.stake * ECON.winMultiplier;

/** Причина блокировки строки; null — стол доступен. */
export function lockReason(t: Table, coins: number): string | null {
  return coins >= t.stake ? null : 'не хватает ' + (t.stake - coins).toLocaleString('ru-RU') + ' фишек';
}

export const fmt = (n: number): string => n.toLocaleString('ru-RU');
