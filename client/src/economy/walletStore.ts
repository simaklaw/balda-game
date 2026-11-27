import { newWallet } from './econ';
import type { Wallet } from './econ';

export const WALLET_KEY = 'balda.wallet';

/** Кошелёк из хранилища; битые и отрицательные данные заменяются стартовым кошельком. */
export function parseWallet(raw: string | null | undefined): Wallet {
  if (raw === null || raw === undefined) return newWallet();
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data === 'object' && data !== null && 'coins' in data) {
      const coins = (data as { coins: unknown }).coins;
      if (typeof coins === 'number' && Number.isInteger(coins) && coins >= 0 && coins <= 1_000_000_000) return { coins };
    }
  } catch {
    /* повреждённое хранилище — начинаем заново */
  }
  return newWallet();
}

export const serializeWallet = (w: Wallet): string => JSON.stringify({ coins: w.coins });
