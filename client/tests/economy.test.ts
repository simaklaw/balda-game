import { describe, expect, it } from 'vitest';
import { ECON, buyTime, claimQuest, enterTable, hintCost, newWallet, rematch, settle, useHint } from '../src/economy/econ';
import type { Session, Wallet } from '../src/economy/econ';

function table(stake: number, coins = ECON.startCoins): { wallet: Wallet; session: Session } {
  const r = enterTable({ coins }, stake);
  if (!r.ok) throw new Error('не вошли за стол');
  return r;
}

describe('экономика: ставки и итоги', () => {
  it('ставка списывается ровно один раз при входе', () => {
    const { wallet, session } = table(250);
    expect(wallet.coins).toBe(ECON.startCoins - 250);
    expect(session.stake).toBe(250);
  });
  it('победа = ставка × 2, ничья = ставка, поражение = 0', () => {
    for (const [outcome, back] of [['win', 500], ['draw', 250], ['loss', 0]] as const) {
      const { wallet, session } = table(250);
      const r = settle(wallet, session, outcome);
      expect(r.ok && r.wallet.coins).toBe(ECON.startCoins - 250 + back);
    }
  });
  it('итог не начисляется дважды', () => {
    const { wallet, session } = table(100);
    const first = settle(wallet, session, 'win');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = settle(first.wallet, first.session, 'win');
    expect(again).toEqual({ ok: false, reason: 'settled' });
  });
  it('ставка больше кошелька — отказ, фишки не меняются', () => {
    expect(enterTable({ coins: 99 }, 100)).toEqual({ ok: false, reason: 'insufficient' });
  });
  it('свободная игра (ставка 0) ничего не списывает и не начисляет', () => {
    const { wallet, session } = table(0);
    expect(wallet.coins).toBe(ECON.startCoins);
    const r = settle(wallet, session, 'win');
    expect(r.ok && r.wallet.coins).toBe(ECON.startCoins);
  });
  it('«Ещё раз» списывает ставку заново и проверяет достаточность', () => {
    const ok = rematch({ coins: 300 }, 250);
    expect(ok.ok && ok.wallet.coins).toBe(50);
    expect(rematch({ coins: 50 }, 250)).toEqual({ ok: false, reason: 'insufficient' });
  });
});

describe('экономика: подсказки, время, задания', () => {
  it('первые бесплатные подсказки не тратят фишки; потом ровно hintPrice', () => {
    let { wallet, session } = table(100);
    const start = wallet.coins;
    for (let i = 0; i < ECON.freeHintsPerGame; i++) {
      expect(hintCost(session)).toBe(0);
      const r = useHint(wallet, session);
      if (!r.ok) throw new Error('отказ');
      ({ wallet, session } = r);
      expect(wallet.coins).toBe(start);
    }
    expect(hintCost(session)).toBe(ECON.hintPrice);
    const paid = useHint(wallet, session);
    expect(paid.ok && paid.wallet.coins).toBe(start - ECON.hintPrice);
  });
  it('платная подсказка без средств — отказ', () => {
    const session: Session = { stake: 0, hintsLeft: 0, settled: false };
    expect(useHint({ coins: ECON.hintPrice - 1 }, session)).toEqual({ ok: false, reason: 'insufficient' });
  });
  it('время: цена по предложению; в безлимитном режиме фишки не тратятся', () => {
    const { wallet, session } = table(100);
    const r = buyTime(wallet, session, 1, true);
    expect(r.ok && r.cost).toBe(45);
    expect(r.ok && r.seconds).toBe(20);
    expect(buyTime(wallet, session, 1, false)).toEqual({ ok: false, reason: 'unlimited-time' });
    expect(buyTime(wallet, session, 9, true)).toEqual({ ok: false, reason: 'bad-offer' });
  });
  it('награда за задание — ровно один раз', () => {
    const w = newWallet();
    const first = claimQuest(w, { id: 'q1', claimed: false }, ECON.questRewards[0]);
    expect(first.ok && first.wallet.coins).toBe(ECON.startCoins + 160);
    if (!first.ok) return;
    expect(claimQuest(first.wallet, first.quest, 160)).toEqual({ ok: false, reason: 'settled' });
  });
});

describe('экономика: фишки не уходят в минус ни при какой последовательности', () => {
  it('случайные операции (1000 прогонов)', () => {
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let run = 0; run < 1000; run++) {
      let wallet: Wallet = { coins: Math.floor(rnd() * 1500) };
      let session: Session | null = null;
      for (let step = 0; step < 30; step++) {
        const a = Math.floor(rnd() * 5);
        if (a === 0) {
          const r = enterTable(wallet, [0, 100, 250, 500, 10000][Math.floor(rnd() * 5)]!);
          if (r.ok) ({ wallet, session } = r);
        } else if (a === 1 && session !== null) {
          const r = useHint(wallet, session);
          if (r.ok) ({ wallet, session } = r);
        } else if (a === 2 && session !== null) {
          const r = buyTime(wallet, session, Math.floor(rnd() * 4), rnd() > 0.3);
          if (r.ok) wallet = r.wallet;
        } else if (a === 3 && session !== null) {
          const r = settle(wallet, session, (['win', 'draw', 'loss'] as const)[Math.floor(rnd() * 3)]!);
          if (r.ok) ({ wallet, session } = r);
        } else if (a === 4) {
          const r = claimQuest(wallet, { id: 'q', claimed: rnd() > 0.5 }, 160);
          if (r.ok) wallet = r.wallet;
        }
        expect(wallet.coins).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(wallet.coins)).toBe(true);
      }
    }
  });
});
