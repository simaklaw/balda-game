import { announce, mapKey, resetAnnouncements } from '../a11y';
import { Application, Container, Rectangle, Text } from 'pixi.js';
import { minWordLengthFor, REACTIONS, REACTION_COOLDOWN_MS, type CellPos } from '@balda/shared';
import { SelectionModel } from '../game/SelectionModel';
import type { BoardReader } from '../game/SelectionModel';
import type { GameNet } from '../net/GameNet';
import type { RoomState, ServerMessage } from '../net/protocol';
import { BoardView } from './BoardView';
import { Button } from './Button';
import { sound } from '../audio/Sound';
import { showDefinitionOverlay, showWordsOverlay } from './DefinitionOverlay';
import { WordsColumn } from './WordsColumn';
import { ReactionBubble } from './ReactionBubble';
import { showReactionPanel } from './ReactionPanel';
import { gameOverText } from './gameOverText';
import { HudView } from './HudView';
import { computeGameLayout, keyboardMetricsFor, PORTRAIT_ROWS } from './layout';
import { UnfitNotice } from './UnfitNotice';
import { KeyboardView } from './KeyboardView';
import { safeInsets } from './safeArea';
import { shouldReduceMotion } from '../perf';
import { bestWord } from './bestWord';
import { buildResultCard } from './ResultCard';
import { UI_FONT, palette } from '../theme';
import { markShotReady } from '../shots';
import type { ShotRoom } from '../shotRoom';
import type { ShotSpec } from '../shots';

/** Отладочные метки касаний (только по ссылке с ?dbg): для скрипта проверки ввода. */
const DBG = typeof location !== 'undefined' && location.search.includes('dbg');

export interface OnlineGameSceneCallbacks {
  onMenu: () => void;
}

const OPPONENT_REVEAL_MS = 900;
/** Показ нового слова: шаг между буквами и задержка на готовом слове. */
const REVEAL_STEP_MS = 320;
const REVEAL_HOLD_MS = 1200;
const POP_MS = 180;
const SHAKE_MS = 320;
const RECONNECT_DELAY_MS = 1500;
const MAX_RECONNECT_ATTEMPTS = 20;
/** Сверка состояния с сервером и порог тишины, после которого связь считается мёртвой. */
const HEARTBEAT_MS = 10_000;
const SILENCE_MS = 30_000;

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
}

/** Адаптер снимка RoomState под BoardReader для SelectionModel. */
class StateBoard implements BoardReader {
  private state: RoomState;

  constructor(state: RoomState) {
    this.state = state;
  }

  update(state: RoomState): void {
    this.state = state;
  }

  get size(): number {
    return this.state.size;
  }

  get(row: number, col: number): string {
    return this.state.board[row]?.[col] ?? '';
  }

  isEmpty(row: number, col: number): boolean {
    return this.get(row, col) === '';
  }
}

/** Онлайн-партия: состояние приходит от сервера, клиент только вводит ход. */
export class OnlineGameScene {
  readonly view = new Container();
  private readonly app: Application;
  private readonly net: GameNet;
  private readonly callbacks: OnlineGameSceneCallbacks;
  private state: RoomState;
  private readonly board: StateBoard;
  private readonly selection: SelectionModel;
  private readonly hud: HudView;
  private readonly words: [WordsColumn, WordsColumn];
  private readonly boardView: BoardView;
  private readonly timerText: Text;
  private readonly wordPreview: Text;
  private readonly btnCancel: Button;
  private readonly btnPass: Button;
  private readonly btnOk: Button;
  private readonly btnResign: Button;
  private readonly keyboard: KeyboardView;
  private controlWidth: number;
  private opponentCell: CellPos | null = null;
  private opponentTimer: ReturnType<typeof setTimeout> | null = null;
  /** Пошаговый показ слова, только что составленного любым из игроков. */
  private reveal: { cells: CellPos[]; shown: number } | null = null;
  private revealTimer: ReturnType<typeof setTimeout> | null = null;
  private boardX = 0;
  private boardCellSize = 0;
  private previewFits = true;
  private readonly unfitNotice = new UnfitNotice(() => this.callbacks.onMenu());
  private destroyed = false;
  private dragActive = false;
  private popStart = 0;
  private popCell: CellPos | null = null;
  private shakeUntil = 0;
  private shakeActive = false;
  private gameOverShown = false;
  private resignConfirm = false;
  private gameOverOverlay: Container | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private lastMsgAt = Date.now();
  private historyLen = 0;
  private lastGameOverMsg: Extract<ServerMessage, { type: 'game-over' }> | null = null;

