/**
 * Варианты оранжевого акцента (графитовая база общая). Временный механизм выбора:
 * после решения владельца остаётся один вариант, этот файл и ?variant= удаляются.
 * day — затемнённый вариант для светлой темы, тон тот же (±3°).
 */
export const ACCENTS = {
  A: { name: 'Апельсин', hot: 0xff7a18, hot2: 0xff9a45, hotDk: 0xd95f08, day: 0xae4f0f, dayDk: 0x8f3f08 },
  B: { name: 'Мандарин', hot: 0xff8f2e, hot2: 0xffab5c, hotDk: 0xde7016, day: 0xa75514, dayDk: 0x96480c },
  C: { name: 'Пламя', hot: 0xff6a0f, hot2: 0xff8c42, hotDk: 0xd45108, day: 0xb04a0c, dayDk: 0x8a3606 },
  D: { name: 'Янтарь', hot: 0xffa033, hot2: 0xffbb63, hotDk: 0xe0821a, day: 0xc87520, dayDk: 0x9e570e },
  E: { name: 'Приглушённый', hot: 0xe86f1c, hot2: 0xf58f42, hotDk: 0xbf5510, day: 0xa45617, dayDk: 0x83400c },
} as const;

export type VariantId = keyof typeof ACCENTS;

/** Вариант: ?variant=A…E (в обычной сборке без параметра — A). */
export function variantFrom(search: string): VariantId {
  const v = new URLSearchParams(search).get('variant');
  return v !== null && v in ACCENTS ? (v as VariantId) : 'A';
}

export function currentVariant(): VariantId {
  return variantFrom(typeof location === 'undefined' ? '' : location.search);
}
