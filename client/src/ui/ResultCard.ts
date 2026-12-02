import { Container, Graphics, Rectangle, Text, Ticker } from 'pixi.js';
import { Button } from './Button';
import { prefersReducedMotion } from './spring';
import { DISPLAY_FONT, LETTER_FONT, UI_FONT, mix, palette, shade } from '../theme';

/** Итоговая карточка партии: появление, побуквенный заголовок с бликом, счёт «набегает», лучшее слово плитками. */
export interface ResultCardOptions {
  /** «Победа» / «Поражение» / «Ничья». */
  headline: string;
  tone: 'success' | 'danger' | 'neutral';
  /** Счёт: [вы, соперник]. */
  scores: readonly [number, number];
  names: readonly [string, string];
  /** Строка под счётом: причина, рейтинг, фишки. */
  note: string;
  /** Таблица итогов: слов и лучшее слово у каждого, [вы, соперник]. */
  stats?: { words: readonly [number, number]; bestWords: readonly [string, string] };
  /** Изменение рейтинга — «набегает» от нуля; null — не показывать. */
  rating?: number | null;
  /** Лучшее слово игрока (показывается только при победе или если есть слова). */
  best: { word: string; points: number } | null;
  buttons: readonly { caption: string; sfx: 'play' | 'back'; primary: boolean; onTap: () => void }[];
  width: number;
  height: number;
  topInset: number;
  ticker: Ticker;
}