  constructor(
    app: Application,
    net: GameNet,
    initialState: RoomState,
    callbacks: OnlineGameSceneCallbacks,
  ) {
    this.app = app;
    this.net = net;
    this.callbacks = callbacks;
    this.state = initialState;
    this.board = new StateBoard(initialState);
    this.historyLen = initialState.history.length;
    this.selection = new SelectionModel(
      this.board,
      minWordLengthFor(initialState.size as 3 | 5 | 7),
      false,
    );

    this.net.setHandlers({
      onMessage: (msg) => this.handleMessage(msg),
      onClose: () => this.scheduleReconnect(),
    });

    // Касания по свободному месту принимает сама сцена (hitArea во весь экран).
    this.view.eventMode = 'static';
    this.view.hitArea = new Rectangle(0, 0, app.screen.width, app.screen.height);

    const insets = safeInsets();
    const initialLayout = computeGameLayout({
      width: app.screen.width,
      height: app.screen.height,
      boardSize: initialState.size,
      insets,
      keyboardHeight: keyboardMetricsFor(app.screen.width - insets.left - insets.right, PORTRAIT_ROWS).height,
      controlCount: 4,
    });

    const meInit = initialState.players[initialState.you]?.name;
    const otherInit = initialState.players[initialState.you === 0 ? 1 : 0]?.name;
    this.hud = new HudView(app.screen.width, { human: meInit ?? 'Вы', opponent: otherInit ?? 'Соперник' });
    this.view.addChild(this.hud);
    this.words = [
      new WordsColumn('Слова', () => palette().player, (w) => showDefinitionOverlay(app, this.view, w)),
      new WordsColumn('Слова', () => palette().ai, (w) => showDefinitionOverlay(app, this.view, w)),
    ];
    this.view.addChild(this.words[0], this.words[1]);
    // Нажатие на панель игроков — список слов партии и толкования (Викисловарь).
    this.hud.eventMode = 'static';
    this.hud.cursor = 'pointer';
    this.hud.on('pointertap', () => this.openWords());

    this.boardView = new BoardView(initialState.size, initialLayout.cellSize);
    this.view.addChild(this.boardView);

    this.timerText = new Text({
      text: '',
      style: { fontFamily: UI_FONT, fontSize: 15, fill: palette().textDim },
    });
    this.timerText.anchor.set(0.5, 0);
    this.view.addChild(this.timerText);

    this.wordPreview = new Text({
      text: '',
      style: { fontFamily: UI_FONT, fontSize: 20, fill: palette().text },
    });
    this.wordPreview.anchor.set(0.5, 0);
    this.view.addChild(this.wordPreview);

    this.controlWidth = initialLayout.controlWidth;
    const controlHeight = 46;
    this.btnCancel = new Button({
      caption: 'Отмена',
      sfx: 'cancel',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 16,
      onTap: () => this.onCancel(),
    });
    this.btnPass = new Button({
      caption: 'Пропуск',
      sfx: 'skip',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 16,
      onTap: () => this.onPass(),
    });
    this.btnOk = new Button({
      caption: 'OK',
      sfx: 'confirm',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().accent,
      onTap: () => this.onSubmit(),
    });
    this.btnResign = new Button({
      caption: 'Сдаться',
      sfx: 'cancel',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 15,
      onTap: () => this.onResign(),
    });
    this.view.addChild(this.btnCancel, this.btnPass, this.btnOk, this.btnResign);

    this.keyboard = new KeyboardView(app.screen.width, (letter) => this.onLetter(letter));
    this.keyboard.visible = false;
    this.view.addChild(this.keyboard);
    this.btnReact = new Button({
      caption: 'Реакция',
      icon: 'message_square',
      sfx: 'open',
      width: 104,
      height: 32,
      color: palette().panel,
      fontSize: 13,
      onTap: () => this.openReactions(),
    });
    this.bubble = new ReactionBubble(app.ticker);
    this.view.addChild(this.btnReact, this.bubble);

    this.layout();

    this.view.on('pointerdown', (e) => {
      if (e.target === this.view) this.onPointerDown(e);
    });
    app.stage.on('pointermove', this.stageMove);
    app.stage.on('pointerup', this.stageUp);
    app.stage.on('pointerupoutside', this.stageUp);
    this.app.renderer.on('resize', this.onResize);
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    document.addEventListener('visibilitychange', this.onVisible);
    resetAnnouncements();
    window.addEventListener('keydown', this.onKey);
    app.ticker.add(this.onTicker);
    this.refresh();
  }

