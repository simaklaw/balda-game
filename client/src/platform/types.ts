export type PlatformId = 'web' | 'yandex' | 'vk' | 'ok' | 'telegram';

/** Ключ-значение хранилище платформы (облачное, где доступно). */
export interface PlatformStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Строка нативного лидерборда платформы. */
export interface LeaderboardRow {
  /** Место в топе (1 — первый). */
  rank: number;
  /** Имя игрока (может быть пустым, если площадка его скрыла). */
  name: string;
  /** Лучший результат игрока. */
  score: number;
}

/**
 * Опциональная возможность платформы: нативный лидерборд (сейчас —
 * Яндекс Игры). Игровой код проверяет adapter.leaderboards перед вызовом;
 * на площадках без такого API поле отсутствует.
 */
export interface PlatformLeaderboards {
  /** Отправить результат: платформа сама хранит лучший результат игрока. */
  submitScore(score: number): Promise<void>;
  /** Топ нативного лидерборда; null — API недоступен или лидерборд не создан. */
  getTopScores(limit?: number): Promise<LeaderboardRow[] | null>;
}

/**
 * Исходное доказательство входа для сервера. Это НЕ «пользователь проверен»:
 * подпись проверяет только backend своим секретом. Клиент ничего не утверждает
 * от себя (имя и аватар — только для показа).
 */
export interface AuthProof {
  readonly provider: 'guest' | 'vk' | 'ok' | 'telegram' | 'yandex';
  /** telegram: сырой initData; vk/ok: строка параметров запуска с подписью. */
  readonly proof?: string;
  /** yandex: id игрока (сервером не подтверждается — гостевой режим без рейтинга). */
  readonly externalId?: string;
}

/** Профиль игрока на площадке: имя и аватар (если площадка их отдаёт). */
export interface PlatformProfile {
  /** Стабильный id игрока на площадке (если есть). */
  id: string | null;
  name: string;
  /** https-ссылка на аватар или null. */
  avatarUrl: string | null;
}

/**
 * Опциональный способ пригласить в комнату через возможности площадки.
 * Реальная поддержка зависит от адаптера; общий браузер использует Web Share.
 */
export interface PlatformSocial {
  /** Пригласить друга сыграть в комнате roomId; true — окно показано/ссылка отправлена. */
  invite(roomId: string): Promise<boolean>;
}

/**
 * Что платформа реально умеет. Игровой код опирается на эти флаги, а не на
 * имя площадки; неподдерживаемое не подменяется фиктивным успехом.
 */
export interface PlatformCapabilities {
  /** Как можно позвать друга: нет / только ссылка-«поделиться» / окно приглашения / выбор друга. */
  readonly invite: 'none' | 'share-link' | 'invite-dialog' | 'friend-picker';
  /** Отдаёт ли площадка имя и аватар игрока. */
  readonly profile: boolean;
  /** Нативный лидерборд площадки. */
  readonly leaderboards: boolean;
  /** Межстраничная реклама. */
  readonly ads: boolean;
  /** Облачное хранилище прогресса (иначе — localStorage). */
  readonly cloudStorage: boolean;
}

/** Результат запроса возможности платформы. */
export type CapabilityResult = 'ok' | 'unsupported' | 'cancelled' | 'failed';

/**
 * Абстракция платформы: веб, Яндекс Игры, VK Mini Apps, Telegram WebApp,
 * OK распознаётся отдельно, но адаптер ещё не подключён. Игровой код общается
 * только с этим интерфейсом; конкретная площадка подключается адаптером.
 */
export interface PlatformAdapter {
  readonly id: PlatformId;
  /** Возможности платформы (статический срез, без сетевых вызовов). */
  readonly capabilities: PlatformCapabilities;
  /** Сообщить платформе, что игра загрузилась (обязательное требование Яндекс Игр). */
  ready(): Promise<void>;
  /** Имя игрока или null (не авторизован / площадка не поддерживает). */
  getPlayerName(): Promise<string | null>;
  /** Доказательство входа для сервера; null — площадка его не даёт (играем гостем). */
  getAuthProof?(): Promise<AuthProof | null>;
  /** Имя и аватар игрока; null — площадка их не отдаёт. */
  getProfile?(): Promise<PlatformProfile | null>;
  /** Приглашение друзей (только площадки с таким API). */
  readonly social?: PlatformSocial;
  /** Межстраничная реклама между партиями; резолвится после закрытия. */
  showInterstitial(): Promise<void>;
  /** Баннер (sticky) в меню и лобби; площадки без баннеров не реализуют. */
  showBanner?(): Promise<void>;
  /** Скрыть баннер на время партии, чтобы не перекрывать доску и не провоцировать случайные клики. */
  hideBanner?(): Promise<void>;
  storage: PlatformStorage;
  /** Нативный лидерборд, если площадка его предоставляет. */
  readonly leaderboards?: PlatformLeaderboards;
}