const easeOut = (t: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const seg = (t: number, start: number, dur: number): number => Math.min(1, Math.max(0, (t - start) / dur));

export function buildResultCard(o: ResultCardOptions): Container {
  const P = palette();
  const reduce = prefersReducedMotion();
  const root = new Container();
  root.eventMode = 'static';
  root.hitArea = new Rectangle(0, 0, o.width, o.height);

  const dim = new Graphics().rect(0, 0, o.width, o.height).fill({ color: 0x000000, alpha: 0.72 });
  root.addChild(dim);

  const cardW = Math.min(340, o.width - 40);
  const pad = 26;
  const inner = cardW - pad * 2;
  const win = o.tone === 'success';
  const titleBase = o.tone === 'danger' ? mix(P.text, P.danger, 0.55) : o.tone === 'neutral' ? P.text : P.text;
  const shineColor = win ? mix(P.gold, 0xffffff, 0.35) : 0xffffff;

  // ---- элементы и вертикальная раскладка (координаты внутри карточки) ----
  let y = pad;
  const eyebrow = new Text({
    text: 'ПАРТИЯ ОКОНЧЕНА',
    style: { fontFamily: UI_FONT, fontSize: 11, fontWeight: '600', letterSpacing: 3, fill: P.textDim },
  });
  eyebrow.anchor.set(0.5, 0);
  eyebrow.position.set(cardW / 2, y);
  y += 26;

  // Заголовок: каждая буква — отдельный Text (tint меняется дёшево).
  let fontSize = 46;
  const measure = (size: number): number => {
    let total = 0;
    for (const ch of o.headline) {
      const t = new Text({ text: ch, style: { fontFamily: DISPLAY_FONT, fontSize: size, fontWeight: '700', fontStyle: 'italic', fill: 0xffffff } });
      total += t.width;
      t.destroy();
    }
    return total;
  };
  while (fontSize > 24 && measure(fontSize) > inner) fontSize -= 2;
  const letters: { t: Text; x: number }[] = [];
  const titleBox = new Container();
  {
    const widths: number[] = [];
    for (const ch of o.headline) {
      const t = new Text({ text: ch, style: { fontFamily: DISPLAY_FONT, fontSize, fontWeight: '700', fontStyle: 'italic', fill: 0xffffff } });
      t.anchor.set(0.5, 0.5);
      t.tint = titleBase;
      widths.push(t.width);
      letters.push({ t, x: 0 });
      titleBox.addChild(t);
    }
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    letters.forEach((l, i) => {
      const w = widths[i] ?? 0;
      l.x = x + w / 2;
      l.t.position.set(l.x, 0);
      x += w;
    });
  }
  const titleY = y + fontSize * 0.62;
  titleBox.position.set(cardW / 2, titleY);
  y += fontSize * 1.25 + 8;

  const rule = new Graphics();
  const ruleW = Math.min(64, inner * 0.3);
  const ruleY = y;
  y += 22;

  // Счёт.
  const youWin = o.scores[0] > o.scores[1];
  const oppWin = o.scores[1] > o.scores[0];
  const numStyle = (big: boolean, lead: boolean): Text =>
    new Text({
      text: '0',
      style: {
        fontFamily: DISPLAY_FONT,
        fontSize: big ? 54 : 40,
        fontWeight: '700',
        fill: lead ? P.text : P.textDim,
      },
    });
  const scoreYou = numStyle(youWin || !oppWin, youWin || !oppWin);
  const scoreOpp = numStyle(oppWin || !youWin, oppWin || !youWin);
  const colon = new Text({ text: ':', style: { fontFamily: DISPLAY_FONT, fontSize: 36, fill: P.textDim } });
  const colX = cardW / 2;
  const colGap = 66;
  const crownSide: 0 | 1 | null = youWin ? 0 : oppWin ? 1 : null;
  const scoreCy = y + 30 + (crownSide === null ? 0 : 18);
  scoreYou.anchor.set(0.5);
  scoreOpp.anchor.set(0.5);
  colon.anchor.set(0.5);
  scoreYou.position.set(colX - colGap, scoreCy);
  scoreOpp.position.set(colX + colGap, scoreCy);
  colon.position.set(colX, scoreCy - 4);
  const nameStyle = { fontFamily: UI_FONT, fontSize: 12, fontWeight: '600' as const, letterSpacing: 1, fill: P.textDim };
  const nameYou = new Text({ text: o.names[0].toUpperCase(), style: nameStyle });
  const nameOpp = new Text({ text: o.names[1].toUpperCase(), style: nameStyle });
  nameYou.anchor.set(0.5, 0);
  nameOpp.anchor.set(0.5, 0);
  nameYou.position.set(colX - colGap, scoreCy + 36);
  nameOpp.position.set(colX + colGap, scoreCy + 36);
  y = scoreCy + 36 + 22;

  // Корона над счётом победителя.
  const crown = new Graphics();
  if (crownSide !== null) {
    const cx = colX + (crownSide === 0 ? -colGap : colGap);
    const cy = scoreCy - 27 - 14;
    crown
      .poly([-13, 7, -15, -7, -7, -1, 0, -9, 7, -1, 15, -7, 13, 7])
      .fill({ color: P.gold })
      .roundRect(-13, 8, 26, 3.5, 1.5)
      .fill({ color: shade(P.gold, -0.2) });
    crown.position.set(cx, cy);
  }

  // Таблица итогов: подпись по центру, значения под колонками счёта.
  const statRows: { label: Text; left: Text; right: Text }[] = [];
  if (o.stats !== undefined && o.height >= 520) {
    y += 2;
    const rows: [string, string, string][] = [
      ['СЛОВ', String(o.stats.words[0]), String(o.stats.words[1])],
      ['ЛУЧШЕЕ', o.stats.bestWords[0].toUpperCase() || '—', o.stats.bestWords[1].toUpperCase() || '—'],
    ];
    for (const [lab, a, b] of rows) {
      const mk = (text: string, fill: number, size: number): Text => new Text({ text, style: { fontFamily: UI_FONT, fontSize: size, fontWeight: '600', letterSpacing: size < 12 ? 2 : 0.5, fill } });
      const label = mk(lab, P.textDim, 10);
      const left = mk(a, P.text, 14);
      const right = mk(b, P.text, 14);
      for (const t of [label, left, right]) t.anchor.set(0.5, 0.5);
      for (const t of [left, right]) if (t.width > 110) t.scale.set(110 / t.width);
      label.position.set(colX, y + 11);
      left.position.set(colX - colGap, y + 11);
      right.position.set(colX + colGap, y + 11);
      statRows.push({ label, left, right });
      y += 24;
    }
    y += 4;
  }

  // Лучшее слово.
  const bestBox = new Container();
  const tiles: Container[] = [];
  let bestLabel: Text | null = null;
  if (o.best !== null && o.best.word !== '') {
    y += 10;
    bestLabel = new Text({
      text: 'ЛУЧШЕЕ СЛОВО  ·  +' + o.best.points,
      style: { fontFamily: UI_FONT, fontSize: 11, fontWeight: '600', letterSpacing: 2, fill: P.textDim },
    });
    bestLabel.anchor.set(0.5, 0);
    bestLabel.position.set(cardW / 2, y);
    y += 22;
    const word = [...o.best.word.toUpperCase()].slice(0, 12);
    const size = Math.max(22, Math.min(38, Math.floor((inner - (word.length - 1) * 5) / word.length)));
    const rowW = word.length * size + (word.length - 1) * 5;
    word.forEach((ch, i) => {
      const tile = new Container();
      tile.addChild(
        new Graphics()
          .roundRect(-size / 2, -size / 2 + size * 0.12, size, size * 0.88, 4)
          .fill({ color: shade(P.tileEdge, -0.1) })
          .roundRect(-size / 2, -size / 2, size, size * 0.88, 4)
          .fill({ color: P.cell }),
      );
      const t = new Text({ text: ch, style: { fontFamily: LETTER_FONT, fontWeight: '700', fontSize: Math.round(size * 0.58), fill: P.letterText } });
      t.anchor.set(0.5);
      t.y = -size * 0.04;
      tile.addChild(t);
      tile.position.set(-rowW / 2 + size / 2 + i * (size + 5), size / 2);
      tiles.push(tile);
      bestBox.addChild(tile);
    });
    bestBox.position.set(cardW / 2, y);
    y += size + 14;
  }

  let ratingText: Text | null = null;
  const ratingTarget = o.rating ?? null;
  if (ratingTarget !== null) {
    ratingText = new Text({
      text: 'Рейтинг 0',
      style: { fontFamily: UI_FONT, fontSize: 18, fontWeight: '700', fill: ratingTarget > 0 ? P.success : ratingTarget < 0 ? P.danger : P.textDim },
    });
    ratingText.anchor.set(0.5, 0);
    ratingText.position.set(cardW / 2, y + 2);
    y += 2 + 26;
  }

  let noteText: Text | null = null;
  if (o.note !== '') {
    noteText = new Text({
      text: o.note,
      style: { fontFamily: UI_FONT, fontSize: 14, fill: P.textDim, align: 'center', wordWrap: true, wordWrapWidth: inner, lineHeight: 20 },
    });
    noteText.anchor.set(0.5, 0);
    noteText.position.set(cardW / 2, y + 4);
    y += 4 + noteText.height + 12;
  }

  y += 10;
  const buttonsBox = new Container();
  let by = 0;
  for (const b of o.buttons) {
    const btn = new Button({
      caption: b.caption,
      sfx: b.sfx,
      width: inner,
      height: 48,
      fontSize: 19,
      ...(b.primary ? {} : { color: P.panel }),
      onTap: b.onTap,
    });
    btn.position.set(0, by);
    buttonsBox.addChild(btn);
    by += 56;
  }
  buttonsBox.position.set(pad, y);
  y += by + pad - 8;
  const cardH = y;

  const maxH = o.height - o.topInset - 24;
  const card = new Container();
  const shadow = new Graphics();
  for (let i = 3; i >= 1; i--) {
    shadow.roundRect(-i * 4, i * 3, cardW + i * 8, cardH + i * 4, 22 + i * 2).fill({ color: 0x000000, alpha: 0.12 });
  }
  const panel = new Graphics()
    .roundRect(0, 0, cardW, cardH, 20)
    .fill({ color: P.panel })
    .stroke({ width: 1.5, color: P.panelBorder })
    .roundRect(18, 1.5, cardW - 36, 1.5, 0.75)
    .fill({ color: 0xffffff, alpha: 0.1 });
  card.addChild(shadow, panel, eyebrow, titleBox, rule, scoreYou, scoreOpp, colon, nameYou, nameOpp);
  if (bestLabel !== null) card.addChild(bestLabel);
  card.addChild(crown);
  for (const r of statRows) card.addChild(r.label, r.left, r.right);
  card.addChild(bestBox);
  if (ratingText !== null) card.addChild(ratingText);
  if (noteText !== null) card.addChild(noteText);
  card.addChild(buttonsBox);
  const scale = Math.min(1, maxH / cardH);
  card.pivot.set(cardW / 2, cardH / 2);
  const homeX = o.width / 2;
  const homeY = Math.max(o.topInset + (cardH * scale) / 2 + 12, o.height / 2);
  card.position.set(homeX, homeY);
  root.addChild(card);

  // ---- анимация ----
  const drawRule = (k: number): void => {
    rule.clear();
    if (k <= 0) return;
    const w = ruleW * k;
    rule
      .roundRect(cardW / 2 - w / 2, ruleY, w, 2, 1)
      .fill({ color: win ? P.gold : P.panelBorder, alpha: win ? 0.9 : 0.8 });
  };
  const n = letters.length;
  const lettersEnd = 0.3 + n * 0.06 + 0.35;
  const countStart = lettersEnd - 0.1;
  const apply = (t: number): void => {
    const c = easeOut(seg(t, 0, 0.4));
    root.alpha = 1;
    dim.alpha = easeOut(seg(t, 0, 0.3));
    card.alpha = c;
    card.scale.set(scale * (0.965 + 0.035 * c));
    card.position.set(homeX, homeY + (1 - c) * 22);
    eyebrow.alpha = easeOut(seg(t, 0.15, 0.4));
    // Блик: полоса света пробегает по буквам слева направо.
    const shineT = seg(t, lettersEnd, 0.9);
    const bandX = -inner / 2 - 40 + (inner + 80) * shineT;
    letters.forEach((l, i) => {
      const k = easeOut(seg(t, 0.3 + i * 0.06, 0.35));
      l.t.alpha = k;
      l.t.position.set(l.x, (1 - k) * 14);
      const bump = shineT > 0 && shineT < 1 ? Math.max(0, 1 - Math.abs(l.x - bandX) / 46) : 0;
      l.t.tint = mix(titleBase, shineColor, bump * 0.85);
    });
    drawRule(easeOut(seg(t, lettersEnd - 0.2, 0.5)));
    const sk = easeOut(seg(t, countStart, 0.9));
    const shown = (v: number): string => String(Math.round(v * sk));
    scoreYou.text = shown(o.scores[0]);
    scoreOpp.text = shown(o.scores[1]);
    const sa = easeOut(seg(t, countStart - 0.1, 0.35));
    for (const e of [scoreYou, scoreOpp, colon, nameYou, nameOpp]) {
      e.alpha = sa;
    }
    const ck = easeOut(seg(t, countStart + 0.85, 0.35));
    crown.alpha = ck;
    crown.scale.set(0.6 + 0.4 * ck);
    statRows.forEach((r, i) => {
      const k = easeOut(seg(t, countStart + 0.6 + i * 0.12, 0.35));
      r.label.alpha = k;
      r.left.alpha = k;
      r.right.alpha = k;
    });
    if (ratingText !== null && ratingTarget !== null) {
      const rk = easeOut(seg(t, countStart + 1.0, 0.9));
      const v = Math.round(ratingTarget * rk);
      ratingText.text = 'Рейтинг ' + (v > 0 ? '+' : '') + v;
      ratingText.alpha = easeOut(seg(t, countStart + 1.0, 0.3));
    }
    if (bestLabel !== null) bestLabel.alpha = easeOut(seg(t, countStart + 0.7, 0.4));
    tiles.forEach((tile, i) => {
      const k = easeOut(seg(t, countStart + 0.8 + i * 0.07, 0.3));
      tile.alpha = k;
      tile.scale.set(1, Math.max(0.001, k));
    });
    if (noteText !== null) noteText.alpha = easeOut(seg(t, countStart + 0.9, 0.4));
    buttonsBox.alpha = easeOut(seg(t, countStart + 0.3, 0.4));
  };
  if (reduce) {
    apply(99);
    return root;
  }
  apply(0);
  let clock = 0;
  const step = (tk: Ticker): void => {
    if (root.destroyed) {
      o.ticker.remove(step);
      return;
    }
    clock += Math.min(0.05, tk.deltaMS / 1000);
    apply(clock);
    if (clock > lettersEnd + 4) {
      apply(99);
      o.ticker.remove(step);
    }
  };
  o.ticker.add(step);
  return root;
}