  private layout(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    this.view.hitArea = new Rectangle(0, 0, width, height);
    const layout = computeGameLayout({
      width,
      height,
      boardSize: this.state.size,
      insets,
      keyboardHeight: keyboardMetricsFor(width - insets.left - insets.right, PORTRAIT_ROWS).height,
      controlCount: 4,
    });
    this.sideMode = layout.wordsLeft !== undefined;
    this.hud.setStatusOnly(this.sideMode, layout.orientation === 'desktop' ? Math.max(8, layout.timerY - 26) : 8);
    this.hud.layout(layout.columnW);
    this.hud.position.set(layout.columnX, layout.hudY);
    this.words.forEach((col, i) => {
      const below = layout.wordsBelow;
      const r = this.sideMode ? (i === 0 ? layout.wordsLeft : layout.wordsRight) : (i === 0 ? below?.left : below?.right);
      this.stripMode = !this.sideMode && below !== undefined;
      col.visible = r !== undefined;
      if (r !== undefined) col.layout(r.x, r.y, r.w, r.h);
    });
    this.controlWidth = layout.controlWidth;
    this.btnCancel.setWidth(layout.controlWidth);
    this.btnPass.setWidth(layout.controlWidth);
    this.btnOk.setWidth(layout.controlWidth);
    this.btnResign.setWidth(layout.controlWidth);
    if (layout.cellSize !== this.boardCellSize) {
      this.boardCellSize = layout.cellSize;
      this.boardView.setCellSize(layout.cellSize);
    }
    this.boardX = layout.boardX;
    this.boardView.position.set(layout.boardX, layout.boardY);
    this.timerText.position.set(layout.timerX, layout.timerY);
    this.previewFits = layout.previewFits;
    this.wordPreview.position.set(layout.wordPreviewX, layout.wordPreviewY);
    this.wordPreview.visible = layout.previewFits;
    const gap = layout.controlGap;
    this.btnCancel.position.set(layout.controlX, layout.controlY);
    this.btnPass.position.set(layout.controlX + (layout.controlWidth + gap), layout.controlY);
    this.btnOk.position.set(layout.controlX + (layout.controlWidth + gap) * 2, layout.controlY);
    this.btnResign.position.set(layout.controlX + (layout.controlWidth + gap) * 3, layout.controlY);
    {
      const statusAbs = layout.hudY + (layout.orientation === 'desktop' ? Math.max(8, layout.timerY - 26) : this.sideMode ? 8 : 38);
      const boardPx = layout.cellSize * this.state.size;
      // Над доской (портрет, десктоп) — у её правого края; в альбоме с колонками — в правом верхнем углу, подальше от статуса.
      const right = this.sideMode && layout.orientation !== 'desktop' ? width - insets.right - 12 : Math.min(width - insets.right - 12, layout.boardX + boardPx);
      this.btnReact.position.set(right - this.btnReact.width, statusAbs - 2);
      this.reactAnchor = { left: layout.boardX, right: layout.boardX + boardPx, y: Math.max(layout.hudY + 4, layout.boardY - 40) };
    }
    this.keyboard.applyMetrics(layout.keyboard, layout.keyboardWidth);
    this.keyboard.position.set(layout.keyboardX, layout.keyboardY);
    this.view.addChild(this.unfitNotice);
    this.unfitNotice.update(width, height, layout.fits ? null : (layout.unfitReason ?? 'board-too-wide'));
  }

