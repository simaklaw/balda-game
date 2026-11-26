// Сравнимая съёмка вариантов акцента: 5 вариантов × ночь/день × меню/партия × 2 вьюпорта.
// Запуск: сервер на :8080 отдаёт client/dist; node scripts/shoot.mjs [outDir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const quick = process.env.SHOT_QUICK === '1';
const variants = process.env.SHOT_VARIANTS ? process.env.SHOT_VARIANTS.split(',') : quick ? ['A'] : ['A', 'B', 'C', 'D', 'E'];
const scenes = [
  ['night', 'menu', 'idle'], ['day', 'menu', 'idle'],
  ['night', 'game', 'idle'], ['night', 'game', 'cell'], ['night', 'game', 'word'], ['night', 'game', 'over'],
  ['day', 'game', 'idle'], ['day', 'game', 'cell'], ['day', 'game', 'word'],
];
const only = process.env.SHOT_ONLY;
const chosen = only ? scenes.filter((x) => x.join('-') === only) : scenes;
const viewports = {
  '390': { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  '1280': { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
};
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const jobs = [];
for (const [vp, opts] of Object.entries(viewports)) {
  if (quick && vp !== '390') continue;
  for (const v of variants) for (const [theme, screen, state] of chosen) jobs.push({ vp, opts, v, theme, screen, state });
}
const contexts = new Map();
const ctxFor = async (vp, opts) => {
  if (!contexts.has(vp)) contexts.set(vp, await browser.newContext({ ...opts, reducedMotion: 'reduce' }));
  return contexts.get(vp);
};
const CONCURRENCY = Number(process.env.SHOT_CONCURRENCY ?? 1);
const run = async ({ vp, opts, v, theme, screen, state }) => {
  const page = await (await ctxFor(vp, opts)).newPage();
  page.on('pageerror', (e) => { failed++; console.error('pageerror', v, theme, screen, state, e.message); });
  const url = `http://localhost:8080/?shots=1&variant=${v}&theme=${theme}&screen=${screen}&state=${state}&seed=20260101`;
  await page.goto(url);
  try {
    await page.waitForFunction('window.__shotReady === true', null, { timeout: 120000 });
  } catch {
    failed++;
    console.error('не дождались __shotReady', url);
  }
  await page.screenshot({ timeout: 90000, path: `${out}/${v}-${theme}-${screen}-${state}-${vp}.png` });
  await page.close();
};
const queue = [...jobs];
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  for (let j = queue.shift(); j !== undefined; j = queue.shift()) {
    try {
      await run(j);
    } catch (e) {
      console.error('повтор после сбоя', j.v, j.theme, j.screen, j.state, String(e).slice(0, 120));
      await run(j);
    }
  }
}));
await browser.close();
if (failed > 0) process.exit(1);
