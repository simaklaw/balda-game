import { randomInt } from 'node:crypto';
import type { Dawg, GameConfig } from '@balda/shared';
import { Room } from './Room';
import type { PlayerConnection, RoomOptions } from './Room';
import type { PlayerRecord, PlayerStore } from './PlayerStore';
import type { AccountStore } from './accounts';

/** Код комнаты: только буквы без путаницы (ввод с canvas-клавиатуры). */
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ID_LENGTH = 5;
/** Сколько времени после завершения партии комната остаётся в памяти. */
const FINISHED_ROOM_TTL_MS = 60_000;
/** Сколько комната без соперника может ждать: иначе её держит живой сокет сколько угодно (ping/pong). */
const DEFAULT_WAITING_ROOM_TTL_MS = 5 * 60_000;
const SWEEP_INTERVAL_MS = 30_000;
/** Стартовый рейтинг, если игрок ещё неизвестен. */
const START_RATING = 1000;

export interface MatchmakerOptions {
  config?: GameConfig;
  /** Стартовое слово для всех комнат (тесты); иначе — случайное из пула. */
  startWord?: string;
  turnMs?: number;
  reconnectMs?: number;
  /** Постоянное хранилище профилей; без него рейтинг живёт в памяти. */
  players?: PlayerStore;
  /** Аккаунты площадок — источник рейтинга после фазы E. */
  accounts?: AccountStore;
  /** playerId слота → accountId (заполняет index.ts при join). */
  accountIdFor?: (playerId: string) => string | undefined;
  /**
   * Максимум одновременных комнат (защита памяти от ботов).
   * Не задан — лимита нет (в тестах); index.ts передаёт env MAX_ROOMS.
   */
  maxRooms?: number;
  /** Сколько мс комната без соперника ждёт до закрытия (по умолчанию 5 минут; 0 — не закрывать). */
  waitingRoomTtlMs?: number;
  /** Партия началась (комната заполнилась) — для метрик. */
  onStarted?: (room: Room) => void;
  /** Партия завершилась (после внутренних дел: рейтинги, TTL) — для метрик. */
  onFinished?: (room: Room) => void;
  /** Ход отклонён — для метрик качества словаря/правил. */
  onMoveRejected?: RoomOptions['onMoveRejected'];
}

export interface JoinResult {
  room: Room;
  playerId: string;
  token: string;
  index: number;
}

/** Быстрый матч и приватные комнаты по коду; профиль по имени игрока. */
export class Matchmaker {
  private dawg: Dawg;
  private options: MatchmakerOptions;
  private rooms = new Map<string, Room>();
  private waiting: Room | null = null;
  private ratings = new Map<string, number>();
  private createdAt = new WeakMap<Room, number>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(dawg: Dawg, options: MatchmakerOptions = {}) {
    this.dawg = dawg;
    this.options = options;
    if ((options.waitingRoomTtlMs ?? DEFAULT_WAITING_ROOM_TTL_MS) > 0) {
      this.sweepTimer = setInterval(() => this.sweepWaitingRooms(), SWEEP_INTERVAL_MS);
      this.sweepTimer.unref();
    }
  }

  /** Закрыть комнаты, где соперник так и не появился за TTL (иначе их можно копить и забить лимит комнат). */
  sweepWaitingRooms(now: number = Date.now()): number {
    const ttl = this.options.waitingRoomTtlMs ?? DEFAULT_WAITING_ROOM_TTL_MS;
    if (ttl <= 0) return 0;
    let closed = 0;
    for (const room of this.rooms.values()) {
      if (room.isFull || room.isFinished) continue;
      const born = this.createdAt.get(room);
      if (born === undefined || now - born < ttl) continue;
      room.expireWaiting('Соперник не найден, комната закрыта. Начните поиск заново.');
      this.rooms.delete(room.id);
      if (this.waiting?.id === room.id) this.waiting = null;
      closed += 1;
    }
    return closed;
  }

  /** Быстрый матч: садит в ожидающую комнату или создаёт новую. */
  quickMatch(conn: PlayerConnection, name: string, accountId?: string): JoinResult {
    if (this.waiting === null || this.waiting.isFull || this.waiting.isFinished) {
      this.waiting = this.createRoomObject();
    }
    const room = this.waiting;
    this.assertNotSeated(room, accountId, 'Вы уже ищете соперника с этого аккаунта');
    const res = room.addPlayer(conn, name, this.ratingFor(name, accountId), this.gamesFor(name, accountId));
    return { room, ...res };
  }

  /** Приватная комната по коду: создаёт и сажает автора. */
  createRoom(conn: PlayerConnection, name: string, accountId?: string): JoinResult {
    const room = this.createRoomObject();
    const res = room.addPlayer(conn, name, this.ratingFor(name, accountId), this.gamesFor(name, accountId));
    return { room, ...res };
  }

  /** Вход в приватную комнату по коду. */
  joinRoom(roomId: string, conn: PlayerConnection, name: string, accountId?: string): JoinResult | null {
    const room = this.rooms.get(roomId.trim().toUpperCase());
    if (!room || room.isFull || room.isFinished) return null;
    this.assertNotSeated(room, accountId, 'Этот аккаунт уже в комнате');
    const res = room.addPlayer(conn, name, this.ratingFor(name, accountId), this.gamesFor(name, accountId));
    return { room, ...res };
  }