  /** Только для съёмки скриншотов: привести кадр в заданное состояние. */
  applyShot(spec: ShotSpec, room: ShotRoom): void {
    this.selection.reset();
    this.keyboard.visible = false;
    if (spec.state === 'cell') {
      for (let r = 0; r < this.state.size && this.selection.snapshot.phase === 'idle'; r++) {
        for (let c = 0; c < this.state.size && this.selection.snapshot.phase === 'idle'; c++) this.selection.tapCell(r, c);
      }
      this.keyboard.visible = true;
    } else if (spec.state === 'word' && room.pending !== null) {
      this.selection.tapCell(room.pending.cell.row, room.pending.cell.col);
      this.selection.chooseLetter(room.pending.letter);
      for (const p of room.pending.path) this.selection.extendPath(p.row, p.col);
    }
    this.refresh();
    if (spec.state === 'over' && room.gameOver !== null) this.showGameOver(room.gameOver);
    markShotReady();
  }

  private wordsOpen = false;

  /** Список слов партии; нажатие на слово показывает толкование. */
  private openWords(): void {
    if (this.destroyed || this.gameOverShown || this.wordsOpen) return;
    this.wordsOpen = true;
    showWordsOverlay(this.app, this.view, this.state.history, this.state.you === 0 ? ['Вы', 'Соперник'] : ['Соперник', 'Вы'], () => {
      this.wordsOpen = false;
    });
  }

  private onResize = (): void => {
    this.layout();
    this.refresh();
  };

  private stageMove = (e: { global: { x: number; y: number } }): void => {
    if (!this.dragActive || this.selection.snapshot.phase !== 'building') return;
    const cell = this.hitCell(e.global.x, e.global.y);
    if (this.suppressCell !== null) {
      if (cell !== null && cell.row === this.suppressCell.row && cell.col === this.suppressCell.col) return;
      this.suppressCell = null;
    }
    if (cell && this.selection.extendPath(cell.row, cell.col)) sound.play('select', this.selection.snapshot.path.length - 1);
    this.refresh();
  };

  private suppressCell: CellPos | null = null;

  private stageUp = (): void => {
    this.dragActive = false;
    this.suppressCell = null;
  };

  private readonly btnReact: Button;
  private readonly bubble: ReactionBubble;
  private lastReactAt = 0;
  private reactAnchor = { left: 0, right: 0, y: 0 };

  /** Колонки слов по бокам доски (с карточками игроков). */
  private sideMode = false;
  /** Колонки слов под доской в портрете. */
  private stripMode = false;

  private onTicker = (): void => {
    if (this.stripMode) for (const col of this.words) col.visible = !this.keyboard.visible;
    this.updateTimers();
    this.tickPop();
  };

  private hitCell(x: number, y: number): CellPos | null {
    const localX = x - this.boardX;
    const localY = y - this.boardView.position.y;
    if (localX < 0 || localY < 0) return null;
    const col = Math.floor(localX / this.boardCellSize);
    const row = Math.floor(localY / this.boardCellSize);
    if (row < 0 || col < 0 || row >= this.state.size || col >= this.state.size) return null;
    return { row, col };
  }

  private get isMyTurn(): boolean {
    return this.state.status === 'playing' && this.state.currentPlayer === this.state.you;
  }

