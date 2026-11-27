import { describe, expect, it } from 'vitest';
import { ECON } from '../src/economy/econ';
import { TABLES, lockReason, tablePayout } from '../src/economy/tables';
import { parseWallet, serializeWallet } from '../src/economy/walletStore';

describe('столы', () => {
  it('по возрастанию ставки, номера уникальны', () => {
    expect(TABLES.map((t) => t.stake)).toEqual([...TABLES.map((t) => t.stake)].sort((a, b) => a - b));
    expect(new Set(TABLES.map((t) => t.id)).size).toBe(TABLES.length);
  });
  it('выигрыш = ставка × 2', () => {
    for (const t of TABLES) expect(tablePayout(t)).toBe(t.stake * ECON.winMultiplier);
  });
  it('на стартовый кошелёк доступны первые столы, последний закрыт с причиной', () => {
    expect(lockReason(TABLES[0]!, ECON.startCoins)).toBeNull();
    const last = TABLES[TABLES.length - 1]!;
    expect(lockReason(last, ECON.startCoins)).toMatch(/не хватает/);
  });
});

describe('хранилище кошелька', () => {
  it('круговой обмен', () => {
    expect(parseWallet(serializeWallet({ coins: 1234 }))).toEqual({ coins: 1234 });
  });
  it('пусто и мусор → стартовый кошелёк', () => {
    for (const raw of [null, undefined, '', 'не json', '{"coins":-5}', '{"coins":1.5}', '{"coins":"9"}', '[]']) {
      expect(parseWallet(raw)).toEqual({ coins: ECON.startCoins });
    }
  });
});
