import { TABLES } from './tables';

/**
 * Режимы игры и их экономика. Бесплатно — только против бота (и временный
 * тестовый режим «с другом»). Живой онлайн задуман платным: вход только за ставку.
 */
export type PlayMode = 'bot' | 'online' | 'friend-test';

export interface ModePolicy {
  /** Можно ли играть без ставки. */
  freePlay: boolean;
  /** Минимальная ставка при платном входе. */
  minStake: number;
  /** Временный режим: уйдёт или станет платным. */
  temporary: boolean;
}

export const MODE_POLICY: Record<PlayMode, ModePolicy> = {
  bot: { freePlay: true, minStake: 0, temporary: false },
  online: { freePlay: false, minStake: TABLES[0]?.stake ?? 100, temporary: false },
  'friend-test': { freePlay: true, minStake: 0, temporary: true },
};

/** Допустим ли вход в режим с такой ставкой. */
export function canEnterMode(mode: PlayMode, stake: number): boolean {
  const p = MODE_POLICY[mode];
  if (stake === 0) return p.freePlay;
  return stake >= p.minStake;
}