  private onPointerDown(e: { global: { x: number; y: number } }): void {
    if (this.gameOverShown || !this.isMyTurn) return;
    this.dragActive = true;
    const cell = this.hitCell(e.global.x, e.global.y);
    if (DBG) (window as unknown as Record<string, unknown>).__pdCell = `g=${e.global.x.toFixed(0)},${e.global.y.toFixed(0)} -> ${cell === null ? 'null' : `${cell.row}:${cell.col}`}`;
    if (!cell) return;
    const phase = this.selection.snapshot.phase;
    this.suppressCell = null;
    if (phase === 'building') {
      if (this.selection.undoLastAt(cell.row, cell.col)) {
        // Тап по последней выбранной клетке снимает её; пока палец на ней, перетаскивание не вернёт выбор.
        this.suppressCell = cell;
        sound.play('tap');
      } else if (this.selection.extendPath(cell.row, cell.col)) sound.play('select', this.selection.snapshot.path.length - 1);
    } else {
      if (this.selection.tapCell(cell.row, cell.col)) sound.play('tap');
      this.keyboard.visible = this.selection.snapshot.phase === 'choosingLetter';
    }
    this.refresh();
  }

  private openReactions(): void {
    if (this.destroyed || this.gameOverShown) return;
    if (this.view.children.some((c) => c.label === 'overlay')) return;
    showReactionPanel(this.app, this.view, (id) => {
      const now = performance.now();
      if (now - this.lastReactAt < REACTION_COOLDOWN_MS) return;
      this.lastReactAt = now;
      this.net.send({ type: 'react', id });
    });
  }

  /** Физическая клавиатура: буква, Enter — «OK», Esc/Backspace — отмена. */
  private onKey = (e: KeyboardEvent): void => {
    if (this.destroyed || this.gameOverShown || e.repeat) return;
    // Открыто окно (слова, толкование) — клавиши принадлежат ему, доску не трогаем.
    if (this.view.children.some((c) => c.label === 'overlay')) return;
    const action = mapKey(e);
    if (action === null) return;
    if (action.kind === 'letter') {
      if (this.keyboard.visible) this.onLetter(action.letter);
    } else if (action.kind === 'submit') this.onSubmit();
    else this.onCancel();
    e.preventDefault();
  };

  private onCancel(): void {
    this.selection.reset();
    this.keyboard.visible = false;
    this.refresh();
  }

  /** Сдача: первый тап — подтверждение, второй — leave (resign на сервере). */
  private onResign(): void {
    if (this.gameOverShown) return;
    if (!this.resignConfirm) {
      this.resignConfirm = true;
      this.btnResign.setCaption('Точно?');
      setTimeout(() => {
        if (this.destroyed) return;
        this.resignConfirm = false;
        this.btnResign.setCaption('Сдаться');
      }, 3000);
      return;
    }
    this.resignConfirm = false;
    this.btnResign.setCaption('Сдаться');
    this.net.send({ type: 'leave' });
  }

  private onPass(): void {
    if (!this.isMyTurn || this.gameOverShown) return;
    this.net.send({ type: 'pass' });
  }

  private onSubmit(): void {
    if (!this.isMyTurn || this.gameOverShown) return;
    const move = this.selection.toMove();
    if (!move) return;
    this.net.send({ type: 'move', ...move });
    this.selection.reset();
    this.keyboard.visible = false;
    this.refresh();
  }

  private onLetter(letter: string): void {
    if (this.selection.chooseLetter(letter)) {
      sound.play('place');
      this.keyboard.visible = false;
      this.refresh();
    }
  }

  private handleMessage(msg: ServerMessage): void {
    this.lastMsgAt = Date.now();
    if (msg.type !== 'error') this.reconnectAttempts = 0;
    if (msg.type === 'error') {
      sound.play('error');
      this.triggerShake();
      this.refresh(msg.message);
      return;
    }
    if (msg.type === 'state') {
      this.applyState(msg.state);
      return;
    }
    if (msg.type === 'reaction') {
      const text = REACTIONS[msg.id];
      if (text === undefined) return;
      const side = msg.from === this.state.you ? 0 : 1;
      const a = this.reactAnchor;
      this.bubble.show(text, side, a.left, a.right, a.y);
      if (side === 1) sound.play('open');
      announce((side === 0 ? 'Вы: ' : 'Соперник: ') + text);
      return;
    }
    if (msg.type === 'joined') {
      this.reconnectAttempts = 0;
      this.applyState(msg.state);
      return;
    }
    if (msg.type === 'game-over') {
      this.reconnectAttempts = MAX_RECONNECT_ATTEMPTS;
      this.lastGameOverMsg = msg;
      this.showGameOver(msg);
    }
  }

