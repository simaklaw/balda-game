import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommitWindow } from '../src/game/CommitWindow';

describe('CommitWindow', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ход не применяется сразу', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    expect(commit).not.toHaveBeenCalled();
    expect(w.pending).toBe(true);
  });

  it('по истечении окна ход применяется ровно один раз', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    vi.advanceTimersByTime(399);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5);
    vi.advanceTimersByTime(2000);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith('кот');
    expect(w.pending).toBe(false);
  });

  it('отмена в окне: ход не применяется, выделение можно начать заново', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    expect(w.cancel()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(commit).not.toHaveBeenCalled();
    expect(w.cancel()).toBe(false);
  });

  it('dispose во время окна: ход не применяется, таймера нет', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    w.dispose();
    vi.advanceTimersByTime(1000);
    expect(commit).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('OK (flush) в окне применяет сразу и без двойного применения', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    expect(w.flush()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(w.flush()).toBe(false);
  });

  it('повторный begin заменяет ход: применяется только последний', () => {
    const commit = vi.fn();
    const w = new CommitWindow<string>(400, commit);
    w.begin('кот');
    w.begin('кит');
    vi.advanceTimersByTime(1000);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith('кит');
  });
});
