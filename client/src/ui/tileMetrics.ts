export interface TileMetrics {
  /** Зазор между клеткой и краем гнезда (с каждой стороны). */
  gap: number;
  /** Сторона гнезда/фишки. */
  slot: number;
  /** Высота боковой грани. */
  lip: number;
  /** Высота лица литеры. */
  face: number;
  /** Размер шрифта глифа. */
  glyph: number;
  /** Радиус скругления. */
  radius: number;
}

/**
 * Пропорции фишки постоянны относительно размера, а не в пикселях.
 * Глиф считается от ЛИЦА, не от клетки — иначе плотность буквы плывёт
 * между размерами доски. Радиус — доля слота, а не константа.
 */
export function tileMetrics(cell: number): TileMetrics {
  const gap = Math.max(2, Math.round(cell * 0.055));
  const slot = cell - gap * 2;
  const lip = Math.max(2, Math.round(slot * 0.1));
  const face = slot - lip;
  const glyph = Math.round(face * 0.66);
  const radius = Math.max(2, Math.min(6, Math.round(slot * 0.06)));
  return { gap, slot, lip, face, glyph, radius };
}