  private applyState(state: RoomState): void {
    const prevYou = this.state.you;
    const prevLen = this.historyLen;
    this.state = state;
    this.board.update(state);
    this.historyLen = state.history.length;
    if (state.history.length === prevLen + 1 && prevLen > 0) {
      this.startReveal(state.history[state.history.length - 1]?.path);
    }
    if (state.history.length > prevLen) {
      const mine = state.history[state.history.length - 1];
      if (mine !== undefined && mine.player === prevYou) sound.play('word', mine.word.length);
    }
    if (state.history.length > prevLen && state.currentPlayer === state.you) {
      const last = state.history[state.history.length - 1];
      if (last !== undefined && last.player !== prevYou) {
        this.opponentCell = { row: last.cell.row, col: last.cell.col };
        this.startPop(last.cell);
        sound.play('opponent');
        if (this.opponentTimer !== null) clearTimeout(this.opponentTimer);
        this.opponentTimer = setTimeout(() => {
          this.opponentTimer = null;
          this.opponentCell = null;
          this.refresh();
        }, OPPONENT_REVEAL_MS);
        this.refresh('Соперник: ' + last.word.toUpperCase() + ' (+' + last.points + ')');
        this.selection.reset();
        this.keyboard.visible = false;
        this.reconnectAttempts = 0;
        return;
      }
    }
    this.selection.reset();
    this.keyboard.visible = false;
    this.reconnectAttempts = 0;
    this.refresh();
    if (state.status === 'finished' && !this.gameOverShown) {
      // Сообщение game-over могло потеряться при обрыве связи: собираем итог из состояния,
      // иначе игрок застрянет на экране доски без выхода в меню.
      this.showGameOver(
        this.lastGameOverMsg ?? {
          type: 'game-over',
          winner: state.winner,
          scores: state.players.map((p) => p.score),
          reason: state.endReason,
          deltaRating: [0, 0],
          deltaChips: [0, 0],
        },
      );
    }
  }

  /** Слово появляется по буквам, от первой к последней, со стрелками (у обоих игроков). */
  private startReveal(path: readonly CellPos[] | undefined): void {
    if (this.revealTimer !== null) clearTimeout(this.revealTimer);
    if (path === undefined || path.length < 2) {
      this.reveal = null;
      this.revealTimer = null;
      return;
    }
    const cells = path.map((c) => ({ row: c.row, col: c.col }));
    this.reveal = { cells, shown: 1 };
    const tick = (): void => {
      const r = this.reveal;
      if (r === null || this.destroyed) return;
      if (r.shown < r.cells.length) {
        r.shown += 1;
        this.revealTimer = setTimeout(tick, r.shown < r.cells.length ? REVEAL_STEP_MS : REVEAL_HOLD_MS);
      } else {
        this.reveal = null;
        this.revealTimer = null;
      }
      this.refresh();
    };
    this.revealTimer = setTimeout(tick, REVEAL_STEP_MS);
  }

  private startPop(cell: CellPos): void {
    this.popCell = { row: cell.row, col: cell.col };
    this.popStart = performance.now();
  }

  private tickPop(): void {
    if (this.popCell === null) return;
    if (shouldReduceMotion()) {
      this.boardView.setPulse(this.popCell.row, this.popCell.col, 1);
      this.popCell = null;
      return;
    }
    const t = (performance.now() - this.popStart) / POP_MS;
    if (t >= 1) {
      this.boardView.setPulse(this.popCell.row, this.popCell.col, 1);
      this.popCell = null;
      return;
    }
    const scale = 1 + 0.18 * Math.sin(t * Math.PI);
    this.boardView.setPulse(this.popCell.row, this.popCell.col, scale);
  }

  private updateTimers(): void {
    if (this.state.status !== 'playing' || this.state.turnDeadline === null) {
      this.timerText.visible = false;
      return;
    }
    this.timerText.visible = true;
    const left = this.state.turnDeadline - Date.now();
    this.timerText.text = 'На ход: ' + formatClock(left);
    this.timerText.style.fill =
      left <= 10_000 && this.isMyTurn ? palette().danger : palette().textDim;
  }

