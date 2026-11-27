/**
 * Режим сравнимой съёмки (`?shots=1`): одинаковый seed → одинаковая партия, часы
 * заморожены, анимации и звук не нужны. Только для скриншотов, в игре не участвует.
 */
export interface ShotSpec {
  theme: 'night' | 'day';
  screen: 'menu' | 'game' | 'tables';
  state: 'idle' | 'cell' | 'word' | 'over';
  seed: number;
}

/** Детерминированный ГПСЧ — mulberry32. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STATES: readonly ShotSpec['state'][] = ['idle', 'cell', 'word', 'over'];

export function parseShot(search: string): ShotSpec | null {
  const p = new URLSearchParams(search);
  if (p.get('shots') !== '1') return null;
  const state = STATES.find((s) => s === p.get('state')) ?? 'idle';
  const seed = Number(p.get('seed') ?? 20260101);
  return {
    theme: p.get('theme') === 'day' ? 'day' : 'night',
    screen: p.get('screen') === 'menu' ? 'menu' : p.get('screen') === 'tables' ? 'tables' : 'game',
    state,
    seed: Number.isFinite(seed) ? seed : 20260101,
  };
}

/** Только в dev-сборке: в production-бандле ветка вырезается (import.meta.env.DEV === false). */
export function readShot(): ShotSpec | null {
  if (!import.meta.env.DEV) return null;
  return typeof location === 'undefined' ? null : parseShot(location.search);
}

/** Кадр отрисован: стенд съёмки ждёт этот флаг. */
export function markShotReady(): void {
  requestAnimationFrame(() => requestAnimationFrame(() => ((window as { __shotReady?: boolean }).__shotReady = true)));
}
