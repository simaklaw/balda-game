import { Application, Container, Graphics } from 'pixi.js';
import { loadDawg } from './dict/dictionary';
import { PLAYED_KEY, firstGameSelection, menuNote } from './game/firstRun';
import { markShotReady, readShot, rng } from './shots';
import { renderStats } from './ui/redrawGate';
import { createAdapter, fetchProfile, shouldShowInterstitial } from './platform';
import { parseLaunchRoom } from './platform/social';
import { loadAvatar } from './ui/avatar';
import type { Texture } from 'pixi.js';
import type { LeaderboardRow } from './platform';
import { addResult, parseLeaderboard, serializeLeaderboard, LEADERBOARD_KEY } from './game/leaderboard';
import type { LeaderboardEntry } from './game/leaderboard';
import { setTheme } from './theme';
import { palette, themeKind, pageBackground } from './theme';
import { getPerformanceConfig, invalidateDeviceInfo } from './perf';
import { installAudioUnlock } from './audio/Sound';
import { GameScene, TIME_OFFER_SECONDS } from './ui/GameScene';
import type { GameEconomy, GameSceneOptions } from './ui/GameScene';
import { ECON, buyTime, claimQuest, enterTable, hintCost, settle, useHint } from './economy/econ';
import type { Outcome, Session, Wallet } from './economy/econ';
import { fmt } from './economy/tables';
import type { Table } from './economy/tables';
import { PROGRESS_KEY, applyGame, dayKey, ensureToday, leagueOf, parseProgress, questDone, serializeProgress } from './economy/progress';
import type { Progress } from './economy/progress';
import { WALLET_KEY, parseWallet, serializeWallet } from './economy/walletStore';
import { LobbyScene } from './ui/LobbyScene';
import { MenuScene } from './ui/MenuScene';
import { OnlineGameScene } from './ui/OnlineGameScene';
import { openFriendDialog } from './ui/FriendDialog';
import { TablesScene } from './ui/TablesScene';

interface Scene {
  view: Container;
  destroy(): void;
}

/** Цвет фона страницы синхронизируется с темой, чтобы не было вспышек. */
const cssBackground = (): string => pageBackground();

/** Уступить кадр: браузер отрисовывает #boot до тяжёлой синхронной работы. */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** Кириллица, ASCII и типографская пунктуация — ровно то, что оставлено в сабсете файлов. */
const SUBSET_RANGE = 'U+0020-007E,U+00A0-00BF,U+00D7,U+0400-045F,U+0490-0491,U+2010-2027,U+2030-203A,U+2116,U+2190-2193,U+2212';

/** Шрифты лежат в public/fonts (OFL, сабсет); при сбое остаётся запасной serif. */
async function loadFonts(): Promise<void> {
  const faces: Array<[string, string, FontFaceDescriptors]> = [
    ['Plex Serif', 'PlexSerif-Bold.woff', { weight: '700', unicodeRange: SUBSET_RANGE }],
    ['Lora', 'Lora-BoldItalic.woff', { weight: '700', style: 'italic', unicodeRange: SUBSET_RANGE }],
  ];
  await Promise.all(
    faces.map(async ([family, file, desc]) => {
      try {
        const face = new FontFace(family, `url(./fonts/${file})`, desc);
        document.fonts.add(await face.load());
      } catch (err) {
        console.warn(`[fonts] не загружен ${file}, остаётся запасной шрифт`, err);
      }
    }),
  );
}

