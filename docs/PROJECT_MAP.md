# Карта проекта

Генерируется `node scripts/project-map.mjs`; не править руками. Читать ЭТО вместо обхода всех файлов:
сначала найти модуль здесь, потом открывать только нужный файл.

## Центральные модули (больше всего входящих импортов)

- `client/src/theme` — 19
- `client/src/net/protocol` — 12
- `client/src/platform/types` — 9
- `client/src/ui/Button` — 8
- `shared/src/types` — 7
- `client/src/audio/Sound` — 7
- `shared/src/letters` — 6
- `server/src/accounts` — 5
- `client/src/economy/econ` — 5
- `client/src/net/GameNet` — 5
- `client/src/ui/safeArea` — 5
- `shared/src/board` — 4

## shared/src

- **abTesting.ts** (667 стр.) экспорт: ExperimentVariant, Experiment, TargetingRules, ExperimentAssignment, ExperimentResult, ABTestingConfig, DEFAULT_AB_TESTING_CONFIG, DEFAULT_EXPERIMENTS, …
- **ai.ts** (113 стр.) экспорт: Difficulty, AiCandidate, findAiMove · импорт: shared:board, shared:dawg, shared:letters, shared:types
- **analytics.ts** (706 стр.) экспорт: AnalyticsEventType, AnalyticsEvent, GameStartEvent, GameEndEvent, MoveEvent, WordFoundEvent, RatingChangeEvent, AchievementEvent, …
- **antiCheat.ts** (348 стр.) экспорт: MoveTelemetry, PlayerProfile, ShadowEntry, AntiCheatConfig, DEFAULT_ANTI_CHEAT_CONFIG, WINDOW_SIZE, MIN_HISTORY_FOR_PATTERN, SuspicionReason, … · импорт: shared:types
- **board.ts** (108 стр.) экспорт: Board · импорт: shared:letters, shared:types
- **cosmetics.ts** (549 стр.) экспорт: ThemeType, Theme, TileType, TileSkin, TitleType, PlayerTitle, FrameType, PlayerFrame, …
- **dawg.ts** (155 стр.) экспорт: DawgBuilder, Dawg · импорт: shared:letters
- **game.ts** (135 стр.) экспорт: Game · импорт: shared:board, shared:dawg, shared:letters, shared:rules, shared:types
- **index.ts** (16 стр.) экспорт: — · импорт: shared:abTesting, shared:ai, shared:analytics, shared:antiCheat, shared:board, shared:cosmetics, shared:dawg, shared:game, shared:letters, shared:moderation, shared:reactions, shared:retention, shared:rules, shared:startWords, shared:types
- **letters.ts** (21 стр.) экспорт: CYRILLIC_LETTERS, normalizeWord, normalizeLetter, isCyrillicLetter
- **moderation.ts** (529 стр.) экспорт: ReportReason, ReportStatus, WordReport, WordModeration, ModerationStats, ReportFilter, ModerationConfig, DEFAULT_MODERATION_CONFIG, …
- **reactions.ts** (16 стр.) экспорт: REACTIONS, REACTION_COOLDOWN_MS, isReactionId
- **retention.ts** (671 стр.) экспорт: RetentionPeriod, PlayerSession, PlayerRetention, CohortRetention, RetentionMetrics, RetentionConfig, DEFAULT_RETENTION_CONFIG, RetentionSystem, …
- **rules.ts** (73 стр.) экспорт: wordFromPath, validateMove · импорт: shared:board, shared:dawg, shared:letters, shared:types
- **startWords.ts** (222 стр.) экспорт: START_WORDS, pickStartWord
- **types.ts** (82 стр.) экспорт: CellPos, GameConfig, minWordLengthFor, defaultConfigFor, DEFAULT_CONFIG, MoveInput, MoveErrorCode, MoveResult, …

## server/src

