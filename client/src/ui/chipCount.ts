const MAX_CHIPS = 12;

/** Сколько заготовок полетит: не больше 12 и не больше разницы очков. */
export function chipCount(margin: number): number {
  return Math.min(MAX_CHIPS, Math.max(0, Math.floor(margin)));
}
