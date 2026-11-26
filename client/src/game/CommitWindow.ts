/**
 * Окно отмены: ход, выделенный пальцем, уходит не сразу, а через короткую паузу.
 * Тап в течение окна отменяет ход; OK применяет немедленно. Применение — ровно
 * один раз, после dispose() — никогда.
 */
export class CommitWindow<T> {
  private pendingMove: T | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly ms: number,
    private readonly onCommit: (move: T) => void,
  ) {}

  get pending(): boolean {
    return this.pendingMove !== null;
  }

  /** Открыть окно; уже открытое заменяется (прежний ход не применяется). */
  begin(move: T): void {
    this.clearTimer();
    this.pendingMove = move;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.ms);
  }

  /** Отменить ход; true — окно было открыто. */
  cancel(): boolean {
    if (this.pendingMove === null) return false;
    this.clearTimer();
    this.pendingMove = null;
    return true;
  }

  /** Применить ход немедленно; true — было что применять. */
  flush(): boolean {
    const move = this.pendingMove;
    if (move === null) return false;
    this.clearTimer();
    this.pendingMove = null;
    this.onCommit(move);
    return true;
  }

  dispose(): void {
    this.cancel();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