- **Matchmaker.ts** (206 стр.) экспорт: MatchmakerOptions, JoinResult, Matchmaker · импорт: server:PlayerStore, server:Room, server:accounts
- **PlayerStore.ts** (118 стр.) экспорт: START_RATING, PlayerRecord, nameKey, PlayerStore · импорт: server:elo
- **Room.ts** (435 стр.) экспорт: RECONNECT_MS, TURN_MS, DEFAULT_RATING, PlayerConnection, RoomOptions, RoomOutcome, Room · импорт: server:elo, server:protocol
- **accountBackend.ts** (68 стр.) экспорт: AccountBackend, UpstashAccountBackend · импорт: server:accounts
- **accounts.ts** (326 стр.) экспорт: START_RATING, Provider, Account, isProvider, sanitizeDisplayName, hashSecret, generateSecret, verifySecretHash, … · импорт: server:accountBackend, server:elo
- **auth.ts** (465 стр.) экспорт: AuthRequest, AuthResult, AuthEnv, Authenticator, TelegramUser, verifyTelegramInitData, verifyVkLaunchParams, verifyOkLaunchParams · импорт: server:accounts
- **dictionary.ts** (38 стр.) экспорт: LoadedDictionary, loadDictionary
- **elo.ts** (32 стр.) экспорт: CHIPS_PER_WIN, kFactor, calcElo
- **index.ts** (575 стр.) экспорт: — · импорт: server:Matchmaker, server:PlayerStore, server:Room, server:accountBackend, server:accounts, server:auth, server:dictionary, server:metrics, server:origin, server:protocol, server:rateLimit
- **metrics.ts** (69 стр.) экспорт: Metrics
- **origin.ts** (25 стр.) экспорт: originMatches
- **protocol.ts** (214 стр.) экспорт: RoomState, PlayerProfile, AuthProvider, ClientMessage, ServerMessage, parseClientMessage
- **rateLimit.ts** (58 стр.) экспорт: RateLimiterOptions, RateLimiter, createRateLimiter

## client/src

