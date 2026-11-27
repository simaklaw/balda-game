import { DUR } from '../design/tokens';

/** Шаг линейного перехода к цели (0…1) за dtMs при полной длительности durationMs. */
export function stepToward(current: number, target: number, dtMs: number, durationMs = DUR.hover): number {
  const step = dtMs / durationMs;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}
