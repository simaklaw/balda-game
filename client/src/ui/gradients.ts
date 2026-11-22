import { FillGradient } from 'pixi.js';

const cache = new Map<string, FillGradient>();
const MAX_CACHED = 64;

/** Линейный градиент в локальных координатах фигуры; кэшируется по ключу, кэш ограничен. */
export function linearGradient(
  vertical: boolean,
  stops: ReadonlyArray<readonly [number, number]>,
): FillGradient {
  const key = (vertical ? 'v' : 'd') + stops.map(([o, c]) => o + ':' + c).join('|');
  let g = cache.get(key);
  if (g === undefined) {
    if (cache.size >= MAX_CACHED) cache.clear();
    g = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: vertical ? { x: 0, y: 1 } : { x: 1, y: 1 },
      colorStops: stops.map(([offset, color]) => ({ offset, color })),
      textureSpace: 'local',
    });
    cache.set(key, g);
  }
  return g;
}
