import { announce, mapKey } from '../a11y';
import { Application, Container, FederatedPointerEvent, Graphics, Text } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { CellPos, Dawg, Difficulty, MoveErrorCode } from '@balda/shared';
import { defaultConfigFor, findAiMove, pickStartWord } from '@balda/shared';
import { ActionStrip, STRIP_HEIGHT } from './ActionStrip';
import type { HintTier } from './ActionStrip';
import { LocalGameController } from '../game/LocalGameController';
import { markShotReady } from '../shots';
import type { ShotSpec } from '../shots';
import { CommitWindow } from '../game/CommitWindow';
import { SelectionModel } from '../game/SelectionModel';
import { TIME_PRESETS, TimerModel } from '../game/TimerModel';
import type { TimeControlKind } from '../game/TimerModel';
import { showDefinitionOverlay } from './DefinitionOverlay';
import { BoardView } from './BoardView';
import { Button } from './Button';
import { sound } from '../audio/Sound';
import { gameOverText } from './gameOverText';
import { HudView } from './HudView';
import { computeGameLayout, keyboardMetricsFor, PORTRAIT_ROWS } from './layout';
import { UnfitNotice } from './UnfitNotice';
import { KeyboardView } from './KeyboardView';
import { safeInsets } from './safeArea';
import { ScrambleText } from './ScrambleText';
import { bestWord } from './bestWord';
import { letterSalute } from './salute';
import { transferChips } from './chips';
import { DISPLAY_FONT, UI_FONT, palette } from '../theme';
import { shouldReduceMotion } from '../perf';

export interface GameSceneOptions {
  dawg: Dawg;
  difficulty: Difficulty;
  boardSize: 3 | 5 | 7;
  timeControl: TimeControlKind;
  /** Ставка стола (фишки); 0 или не задана — свободная игра. */
  stake?: number;
  /** Имя и аватар игрока из профиля площадки (необязательно). */
  playerName?: string;
  playerAvatar?: Texture | null;
  /** Режим съёмки скриншотов (?shots=1): сразу привести партию в заданное состояние. */
  shot?: ShotSpec;
}

/** Экономика партии: цены и списание живут в main, сцена только спрашивает. */
export interface GameEconomy {
  hintCost: () => number;
  /** Списать подсказку; false — не хватает фишек. */
  spendHint: () => boolean;
  timeCost: (index: number) => number;
  /** Купить добавку; возвращает секунды (0 — отказ). */
  spendTime: (index: number) => number;
}

/** Добавки времени (секунды) по предложениям стола. */
export const TIME_OFFER_SECONDS: readonly number[] = [10, 20, 30];

export interface GameSceneCallbacks {
  economy?: GameEconomy;
  onMenu: () => void;
  /** Игрок сдался посреди партии: засчитывается поражение, сцена закрывается. */
  onResign?: (score: number, words: string[]) => void;
  /** Подпись о цене сдачи в окне подтверждения (например, «Ставка 100 ф. не вернётся»). */
  resignNote?: () => string;
  onRestart: (options: GameSceneOptions) => void;
  /** Партия завершена; аргумент — очки игрока (для локального рейтинга). */
  /** Результат: победитель определяет исход. Возвращает строку для итога (например, «+500 фишек») или null. */
  onGameOver?: (score: number, outcome: 'win' | 'draw' | 'loss', words: string[]) => string | null;
}

const ERROR_TEXT: Record<MoveErrorCode, string> = {
  INVALID_LETTER: 'Недопустимая буква',
  OUT_OF_BOUNDS: 'Клетка вне поля',
  CELL_OCCUPIED: 'Клетка занята',
  NO_NEIGHBOR_LETTERS: 'Рядом с клеткой нет букв',
  PATH_EMPTY: 'Слово не выделено',
  PATH_OUT_OF_BOUNDS: 'Путь выходит за пределы поля',
  PATH_REVISITS_CELL: 'Буква используется дважды',
  PATH_MISSING_NEW_CELL: 'Не использована новая буква',
  PATH_EMPTY_CELL: 'Путь проходит через пустую клетку',
  PATH_NOT_CONTIGUOUS: 'Буквы в слове не соседние',
  WORD_TOO_SHORT: 'Слово слишком короткое',
  WORD_UNKNOWN: 'Такого слова нет в словаре',
  WORD_ALREADY_USED: 'Это слово уже использовано',
  NOT_PLAYERS_TURN: 'Сейчас не ваш ход',
  GAME_FINISHED: 'Партия окончена',
};

const AI_MOVE_DELAY_MS = 700;
/** Сколько показывать ход бота (подсветка пути + слово в статусе). */
const AI_REVEAL_MS = 900;
const POP_MS = 320;
const SHAKE_MS = 320;

function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
}

/** Экран партии: поле, кастомная клавиатура, drag-to-select, часы, история ходов. */
const DBG = typeof location !== 'undefined' && location.search.includes('dbg');

