// Съёмка экранов: ночь/день × меню/партия × 2 вьюпорта (режим ?shots=1 есть только в dev).
// Запуск: NODE_ENV=development vite build + статический сервер на :8080; node scripts/shoot.mjs [outDir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const quick = process.env.SHOT_QUICK === '1';
const base = process.env.SHOT_URL ?? 'http://localhost:8080'; // сборка с NODE_ENV=development: в production режим съёмки вырезан
const scenes = [
  ['night', 'menu', 'idle'], ['day', 'menu', 'idle'],   ['night', 'game', 'idle'], ['night', 'game', 'cell'], ['night', 'game', 'word'], ['night', 'game', 'over'],
  ['day', 'game', 'idle'], ['day', 'game', 'cell'], ['day', 'game', 'word'],
];
const only = process.env.SHOT_ONLY;
const chosen = only ? scenes.filter((x) => x.join('-') === only) : scenes;
const viewports = {
  '390': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  '1280': { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  // Реальный телефон с панелями браузера: меню обязано помещаться (регресс «Столы под кнопками»).
  '390x700': { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, menuOnly: true },
  // Телефон в альбомной ориентации: меню, партия и итог.
  '844x390': { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, landscapeOnly: true },
  // Большой экран (окно Яндекс Игр на ПК) и ноутбук.
  '1650x1000': { viewport: { width: 1650, height: 1000 }, deviceScaleFactor: 1, landscapeOnly: true },
  '1300x800': { viewport: { width: 1300, height: 800 }, deviceScaleFactor: 1, landscapeOnly: true },
};
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const jobs = [];
for (const [vp, opts] of Object.entries(viewports)) {
  if (quick && vp !== '390') continue;
  const { menuOnly, landscapeOnly, ...ctxOpts } = opts;
  for (const [theme, screen, state] of chosen) {
    if (menuOnly && !(screen === 'menu' && theme === 'night')) continue;
    if (landscapeOnly && !(theme === 'night' && ((screen === 'menu') || (screen === 'game' && (state === 'idle' || state === 'over' || state === 'word'))))) continue;
    jobs.push({ vp, opts: ctxOpts, theme, screen, state });
  }
}
const contexts = new Map();
const ctxFor = async (vp, opts) => {
  if (!contexts.has(vp)) contexts.set(vp, await browser.newContext({ ...opts, reducedMotion: 'reduce' }));
  return contexts.get(vp);
};
const CONCURRENCY = Number(process.env.SHOT_CONCURRENCY ?? 1);
const run = async ({ vp, opts, theme, screen, state }) => {
  const page = await (await ctxFor(vp, opts)).newPage();
  page.on('pageerror', (e) => { failed++; console.error('pageerror', theme, screen, state, e.message); });
  const url = `${base}/?shots=1&theme=${theme}&screen=${screen}&state=${state}&seed=20260101`;
  await page.goto(url);
  try {
    await page.waitForFunction('window.__shotReady === true', null, { timeout: 120000 });
  } catch {
    failed++;
    console.error('не дождались __shotReady', url);
  }
  await page.screenshot({ timeout: 90000, path: `${out}/${theme}-${screen}-${state}-${vp}.png` });
  await page.close();
};
const queue = [...jobs];
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  for (let j = queue.shift(); j !== undefined; j = queue.shift()) {
    try {
      await run(j);
    } catch (e) {
      console.error('повтор после сбоя', j.theme, j.screen, j.state, String(e).slice(0, 120));
      await run(j);
    }
  }
}));
await browser.close();
if (failed > 0) process.exit(1);
