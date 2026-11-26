import { describe, expect, it } from 'vitest';
import { stepToward } from '../src/ui/hoverStep';

describe('stepToward (hover 140 мс)', () => {
  it('за 140 мс доходит от 0 до 1, не перелетает', () => {
    let t = 0;
    for (let i = 0; i < 20; i++) t = stepToward(t, 1, 16.7);
    expect(t).toBe(1);
  });
  it('первый кадр уже даёт реакцию (отклик не откладывается)', () => {
    expect(stepToward(0, 1, 16.7)).toBeGreaterThan(0.1);
  });
  it('обратно к 0 так же плавно', () => {
    expect(stepToward(1, 0, 70)).toBeCloseTo(0.5, 5);
    expect(stepToward(0.1, 0, 1000)).toBe(0);
  });
});
