import { describe, expect, it, vi } from 'vitest';

// pixi.js не импортируется в node-окружении; градиент подменяем простой записью.
vi.mock('../src/ui/gradients', () => ({
  linearGradient: (vertical: boolean, stops: unknown) => ({ gradient: { vertical, stops } }),
}));

import { drawSlab } from '../src/ui/Slab';
import type { SlabCanvas, SlabSpec } from '../src/ui/Slab';

const spec: SlabSpec = { x: 2, y: 3, w: 60, h: 60, lip: 6, radius: 4, face: 0xf2efe8, edge: 0x7a7f84 };

/** Записывающий холст: список вызовов с аргументами. */
function record(s: SlabSpec): string[] {
  const log: string[] = [];
  const canvas: SlabCanvas = {
    roundRect: (...a) => (log.push('roundRect ' + a.join(',')), canvas),
    rect: (...a) => (log.push('rect ' + a.join(',')), canvas),
    moveTo: (...a) => (log.push('moveTo ' + a.join(',')), canvas),
    lineTo: (...a) => (log.push('lineTo ' + a.join(',')), canvas),
    fill: (st) => (log.push('fill ' + JSON.stringify(st)), canvas),
    stroke: (st) => (log.push('stroke ' + JSON.stringify(st)), canvas),
  };
  drawSlab(canvas, s);
  return log;
}

describe('drawSlab', () => {
  it('детерминирован: одинаковая спецификация — идентичный список команд', () => {
    expect(record(spec)).toEqual(record({ ...spec }));
  });

  it('плита: тень, грань и лицо — грань смещена вниз на lip, лицо выше', () => {
    const log = record(spec);
    expect(log).toContain('roundRect 2,9,60,54,4'); // грань: y + lip, высота h − lip
    expect(log).toContain('roundRect 2,3,60,54,4'); // лицо
    expect(log.some((l) => l.startsWith('stroke'))).toBe(true); // блик
  });

  it('гнездо рисуется иначе, чем плита', () => {
    expect(record({ ...spec, recessed: true })).not.toEqual(record(spec));
  });

  it('слои base + face вместе дают те же команды, что all', () => {
    const all = record(spec);
    const parts = [...record({ ...spec, layer: 'base' }), ...record({ ...spec, layer: 'face' })];
    expect(parts).toEqual(all);
  });

  it('highlight:false убирает блик', () => {
    expect(record({ ...spec, highlight: false }).some((l) => l.startsWith('stroke'))).toBe(false);
  });
});
