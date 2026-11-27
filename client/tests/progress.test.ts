import { describe, expect, it } from 'vitest';
import { applyGame, dayKey, ensureToday, leagueOf, newProgress, parseProgress, questDone, questFor, serializeProgress } from '../src/economy/progress';

const D1 = '2026-11-27';
const D2 = '2026-11-28';

describe('лиги', () => {
  it('иерархия и расстояние до следующей', () => {
    expect(leagueOf(1200)).toEqual({ name: 'Школа', index: 0, next: { name: 'Институт', need: 100 } });
    expect(leagueOf(1300).name).toBe('Институт');
    expect(leagueOf(1899).name).toBe('Мастерская');
    expect(leagueOf(2400)).toEqual({ name: 'Академия', index: 3, next: null });
  });
});

describe('задание дня', () => {
  it('детерминировано по дате, четыре категории встречаются', () => {
    expect(questFor(D1)).toEqual(questFor(D1));
    const kinds = new Set<string>();
    for (let d = 1; d <= 28; d++) kinds.add(questFor('2026-11-' + String(d).padStart(2, '0')).kind);
    expect(kinds.size).toBe(4);
  });
  it('сбрасывается по дате и не копится', () => {
    const p = { ...newProgress(D1), quest: { ...questFor(D1), progress: 5, claimed: true } };
    expect(ensureToday(p, D1)).toBe(p);
    const next = ensureToday(p, D2);
    expect(next.quest.date).toBe(D2);
    expect(next.quest.progress).toBe(0);
    expect(next.quest.claimed).toBe(false);
  });
  it('dayKey — местная дата YYYY-MM-DD', () => {
    expect(dayKey(new Date(2026, 10, 7))).toBe('2026-11-07');
  });
});

describe('итог партии', () => {
  it('победа над сильным ботом даёт больше эло, чем над слабым; поражение отнимает', () => {
    const p = newProgress(D1);
    const hard = applyGame(p, { outcome: 'win', difficulty: 'hard', score: 10, words: ['слово'] }, D1);
    const easy = applyGame(p, { outcome: 'win', difficulty: 'easy', score: 10, words: ['слово'] }, D1);
    expect(hard.elo - p.elo).toBeGreaterThan(easy.elo - p.elo);
    const loss = applyGame(p, { outcome: 'loss', difficulty: 'easy', score: 3, words: [] }, D1);
    expect(loss.elo).toBeLessThan(p.elo);
    expect(hard.games).toBe(1);
    expect(hard.wins).toBe(1);
  });
  it('серия растёт на победах и обнуляется на остальном; лучшее слово — самое длинное', () => {
    let p = newProgress(D1);
    p = applyGame(p, { outcome: 'win', difficulty: 'easy', score: 5, words: ['кот', 'столяр'] }, D1);
    p = applyGame(p, { outcome: 'win', difficulty: 'easy', score: 5, words: ['дом'] }, D1);
    expect(p.streak).toBe(2);
    expect(p.bestWord).toBe('столяр');
    p = applyGame(p, { outcome: 'draw', difficulty: 'easy', score: 5, words: [] }, D1);
    expect(p.streak).toBe(0);
  });
  it('прогресс задания по категориям не превышает цель', () => {
    const base = newProgress(D1);
    const mk = (kind: 'score' | 'streak' | 'wordLen' | 'words') => ({ ...base, quest: { ...questFor(D1), kind, goal: { score: 15, streak: 2, wordLen: 6, words: 8 }[kind], progress: 0 } });
    expect(applyGame(mk('score'), { outcome: 'loss', difficulty: 'easy', score: 40, words: [] }, D1).quest.progress).toBe(15);
    expect(applyGame(mk('wordLen'), { outcome: 'loss', difficulty: 'easy', score: 1, words: ['слон', 'столяры'] }, D1).quest.progress).toBe(6);
    const w = applyGame(mk('words'), { outcome: 'win', difficulty: 'easy', score: 1, words: ['а1', 'б2', 'в3'] }, D1);
    expect(w.quest.progress).toBe(3);
    const done = applyGame(w, { outcome: 'win', difficulty: 'easy', score: 1, words: ['1', '2', '3', '4', '5', '6'] }, D1);
    expect(done.quest.progress).toBe(8);
    expect(questDone(done.quest)).toBe(true);
    const s1 = applyGame(mk('streak'), { outcome: 'win', difficulty: 'easy', score: 1, words: [] }, D1);
    expect(s1.quest.progress).toBe(1);
  });
});

describe('хранилище прогресса', () => {
  it('круговой обмен и мусор', () => {
    const p = applyGame(newProgress(D1), { outcome: 'win', difficulty: 'medium', score: 9, words: ['слово'] }, D1);
    expect(parseProgress(serializeProgress(p), D1)).toEqual(p);
    for (const raw of [null, '', 'x', '{}', '{"elo":-1}', '[]']) expect(parseProgress(raw, D1)).toEqual(newProgress(D1));
  });
  it('в новый день задание обновляется, эло сохраняется', () => {
    const p = applyGame(newProgress(D1), { outcome: 'win', difficulty: 'medium', score: 9, words: ['слово'] }, D1);
    const next = parseProgress(serializeProgress(p), D2);
    expect(next.elo).toBe(p.elo);
    expect(next.quest.date).toBe(D2);
  });
});