  /**
   * Убрать игрока из его текущей комнаты. Вызывается, когда соединение
   * заводит новую комнату или переподключается в другую: иначе старая
   * комната остаётся с мёртвым соединением навсегда (утечка памяти).
   * В начавшейся партии это техпоражение ушедшего — осознанная семантика.
   */
  removeFromRoom(roomId: string, playerId: string): void {
    const room = this.rooms.get(roomId.trim().toUpperCase());
    if (room !== undefined) room.leave(playerId);
  }

  getRoom(roomId: string): Room | undefined {
    return this.rooms.get(roomId.trim().toUpperCase());
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /** Запомненный рейтинг игрока по имени. */
  getRating(name: string): number {
    return this.ratingFor(name);
  }

  /** Профиль игрока по имени (null — игрок ещё не играл). */
  getProfile(name: string): PlayerRecord | null {
    return this.options.players?.get(name) ?? null;
  }

  /** Остановить все таймеры всех комнат (для тестов и graceful shutdown). */
  dispose(): void {
    if (this.sweepTimer !== null) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    this.waiting = null;
  }

  /** Один аккаунт не может занять оба места: иначе самоигра фармит фишки и рейтинг. */
  private assertNotSeated(room: Room, accountId: string | undefined, message: string): void {
    if (accountId === undefined) return;
    const accountIdFor = this.options.accountIdFor;
    if (room.playerIds.some((pid) => pid !== '' && accountIdFor?.(pid) === accountId)) {
      throw new Error(message);
    }
  }

  /** Рейтинг берётся из аккаунта, если игрок вошёл; имя — только запасной ключ без аккаунта. */
  private ratingFor(name: string, accountId?: string): number {
    const account = accountId === undefined ? null : (this.options.accounts?.findById(accountId) ?? null);
    if (account !== null) return account.rating;
    return this.options.players?.get(name)?.rating ?? this.ratings.get(nameKey(name)) ?? START_RATING;
  }

  /** Сколько рейтинговых партий уже сыграл игрок (для K Эло); без профиля — 0. */
  private gamesFor(name: string, accountId?: string): number {
    const account = accountId === undefined ? null : (this.options.accounts?.findById(accountId) ?? null);
    if (account !== null) return account.games;
    return this.options.players?.get(name)?.games ?? 0;
  }

  private createRoomObject(): Room {
    const cap = this.options.maxRooms;
    if (cap !== undefined && this.rooms.size >= cap) {
      throw new Error('Достигнут лимит комнат — попробуйте позже');
    }
    const id = this.newId();
    const options: RoomOptions = {
      id,
      dawg: this.dawg,
      config: this.options.config,
      startWord: this.options.startWord,
      turnMs: this.options.turnMs,
      reconnectMs: this.options.reconnectMs,
      onStarted: this.options.onStarted,
      onMoveRejected: this.options.onMoveRejected,
      onFinished: (room) => {
        this.applyRatings(room);
        if (this.waiting?.id === room.id) this.waiting = null;
        setTimeout(() => {
          room.dispose();
          this.rooms.delete(room.id);
        }, FINISHED_ROOM_TTL_MS);
        this.options.onFinished?.(room);
      },
      onEmpty: (room) => {
        room.dispose();
        this.rooms.delete(room.id);
        if (this.waiting?.id === room.id) this.waiting = null;
      },
    };
    const room = new Room(options);
    this.rooms.set(id, room);
    this.createdAt.set(room, Date.now());
    return room;
  }

  /** Сохранить результаты игроков завершившейся партии. */
  private applyRatings(room: Room): void {
    const outcome = room.lastOutcome;
    if (outcome === null || !outcome.counted) return;
    const names = room.names;
    const ids = room.playerIds;
    // Подстраховка: если оба слота принадлежат одному аккаунту, результат не засчитываем.
    const accountIds = ids.map((pid) => (pid === '' ? undefined : this.options.accountIdFor?.(pid)));
    if (accountIds[0] !== undefined && accountIds[0] === accountIds[1]) return;
    const winner = room.winnerIndex;
    const store = this.options.players;
    const accounts = this.options.accounts;
    const accountIdFor = this.options.accountIdFor;

    for (let i = 0; i < ids.length && i < outcome.newRatings.length; i++) {
      const pid = ids[i]!;
      const accountId = pid === '' ? undefined : accountIdFor?.(pid);
      const account = accountId === undefined ? null : (accounts?.findById(accountId) ?? null);
      if (account !== null) {
        // Рейтинг, партии и фишки живут на аккаунте: чужое имя профиль не затрагивает.
        accounts!.applyResult(account.id, outcome.newRatings[i]!, winner === i);
        continue;
      }
      const name = names[i] ?? '';
      if (name === '') continue;
      if (store !== undefined) store.applyResult(name, outcome.newRatings[i]!, winner === i);
      else this.ratings.set(nameKey(name), outcome.newRatings[i]!);
    }
  }

  /** Код комнаты из криптостойкого генератора, без коллизий с живыми комнатами. */
  private newId(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let out = '';
      for (let i = 0; i < ID_LENGTH; i++) out += ID_CHARS[randomInt(ID_CHARS.length)]!;
      if (!this.rooms.has(out)) return out;
    }
    throw new Error('Не удалось создать комнату — попробуйте ещё раз');
  }
}

function nameKey(name: string): string {
  return name.trim().slice(0, 24).toLowerCase();
}