  private refresh(statusOverride?: string): void {
    const snap = this.selection.snapshot;
    let status = statusOverride ?? '';
    const me = this.state.players[this.state.you] ?? { score: 0, name: 'Вы' };
    const other = this.state.players[this.state.you === 0 ? 1 : 0] ?? { score: 0, name: 'Соперник' };
    if (status === '' && this.state.status === 'waiting') status = 'Ожидание соперника…';
    if (status === '' && this.state.status === 'playing') {
      status = this.isMyTurn ? 'Ваш ход' : 'Ход соперника';
    }
    const seats = [this.state.you, this.state.you === 0 ? 1 : 0] as const;
    const turnSide = this.state.status === 'playing' ? (this.isMyTurn ? 0 : 1) : -1;
    for (const side of [0, 1] as const) {
      const p = side === 0 ? me : other;
      this.words[side].setPlayer(this.sideMode ? { name: p.name, score: p.score, active: turnSide === side } : null);
      if (!this.sideMode) this.words[side].setTitle(p.name);
      this.words[side].setEntries(
        this.state.history.filter((h) => h.player === seats[side] && h.word !== '').map((h) => ({ word: h.word, points: h.points })),
      );
    }
    const word = snap.phase === 'building' && snap.path.length > 0 ? this.selection.currentWord() : '';
    const wordLabel = word === '' ? '' : word.toUpperCase() + '  +' + snap.path.length;
    if (!this.previewFits && wordLabel !== '') status = wordLabel;
    announce(status === '' ? '' : `${status}. Счёт ${me.score}:${other.score}`);
    this.hud.update(
      me.score,
      other.score,
      status,
      this.state.status === 'playing' ? (this.isMyTurn ? 'human' : 'opponent') : null,
    );
    this.wordPreview.text = this.previewFits ? wordLabel : '';
    this.wordPreview.visible = this.previewFits && wordLabel !== '';
    this.boardView.sync(
      (row, col) => this.board.get(row, col),
      {
        newCell: snap.newCell,
        previewLetter: snap.previewLetter,
        path: snap.path,
        aiCell: this.opponentCell,
        aiPath: [],
        reveal: this.reveal,
        showPlaceable: this.isMyTurn && snap.phase === 'idle',
      },
    );
    const active = this.isMyTurn && !this.gameOverShown;
    this.btnOk.setEnabled(active && this.selection.canSubmit());
    this.btnPass.setEnabled(active);
    this.btnCancel.setEnabled(active);
    this.btnResign.setEnabled(!this.gameOverShown);
    this.updateTimers();
    if (DBG) this.publishDebugCells();
  }

