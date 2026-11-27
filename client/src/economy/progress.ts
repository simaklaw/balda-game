import type { Difficulty } from '@balda/shared';
import { ECON } from './econ';
import type { Outcome } from './econ';

/** Лиги — иерархический список: прогрессия читается без легенды. */
export const LEAGUES = [
  { name: 'Школа', from: 0 },
  { name: 'Институт', from: 1300 },
  { name: 'Мастерская', from: 1600 },
  { name: 'Академия', from: 1900 },
] as const;

export interface LeagueInfo {
  name: string;
  index: number;
  next: { name: string; need: number } | null;
}

export function leagueOf(elo: number): LeagueInfo {
  let index = 0;
  LEAGUES.forEach((l, i) => {
    if (elo >= l.from) index = i;
  });
  const next = LEAGUES[index + 1];
  return { name: LEAGUES[index]!.name, index, next: next === undefined ? null : { name: next.name, need: next.from - elo } };
}

/** Категории заданий: очки / серия / длина / число слов (разные типы усилий). */
export type QuestKind = 'score' | 'streak' | 'wordLen' | 'words';
const KINDS: readonly QuestKind[] = ['score', 'streak', 'wordLen', 'words'];
const GOALS: Record<QuestKind, number> = { score: 15, streak: 2, wordLen: 6, words: 8 };

export interface Quest {
  readonly date: string;
  readonly kind: QuestKind;
  readonly goal: number;
  readonly progress: number;
  readonly reward: number;
  readonly claimed: boolean;
}

export const questTitle = (q: Quest): string =>
  q.kind === 'score'
    ? 'Набери ' + q.goal + ' очков за партию'
    : q.kind === 'streak'
      ? 'Выиграй ' + q.goal + ' партии подряд'
      : q.kind === 'wordLen'
        ? 'Составь слово из ' + q.goal + ' букв'
        : 'Составь ' + q.goal + ' слов';

/** Ключ дня (местная дата) — задание сбрасывается по дате. */
export const dayKey = (d: Date): string =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** Задание дня: детерминированно по дате, чтобы не менялось при перезапуске. */
export function questFor(date: string): Quest {
  let h = 0;
  for (const ch of date) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const index = h % KINDS.length;
  const kind = KINDS[index]!;
  return { date, kind, goal: GOALS[kind], progress: 0, reward: ECON.questRewards[index]!, claimed: false };
}

export interface Progress {
  elo: number;
  games: number;
  wins: number;
  streak: number;
  bestWord: string;
  quest: Quest;
}

export const START_ELO = 1200;
const BOT_ELO: Record<Difficulty, number> = { easy: 1100, medium: 1400, hard: 1700 };
const K = 24;

export function newProgress(date: string): Progress {
  return { elo: START_ELO, games: 0, wins: 0, streak: 0, bestWord: '', quest: questFor(date) };
}

/** Новый день — новое задание; награда прошлого дня не копится. */
export function ensureToday(p: Progress, date: string): Progress {
  return p.quest.date === date ? p : { ...p, quest: questFor(date) };
}

export interface GameFacts {
  outcome: Outcome;
  difficulty: Difficulty;
  /** Очки игрока за партию. */
  score: number;
  /** Слова игрока за партию. */
  words: readonly string[];
}

/** Итог партии: эло против бота, серия, лучшее слово, прогресс задания. */
export function applyGame(p0: Progress, facts: GameFacts, date: string): Progress {
  const p = ensureToday(p0, date);
  const s = facts.outcome === 'win' ? 1 : facts.outcome === 'draw' ? 0.5 : 0;
  const expected = 1 / (1 + Math.pow(10, (BOT_ELO[facts.difficulty] - p.elo) / 400));
  const elo = Math.max(0, Math.round(p.elo + K * (s - expected)));
  const streak = facts.outcome === 'win' ? p.streak + 1 : 0;
  const longest = facts.words.reduce((a, w) => (w.length > a.length ? w : a), '');
  const bestWord = longest.length > p.bestWord.length ? longest : p.bestWord;
  const q = p.quest;
  const progress =
    q.kind === 'score'
      ? Math.max(q.progress, facts.score)
      : q.kind === 'streak'
        ? Math.max(q.progress, Math.min(streak, q.goal))
        : q.kind === 'wordLen'
          ? Math.max(q.progress, longest.length)
          : q.progress + facts.words.length;
  return {
    elo,
    games: p.games + 1,
    wins: p.wins + (facts.outcome === 'win' ? 1 : 0),
    streak,
    bestWord,
    quest: { ...q, progress: Math.min(progress, q.goal) },
  };
}

export const questDone = (q: Quest): boolean => q.progress >= q.goal;

export const PROGRESS_KEY = 'balda.progress';

export function parseProgress(raw: string | null | undefined, date: string): Progress {
  const fresh = newProgress(date);
  if (raw === null || raw === undefined) return fresh;
  try {
    const d: unknown = JSON.parse(raw);
    if (typeof d !== 'object' || d === null) return fresh;
    const o = d as Record<string, unknown>;
    const q = o.quest as Record<string, unknown> | undefined;
    const int = (v: unknown, max = 1_000_000): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
    if (!int(o.elo) || !int(o.games) || !int(o.wins) || !int(o.streak) || typeof o.bestWord !== 'string' || q === undefined) return fresh;
    if (
      typeof q.date !== 'string' ||
      !KINDS.includes(q.kind as QuestKind) ||
      !int(q.goal) ||
      !int(q.progress) ||
      !int(q.reward) ||
      typeof q.claimed !== 'boolean'
    ) {
      return fresh;
    }
    return ensureToday(
      {
        elo: o.elo,
        games: o.games,
        wins: o.wins,
        streak: o.streak,
        bestWord: o.bestWord.slice(0, 40),
        quest: { date: q.date, kind: q.kind as QuestKind, goal: q.goal, progress: q.progress, reward: q.reward, claimed: q.claimed },
      },
      date,
    );
  } catch {
    return fresh;
  }
}

export const serializeProgress = (p: Progress): string => JSON.stringify(p);
