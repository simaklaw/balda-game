/** Быстрые реакции в партии: только готовые фразы (без свободного текста — нечего модерировать). */
export const REACTIONS: readonly string[] = [
  'Хороший ход!',
  'Ого!',
  'Не повезло',
  'Думаю…',
  'Удачи!',
  'Давай ещё!',
];

/** Минимальная пауза между реакциями одного игрока, мс. */
export const REACTION_COOLDOWN_MS = 1500;

export const isReactionId = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < REACTIONS.length;
