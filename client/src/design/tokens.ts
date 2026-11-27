/**
 * Токены дизайна: единственное место для пространства, радиусов, граней,
 * длительностей и кривых. Экземпляры одного блока идентичны, разновидностей — минимум.
 * Пропорции литеры — в ui/tileMetrics.ts (доли, не пиксели).
 */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Радиусы: литера, клавиша, кнопка, карточка, лист/окно. */
export const RADIUS = { tile: 2, key: 6, btn: 7, card: 11, sheet: 14 } as const;

/** Высота боковой грани: у литеры — доля слота, у остальных — пиксели. */
export const LIP = { tile: 0.1, key: 3, btn: 3, card: 4 } as const;

/** Длительности, мс. */
export const DUR = { tap: 70, hover: 140, drop: 200, sheet: 300, fly: 520 } as const;

export const EASE = {
  out: (t: number): number => 1 - Math.pow(1 - t, 3),
  inOut: (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t: number): number => {
    const c = 2.70158;
    return 1 + c * Math.pow(t - 1, 3) + (c - 1) * Math.pow(t - 1, 2);
  },
} as const;
