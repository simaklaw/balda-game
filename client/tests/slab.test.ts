import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawSlab } from '../src/ui/Slab';
import type { SlabSpec } from '../src/ui/Slab';

const spec: SlabSpec = { x: 2, y: 3, w: 60, h: 60, lip: 6, radius: 4, face: 0xf2efe8, edge: 0x7a7f84 };

function kinds(s: SlabSpec): string[] {
  const g = new Graphics();
  drawSlab(g, s);
  return g.context.instructions.map((i) => i.action);
}

describe('drawSlab', () => {
  it('детерминирован: одинаковая спецификация — одинаковые команды', () => {
    expect(kinds(spec)).toEqual(kinds({ ...spec }));
  });

  it('плита = тень + грань + лицо (+ блик-линия); гнездо — свой набор', () => {
    expect(kinds(spec).length).toBeGreaterThanOrEqual(4);
    expect(kinds({ ...spec, recessed: true })).not.toEqual(kinds(spec));
  });

  it('слои base и face вместе дают то же число команд, что all (без блика-дубля)', () => {
    const all = kinds(spec).length;
    const parts = kinds({ ...spec, layer: 'base' }).length + kinds({ ...spec, layer: 'face' }).length;
    expect(parts).toBe(all);
  });

  it('highlight:false убирает блик', () => {
    expect(kinds({ ...spec, highlight: false }).length).toBeLessThan(kinds(spec).length);
  });
});