export class GameScene {
  readonly view = new Container();
  private readonly app: Application;
  private readonly options: GameSceneOptions;
  private readonly callbacks: GameSceneCallbacks;
  private readonly controller: LocalGameController;
  private readonly selection: SelectionModel;
  private readonly timer: TimerModel;
  private readonly inputLayer: Graphics;
  private readonly hud: HudView;
  private readonly boardView: BoardView;
  private readonly timerText: Text;
  private readonly wordPreview: Text;
  private readonly btnCancel: Button;
  private readonly btnPass: Button;
  private readonly btnHistory: Button;
  private readonly strip: ActionStrip;
  private readonly btnOk: Button;
  private readonly keyboard: KeyboardView;
  private controlWidth: number;
  private aiCell: CellPos | null = null;
  private aiPath: CellPos[] = [];
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private aiThinking = false;
  private destroyed = false;
  /** Окно отмены: слово, обведённое пальцем, уходит через 400 мс, тап отменяет. */
  private readonly commit = new CommitWindow<{ letter: string; cell: CellPos; path: CellPos[] }>(
    400,
    (move) => this.commitMove(move),
  );
  private dragActive = false;
  private dragMoved = false;
  private gameOverShown = false;
  private resultNote: string | null = null;
  private historyOpen = false;
  private boardX = 0;
  private boardCellSize = 0;
  private readonly unfitNotice = new UnfitNotice(() => this.callbacks.onMenu());
  private gameOverOverlay: Container | null = null;
  private popCell: CellPos | null = null;
  private popStart = 0;
  private shakeActive = false;
  private shakeStart = 0;

