import { Application, Container, Graphics } from 'pixi.js';
import { loadDawg } from './dict/dictionary';
import { markShotReady, readShot, rng } from './shots';
import { buildShotRoom } from './shotRoom';
import type { GameNet } from './net/GameNet';
import type { RoomState } from './net/protocol';
import { renderStats } from './ui/redrawGate';
import { createAdapter, fetchProfile, shouldShowInterstitial } from './platform';
import { parseLaunchRoom } from './platform/social';
import { setTheme } from './theme';
import { palette, themeKind, pageBackground } from './theme';
import { getPerformanceConfig, invalidateDeviceInfo } from './perf';
import { installAudioUnlock, sound } from './audio/Sound';
import { NetClient } from './net/NetClient';
import { detectWsOverride, resolveWsUrl } from './net/wsUrl';
import { isApkBuild } from './platform/target';
import { LobbyScene } from './ui/LobbyScene';
import { MenuScene } from './ui/MenuScene';
import { OnlineGameScene } from './ui/OnlineGameScene';
import { openFriendDialog } from './ui/FriendDialog';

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
  // Мобильный Chrome при повороте сообщает размер окна не сразу: перемеряем холст
  // несколько раз. Сцены слушают resize самого холста и перерисуются сами.
  const remeasure = (): void => {
    for (const delay of [0, 120, 350, 800]) setTimeout(() => app.resize(), delay);
  };
  window.addEventListener('orientationchange', remeasure);
  window.visualViewport?.addEventListener('resize', () => app.resize());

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
      // Не выбрасываем игрока из лобби или партии: меню обновляем только если он в меню.
      if (scene instanceof MenuScene) showMenu();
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
    // Во время рекламы игра молчит (требование Яндекс Игр).
    sound.pause();
    try {
      await adapter.showInterstitial();
    } catch {
      /* сбой рекламы не должен ломать игру */
    } finally {
      sound.resume();
    }
  };
  // Баннер только в меню и лобби; на время партии скрываем (не перекрываем поле).
  const banner = (visible: boolean): void => {
    try {
      void (visible ? adapter.showBanner?.() : adapter.hideBanner?.());
    } catch {
      /* реклама не должна ломать игру */
    }
  };
  const afterGameOver = async (next: () => void): Promise<void> => {
    await maybeShowInterstitial();
    next();
  };

  // Смена темы устройства в меню применяется сразу, посреди партии — после неё.
  try {
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (!themeExplicit && scene instanceof MenuScene) showMenu();
    });
  } catch {
    /* старый браузер: тема определится при следующем показе меню */
  }

  // Профиль площадки: имя сразу.
  const profile = await fetchProfile(adapter);
  const playerName = profile?.name ?? 'Игрок';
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

  /** Онлайн-партия: по её окончании выходим в меню (с рекламой между партиями). */
  const startOnline = (net: GameNet, state: RoomState): void => {
    banner(false);
    setScene(
      new OnlineGameScene(app, net, state, {
        onMenu: () => {
          net.close();
          void afterGameOver(showMenu);
        },
      }),
    );
  };

  /**
   * Возврат в партию после перезагрузки страницы: если сервер ещё держит слот игрока,
   * показываем партию; иначе забываем сессию и открываем меню.
   */
  const resumeSavedGame = async (): Promise<boolean> => {
    let resolveState: (s: RoomState | null) => void = () => undefined;
    const first = new Promise<RoomState | null>((resolve) => {
      resolveState = resolve;
    });
    const net = new NetClient(
      resolveWsUrl(window.location.protocol, window.location.host, detectWsOverride(), isApkBuild()),
      {
        onMessage: (msg) => {
          if (msg.type === 'state') resolveState(msg.state);
          else if (msg.type === 'error' || msg.type === 'game-over') resolveState(null);
        },
        onClose: () => resolveState(null),
      },
      adapter.storage,
    );
    const timer = setTimeout(() => resolveState(null), 8000);
    try {
      // Сервер на бесплатном хостинге просыпается долго: не ждём подключения дольше 8 секунд.
      const connected = await Promise.race([
        net.reconnect(),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 8000)),
      ]);
      if (!connected) {
        clearTimeout(timer);
        net.close();
        return false;
      }
      const state = await first;
      clearTimeout(timer);
      if (state === null || state.status !== 'playing') {
        await net.forgetSession();
        net.close();
        return false;
      }
      startOnline(net, state);
      return true;
    } catch {
      clearTimeout(timer);
      net.close();
      return false;
    }
  };

  const showFriend = (): void => {
    openFriendDialog({ name: playerName, dawg, onReady: startOnline });
  };

  const showLobby = (): void => {
    banner(true);
    setScene(
      new LobbyScene(
        app,
        playerName,
        adapter.storage,
        {
          onBack: showMenu,
          onFriend: showFriend,
          onGameStarted: startOnline,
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
    banner(true);
    // Видимость состояния словаря в подвале меню.
    const dictInfo =
      loaded.source === 'full' ? 'Словарь: ' + loaded.size.toLocaleString('ru-RU') + ' слов' : 'Словарь: ограниченный';
    setScene(
      new MenuScene(
        app,
        {
          onFriend: showFriend,
          onQuick: showLobby,
          onThemeChange: () => {
            app.renderer.background.color = palette().bg;
            drawBackdrop();
            document.body.style.background = cssBackground();
            document.documentElement.style.background = cssBackground();
            themeExplicit = true;
            void adapter.storage.set('balda.theme', themeKind());
            showMenu();
          },
        },
        dictInfo,
      ),
    );
  };
  if (shot !== null && shot.screen === 'game') {
    const room = buildShotRoom(shot, dawg);
    const online = new OnlineGameScene(app, room.net, room.state, { onMenu: () => undefined });
    setScene(online);
    queueMicrotask(() => online.applyShot(shot, room));
  } else if (shot !== null) {
    showMenu();
    markShotReady();
  } else if (launchRoom !== null) showLobby();
  else if (!(await resumeSavedGame())) showMenu();

  // Сообщаем платформе, что игра полностью загрузилась (требование Яндекс Игр).
  await adapter.ready();
}

/** Сбой запуска (нет WebGL, ошибка шрифтов и т. п.): объясняем и даём повторить, а не вешаем спиннер. */
function showBootError(): void {
  const text = document.getElementById('boot-text');
  const boot = document.getElementById('boot');
  if (text === null || boot === null) return;
  boot.querySelector('.boot-spinner')?.remove();
  text.textContent = 'Не удалось запустить игру. Проверьте соединение и обновите страницу.';
  if (boot.querySelector('button') === null) {
    const retry = document.createElement('button');
    retry.textContent = 'Повторить';
    retry.addEventListener('click', () => window.location.reload());
    boot.appendChild(retry);
  }
}

bootstrap().catch((err: unknown) => {
  console.error('[balda] запуск не удался:', err);
  showBootError();
});
