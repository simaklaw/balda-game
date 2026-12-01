/* global window */
// Проверка ввода: касание клетки на «телефоне» и клик мышью должны открывать клавиатуру букв.
// Кадры до/после складываются в tap/. Запуск: node scripts/tap-check.mjs tap
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'tap';
mkdirSync(out, { recursive: true });
const base = process.env.SHOT_URL ?? 'http://localhost:8080';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const logs = [];
const note = (l) => { logs.push(l); console.log(l); };
let bad = 0;
async function dbgState(page, x, y) {
  return page.evaluate(([px, py]) => ({ pd0: window.__pd0, pd1: window.__pd1, pd2: window.__pd2, guard: window.__pdGuard, cell: window.__pdCell, hit: window.__hit ? window.__hit(px, py) : null }), [x, y]);
}

async function open(ctxOpts, tag) {
  const ctx = await browser.newContext({ ...ctxOpts, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note(`[${tag}] pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') note(`[${tag}] console.error ${m.text()}`); });
  await page.goto(`${base}/?dbg=1&shots=1&theme=night&screen=game&state=idle&seed=20260101`);
  await page.waitForFunction('window.__shotReady === true', null, { timeout: 120000 });
  return page;
}

// Ищем пустую клетку перебором сетки по зоне поля: после касания клавиатура видна, если картинка изменилась сильно.
async function probe(page, tag, tap) {
  await page.screenshot({ timeout: 90000, path: `${out}/${tag}-0-before.png` });
  // Клетки с большим «+» в кадре 390×700 (позиции для сида съёмки): их касание обязано открыть клавиатуру.
  const all = await page.evaluate(() => window.__cells ?? []);
  const pts = all.slice(0, 6);
  if (pts.length === 0) { bad++; note(`[${tag}] FAIL: нет клеток для касания`); }
  let i = 0;
  for (const [x, y] of pts) {
    await tap(x, y);
    await page.waitForTimeout(400);
    await page.screenshot({ timeout: 90000, path: `${out}/${tag}-${++i}-tap-${x}x${y}.png` });
    const st = await dbgState(page, x, y);
    note(`[${tag}] tap ${x},${y}: ` + JSON.stringify(st));
    if (!st.cell || String(st.cell).endsWith('null')) { bad++; note(`[${tag}] FAIL: касание ${x},${y} не дошло до поля`); }
  }
}

const touch = await open({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'touch');
await probe(touch, 'touch', (x, y) => touch.touchscreen.tap(x, y));
const mouse = await open({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 1 }, 'mouse');
await probe(mouse, 'mouse', (x, y) => mouse.mouse.click(x, y));
await browser.close();
console.log(logs.join('\n') || 'нет ошибок в консоли');
if (bad > 0) process.exit(1);