  constructor(app: Application, options: GameSceneOptions, callbacks: GameSceneCallbacks) {
    this.app = app;
    this.options = options;
    this.callbacks = callbacks;

    // Минимальная длина слова зависит от размера поля (см. defaultConfigFor).
    const config = defaultConfigFor(options.boardSize);
    this.controller = new LocalGameController(options.dawg, config, pickStartWord(options.boardSize), {
      difficulty: options.difficulty,
    });
    this.selection = new SelectionModel(this.controller.game.board, config.minWordLength, false);
    this.timer = new TimerModel(TIME_PRESETS[options.timeControl]);

    const insets = safeInsets();
    this.inputLayer = new Graphics()
      .rect(0, 0, app.screen.width, app.screen.height)
      .fill({ color: 0xffffff, alpha: 0 });
    this.inputLayer.eventMode = 'static';
    this.view.addChild(this.inputLayer);

    this.hud = new HudView(app.screen.width, { human: options.playerName ?? 'Вы', opponent: 'Бот' });
    if (options.playerAvatar !== undefined && options.playerAvatar !== null) this.hud.setAvatar(0, options.playerAvatar);
    this.view.addChild(this.hud);

    const initialLayout = computeGameLayout({
      width: app.screen.width,
      height: app.screen.height,
      boardSize: options.boardSize,
      insets,
      keyboardHeight: keyboardMetricsFor(app.screen.width - insets.left - insets.right, PORTRAIT_ROWS).height,
      controlCount: 4,
      stripHeight: STRIP_HEIGHT,
    });
    this.boardCellSize = initialLayout.cellSize;
    this.boardView = new BoardView(options.boardSize, initialLayout.cellSize);
    this.view.addChild(this.boardView);

    this.timerText = new Text({
      text: '',
      style: { fontFamily: UI_FONT, fontSize: 15, fill: palette().textDim },
    });
    this.timerText.anchor.set(0.5, 0);
    this.timerText.visible = false;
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
      icon: 'undo_2',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 16,
      onTap: () => this.onCancel(),
    });
    this.btnPass = new Button({
      caption: 'Пропуск',
      sfx: 'skip',
      icon: 'skip_forward',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 16,
      onTap: () => this.onPass(),
    });
    this.btnHistory = new Button({
      caption: 'История',
      sfx: 'open',
      icon: 'scroll_text',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().panel,
      fontSize: 16,
      onTap: () => this.showHistory(),
    });
    this.btnOk = new Button({
      caption: 'OK',
      sfx: 'confirm',
      icon: 'check',
      width: this.controlWidth,
      height: controlHeight,
      color: palette().accent,
      onTap: () => this.onSubmit(),
    });
    this.view.addChild(this.btnCancel, this.btnPass, this.btnHistory, this.btnOk);

    this.strip = new ActionStrip({
      timeSeconds: options.timeControl === 'none' ? [] : TIME_OFFER_SECONDS,
      onHint: (tier) => this.onHint(tier),
      onTime: (index) => this.onBuyTime(index),
    });
    this.view.addChild(this.strip);
    this.updateStripPrices();

    this.keyboard = new KeyboardView(app.screen.width, (letter) => this.onLetter(letter));
    this.keyboard.visible = false;
    this.view.addChild(this.keyboard);

    this.layout();

    this.inputLayer.on('pointerdown', (e: FederatedPointerEvent) => this.onPointerDown(e));
    if (DBG) {
      (window as unknown as Record<string, unknown>).__hit = (x: number, y: number): string => {
        const t = app.renderer.events.rootBoundary.hitTest(x, y);
        if (t === null) return 'null';
        const chain: string[] = [];
        for (let n: Container | null = t; n !== null; n = n.parent) {
          chain.push(`${n.constructor.name}${n === this.inputLayer ? '=INPUT' : ''}[${n.eventMode} ${n.width.toFixed(0)}x${n.height.toFixed(0)}@${n.x.toFixed(0)},${n.y.toFixed(0)} a=${n.alpha} ch=${n.children.length} i=${this.view.children.indexOf(n)}]`);
        }
        const il = this.inputLayer;
        const b = il.getBounds();
        const lp = il.toLocal({ x, y });
        const extra = `IL[vis=${String(il.visible)} rend=${String(il.renderable)} wa=${il.worldAlpha} mode=${il.eventMode} b=${b.x.toFixed(0)},${b.y.toFixed(0)},${b.width.toFixed(0)}x${b.height.toFixed(0)} cp=${String(il.containsPoint(lp))} par=${il.parent === this.view} viewIn=${String(this.view.parent !== null)} viewMode=${this.view.eventMode} ic=${String(this.view.interactiveChildren)} sc=${this.app.stage.children.length}]`;
        return `${chain.join(' < ')} ${extra}`;
      };
    }
    app.stage.on('pointermove', this.stageMove);
    app.stage.on('pointerup', this.stageUp);
    app.stage.on('pointerupoutside', this.stageUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.timer.startTurn(0, performance.now());
    app.ticker.add(this.onTicker);
    this.refresh();
    if (options.shot !== undefined) {
      const shotState = options.shot.state;
      queueMicrotask(() => this.applyShotState(shotState));
    }
  }

  private layout(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    this.inputLayer.clear();
    this.inputLayer.rect(0, 0, width, height).fill({ color: 0xffffff, alpha: 0 });
    const layout = computeGameLayout({
      width,
      height,
      boardSize: this.options.boardSize,
      insets,
      keyboardHeight: keyboardMetricsFor(width - insets.left - insets.right, PORTRAIT_ROWS).height,
      controlCount: 4,
      stripHeight: STRIP_HEIGHT,
    });
    this.strip.visible = layout.stripY >= 0;
    this.strip.position.set(layout.columnX + 16, Math.max(0, layout.stripY));
    this.strip.layoutIn(layout.columnW - 32);
    this.hud.layout(layout.columnW);
    this.hud.position.set(layout.columnX, layout.hudY);
    this.controlWidth = layout.controlWidth;
    this.btnCancel.setWidth(layout.controlWidth);
    this.btnPass.setWidth(layout.controlWidth);
    this.btnHistory.setWidth(layout.controlWidth);
    this.btnOk.setWidth(layout.controlWidth);
    if (layout.cellSize !== this.boardCellSize) {
      this.boardCellSize = layout.cellSize;
      this.boardView.setCellSize(layout.cellSize);
    }
    this.boardX = layout.boardX;
    this.boardView.position.set(layout.boardX, layout.boardY);
    this.timerText.position.set(layout.timerX, layout.timerY);
    this.wordPreview.position.set(layout.wordPreviewX, layout.wordPreviewY);
    const gap = layout.controlGap;
    const total = layout.controlWidth * 4 + gap * 3;
    const startX = layout.orientation === 'landscape-wide' ? layout.controlX : layout.columnX + Math.floor((layout.columnW - total) / 2);
    this.btnCancel.position.set(startX, layout.controlY);
    this.btnPass.position.set(startX + (layout.controlWidth + gap), layout.controlY);
    this.btnHistory.position.set(startX + (layout.controlWidth + gap) * 2, layout.controlY);
    this.btnOk.position.set(startX + (layout.controlWidth + gap) * 3, layout.controlY);
    this.keyboard.applyMetrics(layout.keyboard, layout.keyboardWidth);
    this.keyboard.position.set(layout.keyboardX, layout.keyboardY);
    this.view.addChild(this.unfitNotice);
    this.unfitNotice.update(width, height, layout.fits ? null : (layout.unfitReason ?? 'board-too-wide'));
    // Оверлей конца партии перестраивается под новые размеры экрана.
    if (this.gameOverOverlay !== null) {
      this.view.removeChild(this.gameOverOverlay);
      this.gameOverOverlay.destroy({ children: true });
      this.gameOverOverlay = null;
      this.buildGameOverOverlay();
    }
  }

  /** Детерминированная подготовка кадра: четыре полухода по сценарию, затем нужное состояние. */
  private applyShotState(state: ShotSpec['state']): void {
    const g = this.controller.game;
    const move = (player: 0 | 1, difficulty: Difficulty): boolean => {
      const c = findAiMove(g.board, g.dawg, g.config, g.usedWords, difficulty, Math.random);
      if (c === null) return g.pass(player).ok;
      return g.submitMove({ letter: c.letter, cell: c.cell, path: c.path, player }).ok;
    };
    if (state === 'over') {
      for (let i = 0; i < 80 && g.status === 'playing'; i++) move(g.currentPlayer === 1 ? 1 : 0, 'easy');
    } else {
      for (let i = 0; i < 4; i++) move(i % 2 === 0 ? 0 : 1, 'easy');
    }
    this.timer.freeze(83_000, 107_000);
    this.selection.reset();
    if (state === 'cell') {
      for (let r = 0; r < this.options.boardSize && this.selection.snapshot.phase === 'idle'; r++) {
        for (let c = 0; c < this.options.boardSize && this.selection.snapshot.phase === 'idle'; c++) this.selection.tapCell(r, c);
      }
      this.keyboard.visible = true;
    } else if (state === 'word') {
      const c = findAiMove(g.board, g.dawg, g.config, g.usedWords, 'hard', Math.random);
      if (c !== null) {
        this.selection.tapCell(c.cell.row, c.cell.col);
        this.selection.chooseLetter(c.letter);
        for (const p of c.path) this.selection.extendPath(p.row, p.col);
      }
      this.keyboard.visible = false;
    } else {
      this.keyboard.visible = false;
    }
    this.refresh();
    if (state === 'over') this.showGameOver();
    markShotReady();
  }

  /** Откат обведённого слова (тап в окне отмены, «Отмена», пас, конец времени). */
  private cancelPendingMove(): boolean {
    if (!this.commit.cancel()) return false;
    this.selection.reset();
    this.keyboard.visible = false;
    sound.play('cancel');
    this.refresh('Отменено — выделите заново');
    return true;
  }

  private onPointerDown(e: FederatedPointerEvent): void {
    const dbg = (k: string): void => {
      if (DBG) (window as unknown as Record<string, unknown>)[k] = (((window as unknown as Record<string, number>)[k]) ?? 0) + 1;
    };
    dbg('__pd0');
    if (this.cancelPendingMove()) return;
    dbg('__pd1');
    if (!this.controller.isHumanTurn || this.aiThinking || this.historyOpen) {
      if (DBG) (window as unknown as Record<string, unknown>).__pdGuard = `human=${String(this.controller.isHumanTurn)} ai=${String(this.aiThinking)} hist=${String(this.historyOpen)}`;
      return;
    }
    dbg('__pd2');
    const local = this.boardView.toLocal(e.global);
    const cell = this.boardView.cellAt(local.x, local.y);
    if (DBG) (window as unknown as Record<string, unknown>).__pdCell = `${local.x.toFixed(0)},${local.y.toFixed(0)} g=${e.global.x.toFixed(0)},${e.global.y.toFixed(0)} -> ${cell === null ? 'null' : `${cell.row}:${cell.col}`}`;
    if (cell === null) return;
    this.dragActive = true;
    const phase = this.selection.snapshot.phase;
    if (phase === 'building') {
      if (this.selection.extendPath(cell.row, cell.col)) this.playSelect();
    } else {
      if (this.selection.tapCell(cell.row, cell.col)) sound.play('tap');
      this.keyboard.visible = this.selection.snapshot.phase === 'choosingLetter';
    }
    this.refresh();
  }

  private readonly stageMove = (e: FederatedPointerEvent): void => {
    if (!this.dragActive || this.selection.snapshot.phase !== 'building') return;
    const local = this.boardView.toLocal(e.global);
    const cell = this.boardView.cellAt(local.x, local.y);
    if (cell === null) return;
    if (this.selection.extendPath(cell.row, cell.col)) {
      this.playSelect();
      this.dragMoved = true;
      this.refresh();
    }
  };

  private readonly stageUp = (): void => {
    const wasDragging = this.dragActive;
    const moved = this.dragMoved;
    this.dragActive = false;
    this.dragMoved = false;
    // Обвёл слово пальцем и отпустил — слово уходит через окно отмены (400 мс) или сразу по OK.
    if (!wasDragging || !moved || !this.selection.canSubmit()) return;
    if (!this.controller.isHumanTurn || this.aiThinking) return;
    const move = this.selection.toMove();
    if (move === null) {
      this.onSubmit();
      return;
    }
    this.commit.begin(move);
    sound.play('confirm');
    this.refresh('Слово отправляется… коснитесь экрана, чтобы отменить');
  };

  private readonly onResize = (): void => {
    this.layout();
    if (!this.destroyed && !this.gameOverShown) this.refresh();
  };

  /**
   * Сворачивание приложения не должно съедать время: rAF стоит, и после
   * возврата один «гигантский» тик списал бы весь остаток. Часы
   * перематываются на момент события — скрытое время не списывается.
   */
  private readonly onVisibility = (): void => {
    this.timer.skipTo(performance.now());
  };

  private readonly onTicker = (): void => {
    if (this.destroyed || this.gameOverShown) return;
    const now = performance.now();
    if (this.historyOpen) {
      this.timer.skipTo(now);
      return;
    }
    const expired = this.timer.tick(now);
    this.updateTimerDisplay();
    if (expired !== null) this.handleExpire(expired);
    
    if (!shouldReduceMotion() && this.popCell !== null) {
      const t = (now - this.popStart) / POP_MS;
      if (t >= 1) {
        this.boardView.setPulse(this.popCell.row, this.popCell.col, 1);
        this.popCell = null;
      } else {
        // Оттиск литеры: сильный «удар» (1.4×) с быстрой посадкой и лёгким отскоком.
        const scale = 1 + 0.4 * Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.9);
        this.boardView.setPulse(this.popCell.row, this.popCell.col, scale);
      }
    } else if (shouldReduceMotion() && this.popCell !== null && now - this.popStart >= POP_MS) {
      this.boardView.setPulse(this.popCell.row, this.popCell.col, 1);
      this.popCell = null;
    }
  };

  private onLetter(letter: string): void {
    if (!this.controller.isHumanTurn || this.aiThinking || this.historyOpen) return;
    if (this.selection.chooseLetter(letter)) {
      sound.play('place');
      this.keyboard.visible = false;
      this.refresh();
    }
  }

  /** Нота пентатоники растёт с длиной выбранной цепочки. */
  private playSelect(): void {
    sound.play('select', this.selection.snapshot.path.length - 1);
  }

  private onCancel(): void {
    this.commit.cancel();
    this.selection.reset();
    this.keyboard.visible = false;
    this.refresh();
  }

  private onPass(): void {
    this.commit.cancel();
    if (!this.controller.isHumanTurn || this.aiThinking) return;
    this.selection.reset();
    this.keyboard.visible = false;
    const result = this.controller.passHuman();
    if (!result.ok) {
      this.refresh(ERROR_TEXT[result.error ?? 'GAME_FINISHED']);
      return;
    }
    this.refresh();
    this.scheduleAi();
  }

  /** OK: применяет немедленно; если окно отмены открыто — закрывает его без двойного хода. */
  private onSubmit(): void {
    if (this.commit.flush()) return;
    if (!this.controller.isHumanTurn || this.aiThinking) return;
    const move = this.selection.toMove();
    if (move === null) {
      sound.play('error');
      this.shakeBoard();
      this.refresh('Выделите слово, включая новую букву');
      return;
    }
    this.commitMove(move);
  }

  private commitMove(move: { letter: string; cell: CellPos; path: CellPos[] }): void {
    if (this.destroyed || this.gameOverShown || !this.controller.isHumanTurn || this.aiThinking) return;
    const result = this.controller.applyHumanMove(move);
    if (!result.ok) {
      sound.play('error');
      this.shakeBoard();
      this.refresh(ERROR_TEXT[result.error ?? 'GAME_FINISHED']);
      return;
    }
    sound.play('word', move.path.length);
    this.selection.reset();
    this.keyboard.visible = false;
    this.aiCell = null;
    this.aiPath = [];
    this.startPop(move.cell);
    this.refresh();
    this.scheduleAi();
  }

  private scheduleAi(): void {
    if (this.controller.isFinished) {
      this.refresh();
      this.showGameOver();
      return;
    }
    if (!this.controller.isAiTurn) return;
    this.timer.onMoveDone();
    this.timer.startTurn(1, performance.now());
    this.aiThinking = true;
    this.setControlsEnabled(false);
    this.refresh('Бот думает…');
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      if (this.destroyed || this.gameOverShown) return;
      const outcome = this.controller.playAiMove();
      this.aiThinking = false;
      this.timer.onMoveDone();
      this.timer.startTurn(0, performance.now());
      if (this.controller.isFinished) {
        this.refresh();
        this.showGameOver();
        return;
      }
      if (outcome.moved && outcome.cell !== undefined && outcome.path !== undefined) {
        // Показываем ход бота: подсветка пути, слово в статусе, pop буквы.
        this.aiCell = { row: outcome.cell.row, col: outcome.cell.col };
        this.aiPath = outcome.path;
        this.startPop(outcome.cell);
        sound.play('opponent');
        this.refresh('Бот: ' + (outcome.word ?? '').toUpperCase() + ' (+' + (outcome.points ?? 0) + ')');
        this.aiTimer = setTimeout(() => {
          this.aiTimer = null;
          if (this.destroyed || this.gameOverShown) return;
          this.aiPath = [];
          this.refresh();
        }, AI_REVEAL_MS);
        return;
      }
      this.aiCell = null;
      this.aiPath = [];
      this.refresh('Бот пропустил ход');
    }, AI_MOVE_DELAY_MS);
  }

  /** Истечение часов: классика — авто-пропуск, блиц/Фишер — поражение по времени. */
  private handleExpire(player: 0 | 1): void {
    this.commit.cancel();
    const kind = this.options.timeControl;
    if (kind === 'blitz' || kind === 'fisher') {
      this.controller.game.declareTimeout(player);
      this.refresh();
      this.showGameOver();
      return;
    }
    if (player === 0) {
      this.selection.reset();
      this.keyboard.visible = false;
      const result = this.controller.passHuman();
      if (!result.ok) return;
      this.timer.refill(0);
      if (this.controller.isFinished) {
        this.refresh();
        this.showGameOver();
        return;
      }
      this.refresh('Время вышло — пропуск хода');
      this.scheduleAi();
    } else {
      const result = this.controller.game.pass(1);
      if (!result.ok) return;
      this.timer.refill(1);
      if (this.controller.isFinished) {
        this.refresh();
        this.showGameOver();
        return;
      }
      this.refresh('Бот просрочил ход — пропуск');
    }
  }

  private updateStripPrices(): void {
    const eco = this.callbacks.economy;
    this.strip.setPrices(eco?.hintCost() ?? 0, TIME_OFFER_SECONDS.map((_, i) => eco?.timeCost(i) ?? 0));
  }

  /** Подсказка: лучший ход бота сложности «hard»; цена списывается только если ход найден. */
  private onHint(tier: HintTier): void {
    if (!this.controller.isHumanTurn || this.aiThinking || this.controller.isFinished) return;
    this.commit.cancel();
    const g = this.controller.game;
    const hint = findAiMove(g.board, g.dawg, g.config, g.usedWords, 'hard', Math.random);
    if (hint === null) {
      this.refresh('Подсказок нет — можно пропустить ход');
      return;
    }
    const eco = this.callbacks.economy;
    if (eco !== undefined && !eco.spendHint()) {
      this.refresh('Не хватает фишек на подсказку');
      return;
    }
    this.aiCell = { row: hint.cell.row, col: hint.cell.col };
    this.aiPath = tier === 'word' ? hint.path : [];
    const text =
      tier === 'cell'
        ? 'Подсказка: поставьте букву сюда'
        : tier === 'letter'
          ? 'Подсказка: буква «' + hint.letter.toUpperCase() + '»'
          : 'Подсказка: слово «' + hint.word.toUpperCase() + '»';
    this.updateStripPrices();
    this.refresh(text);
  }

  /** Добавка времени: списание в main; в безлимитном режиме полоса времени скрыта. */
  private onBuyTime(index: number): void {
    if (!this.controller.isHumanTurn || this.aiThinking || this.controller.isFinished || !this.timer.enabled) return;
    const seconds = this.callbacks.economy?.spendTime(index) ?? TIME_OFFER_SECONDS[index] ?? 0;
    if (seconds <= 0) {
      this.refresh('Не хватает фишек на время');
      return;
    }
    this.timer.addMs(0, seconds * 1000);
    this.updateStripPrices();
    this.updateTimerDisplay();
  }

  private setControlsEnabled(value: boolean): void {
    this.strip.setEnabled(value && !this.controller.isFinished);
    this.btnCancel.setEnabled(value && this.selection.snapshot.phase !== 'idle');
    this.btnPass.setEnabled(value);
    this.btnHistory.setEnabled(value);
    this.btnOk.setEnabled(value && this.selection.canSubmit());
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed || this.gameOverShown || e.repeat) return;
    const action = mapKey(e);
    if (action === null) return;
    if (action.kind === 'letter') {
      if (this.selection.snapshot.phase === 'choosingLetter') {
        e.preventDefault();
        this.onLetter(action.letter);
      }
    } else if (action.kind === 'submit') {
      e.preventDefault();
      this.onSubmit();
    } else if (this.selection.snapshot.phase !== 'idle') {
      e.preventDefault();
      this.onCancel();
    }
  };

  private refresh(statusOverride?: string): void {
    const game = this.controller.game;
    const snap = this.selection.snapshot;
    let status: string;
    if (statusOverride !== undefined) {
      status = statusOverride;
    } else if (this.controller.isFinished) {
      status = 'Партия окончена';
    } else if (!this.controller.isHumanTurn) {
      status = 'Ход бота…';
    } else if (snap.phase === 'idle') {
      status = 'Ваш ход: коснитесь клетки с «+»';
    } else if (snap.phase === 'choosingLetter') {
      status = 'Выберите букву';
    } else {
      status = 'Ведите по буквам · OK — отправить';
    }
    announce(status);
    this.hud.update(
      game.players[0]!.score,
      game.players[1]!.score,
      status,
      this.controller.isFinished ? null : this.controller.isHumanTurn ? 'human' : 'opponent',
    );
    const word = snap.phase === 'building' && snap.path.length > 0 ? this.selection.currentWord() : '';
    this.wordPreview.text = word === '' ? '' : word.toUpperCase() + '  +' + snap.path.length;
    this.boardView.sync(
      (row, col) => game.board.get(row, col),
      {
        newCell: snap.newCell,
        previewLetter: snap.previewLetter,
        path: snap.path,
        aiCell: this.aiCell,
        aiPath: this.aiPath,
        showPlaceable: this.controller.isHumanTurn && !this.aiThinking && snap.phase === 'idle',
      },
    );
    if (this.controller.isHumanTurn && !this.aiThinking) {
      this.strip.setEnabled(!this.controller.isFinished);
      this.btnCancel.setEnabled(snap.phase !== 'idle');
      this.btnPass.setEnabled(true);
      this.btnHistory.setEnabled(true);
      this.btnOk.setEnabled(this.selection.canSubmit());
    }
    this.updateTimerDisplay();
  }

  private updateTimerDisplay(): void {
    if (!this.timer.enabled) {
      this.timerText.visible = false;
      return;
    }
    this.timerText.visible = true;
    const text = 'Вы ' + formatClock(this.timer.getRemaining(0)) + ' · Бот ' + formatClock(this.timer.getRemaining(1));
    if (this.timerText.text !== text) this.timerText.text = text;
    const humanLow = this.controller.isHumanTurn && this.timer.getRemaining(0) <= 10000;
    this.timerText.style.fill = humanLow ? palette().danger : palette().textDim;
  }

  private startPop(cell: CellPos): void {
    this.popCell = { row: cell.row, col: cell.col };
    this.popStart = performance.now();
  }

  /** Тряска поля при неверном слове. */
  private shakeBoard(): void {
    if (this.shakeActive || this.destroyed) return;
    this.shakeActive = true;
    this.shakeStart = performance.now();
    this.app.ticker.add(this.shakeTicker);
  }

  private readonly shakeTicker = (): void => {
    const t = performance.now() - this.shakeStart;
    if (t >= SHAKE_MS || this.destroyed || shouldReduceMotion()) {
      this.shakeActive = false;
      this.app.ticker.remove(this.shakeTicker);
      if (!this.destroyed) this.boardView.position.x = this.boardX;
      return;
    }
    const amplitude = 5 * (1 - t / SHAKE_MS);
    this.boardView.position.x = this.boardX + Math.sin(t / 28) * amplitude;
  };

  private showHistory(): void {
    if (this.gameOverShown || this.historyOpen) return;
    this.historyOpen = true;
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const history = this.controller.game.history;
    const lineHeight = 42;
    const fontSize = 15;
    const maxVisible = Math.max(1, Math.floor((height - 300) / lineHeight));
    const visible = history.slice(-maxVisible);
    const overlay = new Container();
    overlay.eventMode = 'static';
    overlay.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.75 }));
    const panelWidth = Math.min(340, width - 40);
    const panelHeight = Math.min(height - 80, 120 + visible.length * lineHeight + 64);
    const panelX = Math.floor((width - panelWidth) / 2);
    const panelY = Math.max(48 + insets.top, Math.floor((height - panelHeight) / 2));
    const panel = new Graphics()
      .roundRect(panelX, panelY, panelWidth, panelHeight, 16)
      .fill({ color: palette().panel })
      .stroke({ width: 2, color: palette().panelBorder });
    overlay.addChild(panel);
    const title = new Text({
      text: 'История ходов',
      style: { fontFamily: UI_FONT, fontSize: 20, fill: palette().text },
    });
    title.anchor.set(0.5);
    title.position.set(width / 2, panelY + 32);
    overlay.addChild(title);
    if (visible.length === 0) {
      const empty = new Text({
        text: 'Ходов ещё не было',
        style: { fontFamily: UI_FONT, fontSize, fill: palette().textDim },
      });
      empty.anchor.set(0.5);
      empty.position.set(width / 2, panelY + 76);
      overlay.addChild(empty);
    } else {
      const firstIndex = history.length - visible.length;
      visible.forEach((entry, i) => {
        const lineText =
          firstIndex +
          i +
          1 +
          '. ' +
          (entry.player === 0 ? 'Вы: ' : 'Бот: ') +
          entry.word.toUpperCase() +
          ' (+' +
          entry.points +
          ')';
        const rowY = panelY + 60 + i * lineHeight;
        const line = new Text({
          text: lineText,
          style: {
            fontFamily: UI_FONT,
            fontSize,
            fill: palette().text,
            wordWrap: true,
            wordWrapWidth: panelWidth - 88,
          },
        });
        line.anchor.set(0, 0.5);
        line.position.set(panelX + 18, rowY + lineHeight / 2);
        line.eventMode = 'static';
        line.cursor = 'pointer';
        line.on('pointertap', () => this.showDefinition(entry.word));
        overlay.addChild(line);
        const definitionButton = new Button({
          caption: '?',
          sfx: 'none',
          width: 40,
          height: 40,
          fontSize: 17,
          color: palette().accent,
          onTap: () => this.showDefinition(entry.word),
        });
        definitionButton.position.set(panelX + panelWidth - 55, rowY + 1);
        overlay.addChild(definitionButton);
      });
      const tapHint = new Text({
        text: 'Нажмите «?» у слова, чтобы открыть толкование',
        style: { fontFamily: UI_FONT, fontSize: 12, fill: palette().textDim },
      });
      tapHint.anchor.set(0.5);
      tapHint.position.set(width / 2, panelY + panelHeight - 78);
      overlay.addChild(tapHint);
    }
    const half = (panelWidth - 30 - 10) / 2;
    const btnResign = new Button({
      caption: 'Сдаться',
      sfx: 'open',
      width: half,
      height: 46,
      color: palette().panel,
      onTap: () => this.confirmResign(overlay),
    });
    btnResign.position.set(panelX + 15 + half + 10, panelY + panelHeight - 60);
    overlay.addChild(btnResign);
    const btnClose = new Button({
      caption: 'Закрыть',
      sfx: 'back',
      width: half,
      height: 46,
      color: palette().panel,
      onTap: () => {
        this.historyOpen = false;
        this.view.removeChild(overlay);
        overlay.destroy({ children: true });
        this.timer.skipTo(performance.now());
        this.refresh();
      },
    });
    btnClose.position.set(panelX + 15, panelY + panelHeight - 60);
    overlay.addChild(btnClose);
    this.view.addChild(overlay);
  }

  /** Окно «Сдаться?»: поверх истории; «Продолжить» возвращает к ней. */
  private confirmResign(history: Container): void {
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const box = new Container();
    box.eventMode = 'static';
    box.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.6 }));
    const pw = Math.min(width - 40, 320);
    const px = (width - pw) / 2;
    const py = height / 2 - 100;
    box.addChild(new Graphics().roundRect(px, py, pw, 200, 14).fill(palette().panel).stroke({ width: 1, color: palette().frameEdge }));
    const title = new Text({ text: 'Сдаться?', style: { fontFamily: UI_FONT, fontSize: 22, fontWeight: '700', fill: palette().text } });
    title.anchor.set(0.5);
    title.position.set(width / 2, py + 34);
    const note = new Text({
      text: 'Партия будет засчитана как поражение.' + ((this.callbacks.resignNote?.() ?? '') === '' ? '' : '\n' + this.callbacks.resignNote!()),
      style: { fontFamily: UI_FONT, fontSize: 14, fill: palette().textDim, align: 'center', wordWrap: true, wordWrapWidth: pw - 32 },
    });
    note.anchor.set(0.5, 0);
    note.position.set(width / 2, py + 62);
    box.addChild(title, note);
    const bw = (pw - 30 - 10) / 2;
    const keep = new Button({
      caption: 'Продолжить',
      sfx: 'back',
      width: bw,
      height: 46,
      fontSize: 15,
      onTap: () => {
        history.removeChild(box);
        box.destroy({ children: true });
      },
    });
    keep.position.set(px + 15, py + 138);
    const yes = new Button({
      caption: 'Сдаться',
      sfx: 'confirm',
      width: bw,
      height: 46,
      fontSize: 15,
      color: palette().panel,
      onTap: () => {
        const words = this.controller.game.history.filter((h) => h.player === 0 && h.word !== '').map((h) => h.word);
        const score = this.controller.game.players[0]!.score;
        setTimeout(() => this.callbacks.onResign?.(score, words), 0);
      },
    });
    yes.position.set(px + 15 + bw + 10, py + 138);
    box.addChild(keep, yes);
    history.addChild(box);
  }

  /** Толкование слова из Викисловаря (по нажатию на ход в истории). */
  private showDefinition(word: string): void {
    if (this.destroyed || this.gameOverShown) return;
    showDefinitionOverlay(this.app, this.view, word);
  }

  private showGameOver(): void {
    if (this.gameOverShown) return;
    this.gameOverShown = true;
    {
      const [me, bot] = [this.controller.game.players[0]!.score, this.controller.game.players[1]!.score];
      sound.play(me > bot ? 'win' : me < bot ? 'lose' : 'draw');
      if (me !== bot) {
        // После паузы на чтение итога: заготовки от проигравшего к победителю, счёт проигравшего не меняется.
        const win: 0 | 1 = me > bot ? 0 : 1;
        const lose: 0 | 1 = win === 0 ? 1 : 0;
        setTimeout(() => {
          if (this.destroyed) return;
          const toLayer = (side: 0 | 1): { x: number; y: number } => {
            const p = this.hud.cardBottom(side);
            return this.view.toLocal(this.hud.toGlobal(p));
          };
          transferChips(this.view, toLayer(lose), toLayer(win), Math.abs(me - bot), (landed) => this.hud.setMargin(win, landed));
        }, 300);
      }
      if (me > bot) {
        const word = bestWord(this.controller.game.history, 0);
        setTimeout(() => {
          if (this.destroyed) return;
          letterSalute(this.view, this.app.screen.width, this.app.screen.height, word, this.boardCellSize);
        }, 320);
      }
    }
    this.timer.stop();
    // Результат фиксируется один раз, до показа оверлея (для локального рейтинга).
    const winner = this.controller.game.winner;
    this.resultNote = this.callbacks.onGameOver?.(this.controller.game.players[0]!.score, winner === 0 ? 'win' : winner === 1 ? 'loss' : 'draw', this.controller.game.history.filter((h) => h.player === 0 && h.word !== '').map((h) => h.word)) ?? null;
    this.buildGameOverOverlay();
  }

  /** Оверлей конца партии; вызывается также из layout() при повороте экрана. */
  private buildGameOverOverlay(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const overlay = new Container();
    overlay.eventMode = 'static';
    overlay.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.75 }));
    const panelWidth = Math.min(340, width - 40);
    const panelHeight = 280;
    const panelX = Math.floor((width - panelWidth) / 2);
    const panelY = Math.max(48 + insets.top, Math.floor((height - panelHeight) / 2));
    overlay.addChild(
      new Graphics()
        .roundRect(panelX, panelY, panelWidth, panelHeight, 16)
        .fill({ color: palette().panel })
        .stroke({ width: 2, color: palette().panelBorder }),
    );
    const game = this.controller.game;
    const human = game.players[0]!.score;
    const ai = game.players[1]!.score;
    const over = gameOverText(game.winner, game.endReason);
    const titleColor =
      over.tone === 'success' ? palette().success : over.tone === 'danger' ? palette().danger : palette().text;
    const titleText = new ScrambleText(
      {
        text: over.title,
        fontFamily: DISPLAY_FONT,
        italic: true,
        fontSize: 32,
        maxWidth: panelWidth - 28,
        color: titleColor,
        dimColor: palette().textDim,
        caretColor: titleColor,
      },
      this.app.ticker,
    );
    titleText.position.set(width / 2, panelY + 60);
    overlay.addChild(titleText);
    const scoreText = new Text({
      text: human + ' : ' + ai,
      style: { fontFamily: UI_FONT, fontSize: 28, fill: palette().text },
    });
    scoreText.anchor.set(0.5);
    scoreText.position.set(width / 2, panelY + 104);
    overlay.addChild(scoreText);
    const subline = [over.reason, this.resultNote ?? ''].filter((s) => s !== '').join(' · ');
    if (subline !== '') {
      const reason = new Text({
        text: subline,
        style: { fontFamily: UI_FONT, fontSize: 15, fill: palette().textDim },
      });
      reason.anchor.set(0.5);
      reason.position.set(width / 2, panelY + 134);
      overlay.addChild(reason);
    }
    const buttonWidth = panelWidth - 30;
    const btnAgain = new Button({
      caption: 'Ещё раз',
      sfx: 'play',
      width: buttonWidth,
      height: 48,
      fontSize: 20,
      onTap: () => {
        setTimeout(() => this.callbacks.onRestart(this.options), 0);
      },
    });
    btnAgain.position.set(panelX + 15, panelY + 156);
    overlay.addChild(btnAgain);
    const btnMenu = new Button({
      caption: 'Меню',
      sfx: 'back',
      width: buttonWidth,
      height: 48,
      fontSize: 20,
      color: palette().panel,
      onTap: () => {
        setTimeout(() => this.callbacks.onMenu(), 0);
      },
    });
    btnMenu.position.set(panelX + 15, panelY + 212);
    overlay.addChild(btnMenu);
    this.gameOverOverlay = overlay;
    this.view.addChild(overlay);
  }

  destroy(): void {
    this.destroyed = true;
    this.commit.dispose();
    this.timer.stop();
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    if (this.shakeActive) {
      this.shakeActive = false;
      this.app.ticker.remove(this.shakeTicker);
    }
    this.app.ticker.remove(this.onTicker);
    this.app.stage.off('pointermove', this.stageMove);
    this.app.stage.off('pointerup', this.stageUp);
    this.app.stage.off('pointerupoutside', this.stageUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.view.destroy({ children: true });
  }
}