- **a11y.ts** (58 стр.) экспорт: KeyAction, KeyLike, mapKey, announce, resetAnnouncements
- **audio/Sound.test.ts** (23 стр.) экспорт: — · импорт: client:audio/Sound
- **audio/Sound.ts** (384 стр.) экспорт: SoundName, SoundPrefs, DEFAULT_SOUND_PREFS, parseSoundPrefs, noteFreq, sound, installAudioUnlock
- **design/tokens.ts** (25 стр.) экспорт: SPACE, RADIUS, LIP, DUR, EASE
- **dict/dawg.worker.ts** (30 стр.) экспорт: —
- **dict/definitions.ts** (199 стр.) экспорт: DefinitionSource, WordDefinition, stripHtml, formatDefinitions, LookupOutcome
- **dict/devWords.ts** (747 стр.) экспорт: DEV_WORDS
- **dict/dictionary.ts** (135 стр.) экспорт: LoadedDawg · импорт: client:dict/devWords
- **economy/econ.ts** (101 стр.) экспорт: ECON, Wallet, Session, Outcome, Refusal, Result, newWallet, enterTable, …
- **economy/policy.ts** (30 стр.) экспорт: PlayMode, ModePolicy, MODE_POLICY, canEnterMode · импорт: client:economy/tables
- **economy/progress.ts** (164 стр.) экспорт: LEAGUES, LeagueInfo, leagueOf, QuestKind, Quest, questTitle, dayKey, questFor, … · импорт: client:economy/econ
- **economy/tables.ts** (34 стр.) экспорт: Table, TABLES, DIFFICULTY_CAPTION, tablePayout, lockReason, fmt · импорт: client:economy/econ
- **economy/walletStore.ts** (22 стр.) экспорт: WALLET_KEY, parseWallet, serializeWallet · импорт: client:economy/econ
- **game/SelectionModel.ts** (184 стр.) экспорт: SelectionPhase, SelectionSnapshot, BoardReader, SelectionModel
- **game/TimerModel.ts** (112 стр.) экспорт: TimeControlKind, TimeControlConfig, TIME_PRESETS, TimerModel
- **game/leaderboard.ts** (99 стр.) экспорт: LeaderboardEntry, LEADERBOARD_MAX, LEADERBOARD_KEY, sortEntries, parseLeaderboard, addResult, serializeLeaderboard, formatEntry · импорт: client:game/TimerModel
- **main.ts** (396 стр.) экспорт: — · импорт: client:audio/Sound, client:dict/dictionary, client:net/GameNet, client:net/NetClient, client:net/protocol, client:net/wsUrl, client:perf, client:platform, client:platform/social, client:shotRoom, client:shots, client:theme, client:ui/FriendDialog, client:ui/LobbyScene, client:ui/MenuScene, client:ui/OnlineGameScene, client:ui/redrawGate
- **net/GameNet.ts** (18 стр.) экспорт: GameNetHandlers, GameNet · импорт: client:net/protocol
- **net/NetClient.ts** (317 стр.) экспорт: SessionStore, StoredSession, SESSION_KEY, ACCOUNT_KEY, AccountCredentials, NetClientOptions, NetClient · импорт: client:net/protocol
- **net/authFlow.ts** (29 стр.) экспорт: AuthAttempt, AuthOutcome · импорт: client:platform/types
- **net/p2p/codec.ts** (48 стр.) экспорт: CODE_PREFIX, Signal, encodeSignal, decodeSignal
- **net/p2p/fast.ts** (356 стр.) экспорт: FastRoom, startFastHost, startFastGuest · импорт: client:net/p2p/hostGame, client:net/p2p/link, client:net/p2p/room, client:net/p2p/types, client:net/protocol
- **net/p2p/hostGame.ts** (80 стр.) экспорт: HostGameOptions, HostGame · импорт: client:net/p2p/types, server:Room, server:protocol
- **net/p2p/link.ts** (188 стр.) экспорт: RTC_CONFIG, ICE_WAIT_MS, candidateSummary, LinkEvents, Link, p2pSupported, createHostLink, createGuestLink · импорт: client:net/p2p/codec, client:net/p2p/hostGame, client:net/p2p/types, client:net/protocol
- **net/p2p/room.ts** (183 стр.) экспорт: ROOM_CODE_LENGTH, RELAY_BASE, makeRoomCode, normalizeRoomCode, formatRoomCode, topicFor, RelayMsg, RelayEvent, …
- **net/p2p/types.ts** (3 стр.) экспорт: — · импорт: client:net/GameNet, client:net/protocol
- **net/protocol.ts** (217 стр.) экспорт: RoomState, PlayerProfile, AuthProvider, ClientMessage, ServerMessage, parseServerMessage
- **net/wsUrl.test.ts** (80 стр.) экспорт: — · импорт: client:net/protocol, client:net/wsUrl
- **net/wsUrl.ts** (36 стр.) экспорт: PRODUCTION_WS_URL, resolveWsUrl, detectWsOverride
- **perf.ts** (193 стр.) экспорт: PerformanceConfig, DeviceInfo, getDeviceInfo, getPerformanceConfig, isLandscape, isLowEndDevice, shouldReduceMotion, invalidateDeviceInfo, …
- **platform/index.ts** (98 стр.) экспорт: AD_MIN_INTERVAL_MS, detectPlatform, shouldShowInterstitial · импорт: client:platform/social, client:platform/target, client:platform/telegram, client:platform/types, client:platform/vk, client:platform/web, client:platform/yandex
- **platform/social.ts** (61 стр.) экспорт: parseLaunchRoom, buildInviteLink
- **platform/target.ts** (26 стр.) экспорт: parseTarget, buildTarget, resolvePlatform · импорт: client:platform/types
- **platform/telegram.ts** (184 стр.) экспорт: TG_STORAGE_TIMEOUT_MS, TelegramWebAppLike, getTelegramWebApp, TelegramAdapter · импорт: client:platform/types
- **platform/types.ts** (112 стр.) экспорт: PlatformId, PlatformStorage, LeaderboardRow, PlatformLeaderboards, AuthProof, PlatformProfile, PlatformSocial, PlatformCapabilities, …
- **platform/vk.ts** (215 стр.) экспорт: VkBridgeApi, AD_GUARD_MS, VKAdapter · импорт: client:platform/social, client:platform/types
- **platform/web.ts** (71 стр.) экспорт: WebAdapter · импорт: client:platform/social, client:platform/types
- **platform/yandex.ts** (323 стр.) экспорт: YandexPlayer, YandexLeaderboardEntry, YandexLeaderboards, YandexSdk, YANDEX_LEADERBOARD, YandexAdapter · импорт: client:platform/types
- **shotRoom.ts** (80 стр.) экспорт: ShotRoom, buildShotRoom · импорт: client:net/GameNet, client:net/protocol, client:shots
- **shots.ts** (48 стр.) экспорт: ShotSpec, rng, parseShot, readShot, markShotReady
- **theme.ts** (203 стр.) экспорт: Palette, ThemeKind, DARK, LIGHT, palette, themeKind, setTheme, UI_FONT, …
- **ui/BoardView.ts** (376 стр.) экспорт: BoardHighlight, BoardView · импорт: client:theme, client:ui/Slab, client:ui/gradients, client:ui/redrawGate, client:ui/tileMetrics
- **ui/Button.ts** (284 стр.) экспорт: ButtonOptions, Button · импорт: client:audio/Sound, client:design/tokens, client:theme, client:ui/Slab, client:ui/hoverStep, client:ui/icons, client:ui/spring
- **ui/DefinitionOverlay.ts** (234 стр.) экспорт: showDefinitionOverlay, showWordsOverlay · импорт: client:dict/definitions, client:theme, client:ui/Button, client:ui/safeArea
- **ui/FriendDialog.ts** (220 стр.) экспорт: FriendDialogOptions, FriendDialog, openFriendDialog · импорт: client:net/GameNet, client:net/p2p/fast, client:net/p2p/link, client:net/protocol, client:theme
- **ui/HudView.ts** (201 стр.) экспорт: HudLabels, HudView · импорт: client:theme, client:ui/TabularNumber
- **ui/KeyboardView.ts** (83 стр.) экспорт: KeyboardView · импорт: client:theme, client:ui/Button, client:ui/layout
- **ui/LobbyScene.ts** (557 стр.) экспорт: LobbySceneCallbacks, LobbyExtras, LobbyScene · импорт: client:net/NetClient, client:net/authFlow, client:net/protocol, client:net/wsUrl, client:platform/types, client:theme, client:ui/Button, client:ui/KeyboardView, client:ui/safeArea
- **ui/MenuScene.ts** (273 стр.) экспорт: MenuSceneCallbacks, MenuScene · импорт: client:audio/Sound, client:theme, client:ui/Button, client:ui/safeArea
- **ui/OnlineGameScene.ts** (816 стр.) экспорт: OnlineGameSceneCallbacks, OnlineGameScene · импорт: client:a11y, client:audio/Sound, client:game/SelectionModel, client:net/GameNet, client:net/protocol, client:perf, client:shotRoom, client:shots, client:theme, client:ui/BoardView, client:ui/Button, client:ui/DefinitionOverlay, client:ui/HudView, client:ui/KeyboardView, client:ui/ReactionBubble, client:ui/ReactionPanel, client:ui/ResultCard, client:ui/UnfitNotice, client:ui/WordsColumn, client:ui/bestWord, client:ui/gameOverText, client:ui/layout, client:ui/safeArea
- **ui/ReactionBubble.ts** (48 стр.) экспорт: ReactionBubble · импорт: client:theme
- **ui/ReactionPanel.ts** (63 стр.) экспорт: showReactionPanel · импорт: client:theme, client:ui/Button
- **ui/ResultCard.ts** (366 стр.) экспорт: ResultCardOptions, buildResultCard · импорт: client:theme, client:ui/Button, client:ui/spring
- **ui/Slab.ts** (75 стр.) экспорт: SlabCanvas, softShadow, SlabSpec, drawSlab · импорт: client:theme, client:ui/gradients
- **ui/TabularNumber.ts** (71 стр.) экспорт: TabularNumber · импорт: client:theme
- **ui/UnfitNotice.ts** (46 стр.) экспорт: UnfitNotice · импорт: client:theme, client:ui/Button, client:ui/layout
- **ui/WordsColumn.ts** (227 стр.) экспорт: WordEntry, WordsColumn · импорт: client:theme, client:ui/TabularNumber
- **ui/avatar.ts** (44 стр.) экспорт: loadAvatar
- **ui/bestWord.ts** (14 стр.) экспорт: bestWord
- **ui/chipCount.ts** (7 стр.) экспорт: chipCount
- **ui/chips.ts** (109 стр.) экспорт: Point, transferChips · импорт: client:audio/Sound, client:theme, client:ui/chipCount, client:ui/spring
- **ui/gameOverText.ts** (32 стр.) экспорт: GameOverText, gameOverText
- **ui/gradients.ts** (26 стр.) экспорт: linearGradient
- **ui/hoverStep.ts** (8 стр.) экспорт: stepToward · импорт: client:design/tokens
- **ui/icons.ts** (32 стр.) экспорт: ICONS, IconName, iconSvg
- **ui/layout.ts** (549 стр.) экспорт: GameLayoutInput, Rect, LayoutOrientation, GameLayout, WORDS_W_LANDSCAPE, MIN_KEY_W, MIN_KEY_H, MAX_KEY_H, … · импорт: client:ui/safeArea
- **ui/redrawGate.ts** (34 стр.) экспорт: renderStats, RedrawGate, boardSignature
- **ui/safeArea.ts** (38 стр.) экспорт: SafeInsets, parseInset, safeInsets
- **ui/spring.ts** (26 стр.) экспорт: Spring, spring, stepSpring, prefersReducedMotion
- **ui/tileMetrics.ts** (30 стр.) экспорт: TileMetrics, tileMetrics
