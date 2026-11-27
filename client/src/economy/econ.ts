/**
 * Экономика фишек: чистая модель без UI. Фишки зарабатываются игрой и не покупаются.
 * Любая операция возвращает новое состояние; отказ — явная причина, а не исключение.
 */
export const ECON = {
  startCoins: 800,
  hintPrice: 40,
  freeHintsPerGame: 3,
  timeOffers: [
    { s: 10, p: 25 },
    { s: 20, p: 45 },
    { s: 30, p: 70 },
  ],
  questRewards: [160, 180, 200, 250],
  winMultiplier: 2,
  drawReturnsStake: true,
} as const;

export interface Wallet {
  coins: number;
}

/** Партия за столом: ставка списана при входе и учитывается ровно один раз. */
export interface Session {
  readonly stake: number;
  readonly hintsLeft: number;
  readonly settled: boolean;
}

export type Outcome = 'win' | 'draw' | 'loss';
export type Refusal = 'insufficient' | 'settled' | 'unlimited-time' | 'bad-offer';

export type Result<T> = ({ ok: true } & T) | { ok: false; reason: Refusal };

export function newWallet(): Wallet {
  return { coins: ECON.startCoins };
}

/** Вход за стол: ставка списывается один раз. Ставка 0 — свободная игра. */
export function enterTable(wallet: Wallet, stake: number): Result<{ wallet: Wallet; session: Session }> {
  if (!Number.isInteger(stake) || stake < 0 || wallet.coins < stake) return { ok: false, reason: 'insufficient' };
  return {
    ok: true,
    wallet: { coins: wallet.coins - stake },
    session: { stake, hintsLeft: ECON.freeHintsPerGame, settled: false },
  };
}

/** Итог партии: победа — ставка × 2, ничья — ставка, поражение — 0. Повторно не начисляет. */
export function settle(wallet: Wallet, session: Session, outcome: Outcome): Result<{ wallet: Wallet; session: Session }> {
  if (session.settled) return { ok: false, reason: 'settled' };
  const payout =
    outcome === 'win' ? session.stake * ECON.winMultiplier : outcome === 'draw' && ECON.drawReturnsStake ? session.stake : 0;
  return { ok: true, wallet: { coins: wallet.coins + payout }, session: { ...session, settled: true } };
}

/** Цена подсказки в момент решения: 0, пока есть бесплатные, иначе hintPrice. */
export function hintCost(session: Session): number {
  return session.hintsLeft > 0 ? 0 : ECON.hintPrice;
}

export function useHint(wallet: Wallet, session: Session): Result<{ wallet: Wallet; session: Session; cost: number }> {
  if (session.settled) return { ok: false, reason: 'settled' };
  if (session.hintsLeft > 0) {
    return { ok: true, wallet, session: { ...session, hintsLeft: session.hintsLeft - 1 }, cost: 0 };
  }
  if (wallet.coins < ECON.hintPrice) return { ok: false, reason: 'insufficient' };
  return { ok: true, wallet: { coins: wallet.coins - ECON.hintPrice }, session, cost: ECON.hintPrice };
}

/** Добавить секунд к часам. В безлимитном режиме не тратит фишки и отказывает. */
export function buyTime(
  wallet: Wallet,
  session: Session,
  offerIndex: number,
  timeLimited: boolean,
): Result<{ wallet: Wallet; seconds: number; cost: number }> {
  if (session.settled) return { ok: false, reason: 'settled' };
  if (!timeLimited) return { ok: false, reason: 'unlimited-time' };
  const offer = ECON.timeOffers[offerIndex];
  if (offer === undefined) return { ok: false, reason: 'bad-offer' };
  if (wallet.coins < offer.p) return { ok: false, reason: 'insufficient' };
  return { ok: true, wallet: { coins: wallet.coins - offer.p }, seconds: offer.s, cost: offer.p };
}

export interface QuestClaim {
  readonly id: string;
  readonly claimed: boolean;
}

/** Награда за задание начисляется ровно один раз. */
export function claimQuest(wallet: Wallet, quest: QuestClaim, reward: number): Result<{ wallet: Wallet; quest: QuestClaim }> {
  if (quest.claimed) return { ok: false, reason: 'settled' };
  return { ok: true, wallet: { coins: wallet.coins + reward }, quest: { ...quest, claimed: true } };
}

/** «Ещё раз»: новая ставка проверяется и списывается заново. */
export function rematch(wallet: Wallet, stake: number): Result<{ wallet: Wallet; session: Session }> {
  return enterTable(wallet, stake);
}