  /** ?dbg: центры пустых клеток рядом с буквами (куда можно ставить букву) — для проверки касаний. */
  private publishDebugCells(): void {
    const pts: number[][] = [];
    const n = this.state.size;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (this.board.get(r, c) !== '') continue;
        const near = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].some(([rr, cc]) => rr! >= 0 && cc! >= 0 && rr! < n && cc! < n && this.board.get(rr!, cc!) !== '');
        if (near) pts.push([Math.round(this.boardX + (c + 0.5) * this.boardCellSize), Math.round(this.boardView.position.y + (r + 0.5) * this.boardCellSize)]);
      }
    }
    (window as unknown as Record<string, unknown>).__cells = pts;
  }

  private triggerShake(): void {
    if (shouldReduceMotion()) return;
    this.shakeUntil = performance.now() + SHAKE_MS;
    if (!this.shakeActive) {
      this.shakeActive = true;
      this.app.ticker.add(this.shakeTicker);
    }
  }

  private shakeTicker = (): void => {
    const now = performance.now();
    if (now >= this.shakeUntil) {
      this.boardView.position.x = this.boardX;
      this.shakeActive = false;
      this.app.ticker.remove(this.shakeTicker);
      return;
    }
    const t = (this.shakeUntil - now) / SHAKE_MS;
    this.boardView.position.x = this.boardX + Math.sin(now / 30) * 6 * t;
  };

  private showGameOver(msg: Extract<ServerMessage, { type: 'game-over' }>): void {
    if (this.gameOverShown) return;
    this.gameOverShown = true;
    const you = this.state.you;
    sound.play(msg.winner === null ? 'draw' : msg.winner === you ? 'win' : 'lose');
    const winner = msg.winner;
    const over = gameOverText(winner === null ? null : winner === you ? 0 : 1, msg.reason);
    const score = msg.scores[you] ?? 0;
    const opponentScore = msg.scores[you === 0 ? 1 : 0] ?? 0;
    const rating = msg.deltaRating[you] ?? 0;
    const chips = msg.deltaChips[you] ?? 0;
    const bw = bestWord(this.state.history, you);
    const bestEntry = this.state.history.filter((h) => h.player === you && h.word === bw)[0];
    const other = you === 0 ? 1 : 0;
    const count = (p: number): number => this.state.history.filter((h) => h.player === p && h.word !== '').length;
    const money = [over.reason, chips > 0 ? '+' + chips + ' фишек' : '']
      .filter((x) => x !== '')
      .join(', ');
    const overlay = buildResultCard({
      headline: over.headline,
      tone: over.tone,
      scores: [score, opponentScore],
      names: ['Вы', 'Соперник'],
      note: money,
      rating,
      stats: { words: [count(you), count(other)] },
      best: bw !== '' && bestEntry !== undefined ? { word: bw, points: bestEntry.points } : null,
      buttons: [{ caption: 'В меню', sfx: 'back', primary: true, onTap: () => setTimeout(() => this.callbacks.onMenu(), 0) }],
      width: this.app.screen.width,
      height: this.app.screen.height,
      topInset: safeInsets().top,
      ticker: this.app.ticker,
    });
    this.gameOverOverlay = overlay;
    this.view.addChild(overlay);
  }

  /** Раз в 10 с просим у сервера актуальное состояние; тишина дольше 30 с — связь мертва, переподключаемся. */
  private beat(): void {
    if (this.destroyed || this.gameOverShown || this.state.status !== 'playing') return;
    if (Date.now() - this.lastMsgAt > SILENCE_MS) {
      this.lastMsgAt = Date.now();
      this.scheduleReconnect();
      return;
    }
    this.net.send({ type: 'ping' });
  }

  private onVisible = (): void => {
    if (document.visibilityState === 'visible') this.beat();
  };

  /** Обрыв связи: сервер держит слот 45 секунд — пробуем вернуться. */
  private scheduleReconnect(): void {
    if (this.destroyed || this.gameOverShown) return;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.refresh('Соединение потеряно. Обновите страницу.');
      return;
    }
    this.reconnectAttempts += 1;
    this.refresh('Соединение потеряно, переподключение…');
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(
      () => {
        this.reconnectTimer = null;
        if (this.destroyed || this.gameOverShown) return;
        void this.net.reconnect().then((ok) => {
          // Сервер недоступен (перезапуск, сон): пробуем снова, пока не исчерпаны попытки.
          if (!ok && !this.destroyed && !this.gameOverShown) this.scheduleReconnect();
        });
      },
      Math.min(RECONNECT_DELAY_MS * this.reconnectAttempts, 8000),
    );
  }

  destroy(): void {
    this.destroyed = true;
    if (this.opponentTimer !== null) clearTimeout(this.opponentTimer);
    if (this.revealTimer !== null) clearTimeout(this.revealTimer);
    if (this.heartbeat !== null) clearInterval(this.heartbeat);
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    if (this.shakeActive) {
      this.shakeActive = false;
      this.app.ticker.remove(this.shakeTicker);
    }
    this.app.ticker.remove(this.onTicker);
    this.app.stage.off('pointermove', this.stageMove);
    this.app.stage.off('pointerup', this.stageUp);
    this.app.stage.off('pointerupoutside', this.stageUp);
    this.app.renderer.off('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey);
    this.view.destroy({ children: true });
  }
}