async function bootstrap(): Promise<void> {
  const shot = readShot();
  if (shot !== null) Math.random = rng(shot.seed); // сравнимая съёмка: всё случайное детерминировано
  if (new URLSearchParams(window.location.search).get('perf') === '1') {
    // Замер: сколько раз за секунду перерисовывались фишки и путь.
    let last = { tileRedraws: 0, pathRedraws: 0 };
    setInterval(() => {
      console.info('[perf] фишки/с', renderStats.tileRedraws - last.tileRedraws, 'путь/с', renderStats.pathRedraws - last.pathRedraws);
      last = { ...renderStats };
    }, 1000);
  }
  // Тема: пока игрок не выбрал сам, следуем теме устройства (светлая/тёмная).
  let themeExplicit = false;
  const systemTheme = (): 'light' | 'dark' => {
    try {
      return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  };
  // Шрифты грузятся параллельно с инициализацией платформы.
  const fontsReady = loadFonts();
  const adapter = await createAdapter();
  await fontsReady;

  try {
    const saved = shot !== null ? (shot.theme === 'day' ? 'light' : 'dark') : await adapter.storage.get('balda.theme');
    themeExplicit = saved === 'light' || saved === 'dark';
    setTheme(themeExplicit ? (saved === 'light' ? 'light' : 'dark') : systemTheme());
  } catch {
    setTheme(systemTheme());
  }

  const perfConfig = getPerformanceConfig();
  const app = new Application();
  await app.init({
    background: palette().bg,
    backgroundAlpha: 0, // фон страницы (CSS-градиент) просвечивает через canvas
    resizeTo: window,
    antialias: perfConfig.antialias,
    resolution: perfConfig.resolution,
    autoDensity: perfConfig.autoDensity,
  });
  app.canvas.tabIndex = 0;
  app.canvas.setAttribute('role', 'application');
  app.canvas.setAttribute('aria-label', 'Балда: игровое поле');
  document.body.appendChild(app.canvas);
  installAudioUnlock();
  document.body.style.background = cssBackground();
  document.documentElement.style.background = cssBackground();
  // Фон рисуется в Pixi (однотонная заливка + мягкое свечение из наложенных эллипсов),
  // чтобы не зависеть от CSS-подложки страницы.
  const backdrop = new Graphics();
  const drawBackdrop = (): void => {
    const w = app.screen.width;
    const h = app.screen.height;
    backdrop.clear();
    backdrop.rect(0, 0, w, h).fill({ color: palette().bg });
    const steps = 18;
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / steps;
      backdrop
        .ellipse(w / 2, h * 0.38, w * 0.9 * k, h * 0.55 * k)
        .fill({ color: palette().bgGlow, alpha: 0.07 });
    }
    // Холодный отблеск в нижнем углу: перламутровый переход тёплого свечения.
    for (let i = 0; i < 12; i++) {
      const k = 1 - i / 12;
      backdrop
        .ellipse(w * 0.92, h * 1.02, w * 0.75 * k, h * 0.4 * k)
        .fill({ color: palette().sheen[2], alpha: themeKind() === 'dark' ? 0.022 : 0.03 });
      backdrop
        .ellipse(w * 0.06, h * 0.02, w * 0.6 * k, h * 0.3 * k)
        .fill({ color: palette().sheen[1], alpha: themeKind() === 'dark' ? 0.018 : 0.03 });
    }
    // Тетрадная клетка: отсылка к бумажной «Балде», едва заметная.
    const step = 26;
    const ink = themeKind() === 'dark' ? 0xf3eadb : 0x1e1721;
    for (let x = step / 2; x < w; x += step) backdrop.rect(x, 0, 1, h).fill({ color: ink, alpha: 0.028 });
    for (let y = step / 2; y < h; y += step) backdrop.rect(0, y, w, 1).fill({ color: ink, alpha: 0.028 });
  };
  drawBackdrop();
  app.stage.addChildAt(backdrop, 0);
  app.renderer.on('resize', drawBackdrop);
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;

  window.addEventListener('resize', () => {
    invalidateDeviceInfo();
  });

  // Экран загрузки — DOM-оверлей #boot из index.html (не Pixi): он отрисовывается
  // до синхронной сборки DAWG, тогда как Pixi-заглушка первый кадр не показывала.
  const bootText = document.getElementById('boot-text');

  await nextFrame();
  if (bootText !== null) bootText.textContent = 'Загрузка словаря…';

  let loaded = await loadDawg();
  let dawg = loaded.dawg;

  // Деградация словаря должна быть видимой: баннер + кнопка повтора.
  const removeDictBanner = (): void => {
    document.getElementById('dict-banner')?.remove();
  };
  const retryDictLoad = async (): Promise<void> => {
    const button = document.querySelector<HTMLButtonElement>('#dict-banner button');
    if (button !== null) button.disabled = true;
    const retry = await loadDawg();
    if (retry.source === 'full') {
      loaded = retry;
      dawg = retry.dawg;
      removeDictBanner();
      showMenu();
    } else {
      const text = document.getElementById('dict-banner-text');
      if (text !== null) text.textContent = 'Полный словарь недоступен. Проверьте сеть и повторите.';
      if (button !== null) button.disabled = false;
    }
  };
  const showDictBanner = (): void => {
    removeDictBanner();
    const banner = document.createElement('div');
    banner.id = 'dict-banner';
    const text = document.createElement('span');
    text.id = 'dict-banner-text';
    text.textContent =
      'Ограниченный словарь (' + loaded.size + ' слов). Часть слов может не приниматься.';
    const retryButton = document.createElement('button');
    retryButton.textContent = 'Повторить загрузку';
    retryButton.addEventListener('click', () => {
      void retryDictLoad();
    });
    banner.appendChild(text);
    banner.appendChild(retryButton);
    document.body.appendChild(banner);
  };
  if (loaded.source === 'dev') showDictBanner();

  const boot = document.getElementById('boot');
  if (boot !== null) boot.remove();

  let scene: Scene | null = null;
  const setScene = (next: Scene): void => {
    if (scene !== null) {
      app.stage.removeChild(scene.view);
      scene.destroy();
    }
    scene = next;
    app.stage.addChild(next.view);
  };

  // Межстраничная реклама между партиями: не чаще, чем раз в 3 минуты.
  let lastAdAt = 0;
  const maybeShowInterstitial = async (): Promise<void> => {
    const now = Date.now();
    if (!shouldShowInterstitial(lastAdAt, now)) return;
    lastAdAt = now;
    try {
      await adapter.showInterstitial();
    } catch {
      /* сбой рекламы не должен ломать игру */
    }
  };
  const afterGameOver = async (next: () => void): Promise<void> => {
    await maybeShowInterstitial();
    next();
  };

  // Локальный рейтинг: результат оффлайн-партии уходит в хранилище платформы
  // (на Яндексе — облачные сейвы игрока), сбой не должен мешать игре.
  const saveResult = (options: GameSceneOptions, score: number): void => {
    if (firstRun) {
      firstRun = false;
      justFinishedFirst = true;
      void adapter.storage.set(PLAYED_KEY, '1').catch(() => undefined);
    }
    const entry: LeaderboardEntry = {
      score,
      difficulty: options.difficulty,
      boardSize: options.boardSize,
      timeControl: options.timeControl,
      date: new Date().toISOString(),
    };
    void (async () => {
      try {
        const entries = parseLeaderboard(await adapter.storage.get(LEADERBOARD_KEY));
        await adapter.storage.set(LEADERBOARD_KEY, serializeLeaderboard(addResult(entries, entry)));
      } catch {
        /* рейтинг не критичен */
      }
      // Нативный лидерборд площадки (Яндекс): платформа сама хранит максимум.
      const native = adapter.leaderboards;
      if (native !== undefined) {
        try {
          await native.submitScore(score);
        } catch {
          /* без нативного лидерборда играем дальше */
        }
      }
    })();
  };

  // Первая партия — 3×3 и лёгкий бот; после неё один раз предлагаем 5×5.
  let firstRun = true;
  try {
    firstRun = shot === null && (await adapter.storage.get(PLAYED_KEY)) === null;
  } catch {
    firstRun = false;
  }
  let justFinishedFirst = false;

  // Кошелёк: фишки хранятся в хранилище платформы; повреждённые данные → стартовый кошелёк.
  let wallet: Wallet = parseWallet(null);
  try {
    wallet = parseWallet(await adapter.storage.get(WALLET_KEY));
  } catch {
    /* без хранилища играем со стартовым кошельком */
  }
  // Прогресс: эло против бота, лига, серия и задание дня (сбрасывается по дате).
  const today = (): string => dayKey(new Date());
  let progress: Progress = parseProgress(null, today());
  try {
    progress = parseProgress(await adapter.storage.get(PROGRESS_KEY), today());
  } catch {
    /* без хранилища — новый прогресс */
  }
  const saveProgress = (): void => {
    void adapter.storage.set(PROGRESS_KEY, serializeProgress(progress)).catch(() => undefined);
  };
  let session: Session | null = null;
  const saveWallet = (): void => {
    void adapter.storage.set(WALLET_KEY, serializeWallet(wallet)).catch(() => undefined);
  };

  /** Итог ставки: начисление ровно один раз; строка для окна итога. */
  const settleGame = (outcome: Outcome): string | null => {
    if (session === null || session.stake === 0) return null;
    const stake = session.stake;
    const r = settle(wallet, session, outcome);
    if (!r.ok) return null;
    wallet = r.wallet;
    session = r.session;
    saveWallet();
    return outcome === 'win' ? '+' + fmt(stake * 2) + ' фишек' : outcome === 'draw' ? 'ставка возвращена' : '−' + fmt(stake) + ' фишек';
  };

  /** Цены и списание подсказок/времени; в свободной игре (без сессии) всё бесплатно. */
  const economy: GameEconomy = {
    hintCost: () => (session === null ? 0 : hintCost(session)),
    spendHint: () => {
      if (session === null) return true;
      const r = useHint(wallet, session);
      if (!r.ok) return false;
      wallet = r.wallet;
      session = r.session;
      saveWallet();
      return true;
    },
    timeCost: (i) => (session === null ? 0 : (ECON.timeOffers[i]?.p ?? 0)),
    spendTime: (i) => {
      if (session === null) return TIME_OFFER_SECONDS[i] ?? 0;
      const r = buyTime(wallet, session, i, true);
      if (!r.ok) return 0;
      wallet = r.wallet;
      saveWallet();
      return r.seconds;
    },
  };

  // Смена темы устройства в меню применяется сразу, посреди партии — после неё.
  try {
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (!themeExplicit && scene instanceof MenuScene) showMenu();
    });
  } catch {
    /* старый браузер: тема определится при следующем показе меню */
  }

  const startGame = (options: GameSceneOptions): void => {
    setScene(
      new GameScene(app, options, {
        economy,
        onMenu: () => void afterGameOver(showMenu),
        resignNote: () => (session !== null && !session.settled ? `Ставка ${session.stake} ф. не вернётся.` : ''),
        onResign: (score, words) => {
          saveResult(options, score);
          progress = applyGame(progress, { outcome: 'loss', difficulty: options.difficulty, score, words }, today());
          saveProgress();
          settleGame('loss');
          showMenu();
        },
        onRestart: (nextOptions) => void afterGameOver(() => restartGame(nextOptions)),
        onGameOver: (score, outcome, words) => {
          saveResult(options, score);
          progress = applyGame(progress, { outcome, difficulty: options.difficulty, score, words }, today());
          saveProgress();
          return settleGame(outcome);
        },
      }),
    );
  };

  /** Вход за стол: ставка списывается один раз; без средств партия не начинается. */
  const playAtStake = (options: GameSceneOptions): boolean => {
    const stake = options.stake ?? 0;
    const entered = enterTable(wallet, stake);
    if (!entered.ok) return false;
    wallet = entered.wallet;
    session = entered.session;
    saveWallet();
    startGame(options);
    return true;
  };

  /** «Ещё раз»: ставка списывается заново и проверяется достаточность. */
  const restartGame = (options: GameSceneOptions): void => {
    if (!playAtStake(options)) showTables();
  };

  // Профиль площадки: имя сразу, аватар догружается и подхватывается следующей партией.
  const profile = await fetchProfile(adapter);
  const playerName = profile?.name ?? 'Игрок';
  let playerAvatar: Texture | null = null;
  void loadAvatar(profile?.avatarUrl).then((texture) => {
    playerAvatar = texture;
  });
  // Комната из ссылки-приглашения: открываем лобби и входим один раз.
  let launchRoom: string | null = null;
  try {
    launchRoom = parseLaunchRoom(window.location.href);
  } catch {
    launchRoom = null;
  }

  const takeLaunchRoom = (): string | null => {
    const code = launchRoom;
    launchRoom = null;
    return code;
  };

  const showLobby = (): void => {
    setScene(
      new LobbyScene(
        app,
        playerName,
        adapter.storage,
        {
          onBack: showMenu,
          // Временный тестовый режим: партия с другом по кодам, без сервера и без ставок.
          onFriend: () =>
            openFriendDialog({
              name: playerName,
              dawg,
              onReady: (net, state) =>
                setScene(
                  new OnlineGameScene(app, net, state, {
                    onMenu: () => {
                      net.close();
                      showMenu();
                    },
                  }),
                ),
            }),
          onGameStarted: (net, state) =>
            setScene(
              new OnlineGameScene(app, net, state, {
                onMenu: () => {
                  net.close();
                  showMenu();
                },
              }),
            ),
        },
        adapter.id,
        {
          social: adapter.social,
          launchRoom: takeLaunchRoom(),
          getAuthProof: adapter.getAuthProof?.bind(adapter),
        },
      ),
    );
  };

  /** Награда за задание дня: ровно один раз. */
  const claimReward = (): void => {
    progress = ensureToday(progress, today());
    const q = progress.quest;
    if (questDone(q) && !q.claimed) {
      const r = claimQuest(wallet, { id: q.date, claimed: q.claimed }, q.reward);
      if (r.ok) {
        wallet = r.wallet;
        progress = { ...progress, quest: { ...q, claimed: true } };
        saveWallet();
        saveProgress();
      }
    }
    showTables();
  };

  const showTables = (): void => {
    progress = ensureToday(progress, today());
    setScene(
      new TablesScene(app, wallet.coins, { elo: progress.elo, league: leagueOf(progress.elo), quest: progress.quest }, {
        onBack: showMenu,
        onClaim: claimReward,
        onPlay: (table: Table) => {
          const ok = playAtStake({
            dawg,
            difficulty: table.difficulty,
            boardSize: table.boardSize,
            timeControl: 'classic',
            stake: table.stake,
            playerName,
            playerAvatar,
          });
          if (!ok) showTables();
        },
      }),
    );
  };

  const syncSystemTheme = (): void => {
    if (themeExplicit || systemTheme() === themeKind()) return;
    setTheme(systemTheme());
    app.renderer.background.color = palette().bg;
    drawBackdrop();
    document.body.style.background = cssBackground();
    document.documentElement.style.background = cssBackground();
  };
  const showMenu = (): void => {
    syncSystemTheme();
    void (async () => {
      let leaderboard: LeaderboardEntry[] = [];
      try {
        leaderboard = parseLeaderboard(await adapter.storage.get(LEADERBOARD_KEY));
      } catch {
        /* пустой рейтинг лучше сломанного меню */
      }
      // Топ нативного лидерборда площадки (Яндекс), если он доступен.
      let nativeTop: LeaderboardRow[] = [];
      const native = adapter.leaderboards;
      if (native !== undefined) {
        try {
          nativeTop = (await native.getTopScores(10)) ?? [];
        } catch {
          nativeTop = [];
        }
      }
      const note = menuNote(firstRun, justFinishedFirst);
      justFinishedFirst = false;
      // Видимость состояния словаря в подвале меню.
      const dictInfo =
        loaded.source === 'full'
          ? 'Словарь: ' + loaded.size.toLocaleString('ru-RU') + ' слов'
          : 'Словарь: ограниченный';
      setScene(
        new MenuScene(
          app,
          {
            onStart: (chosen) => {
              const selection = firstGameSelection(chosen, firstRun);
              session = null; // свободная игра: без ставки
              startGame({
                dawg,
                difficulty: selection.difficulty,
                boardSize: selection.boardSize,
                timeControl: selection.timeControl,
                playerName,
                playerAvatar,
              });
            },
            onThemeChange: () => {
              app.renderer.background.color = palette().bg;
              drawBackdrop();
              document.body.style.background = cssBackground();
  document.documentElement.style.background = cssBackground();
              themeExplicit = true;
              void adapter.storage.set('balda.theme', themeKind());
              showMenu();
            },
            onOnline: showLobby,
            onTables: showTables,
          },
          leaderboard,
          nativeTop,
          note ?? dictInfo,
        ),
      );
    })();
  };
  if (shot !== null && shot.screen === 'game') {
    startGame({ dawg, difficulty: 'easy', boardSize: 5, timeControl: 'classic', playerName: 'Игрок', playerAvatar: null, shot });
  } else if (shot !== null) {
    if (shot.screen === 'tables') showTables();
    else showMenu();
    markShotReady();
  } else if (launchRoom !== null) showLobby();
  else showMenu();

  // Сообщаем платформе, что игра полностью загрузилась (требование Яндекс Игр).
  await adapter.ready();
}

void bootstrap();
