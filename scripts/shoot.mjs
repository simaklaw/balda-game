// Сравнимая съёмка вариантов акцента: 5 вариантов × ночь/день × меню/партия × 2 вьюпорта.
// Запуск: сервер на :8080 отдаёт client/dist; node scripts/shoot.mjs [outDir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots';
mkdirSync(out, { recursive: true });
const quick = process.env.SHOT_QUICK === '1';
const variants = quick ? ['A'] : ['A', 'B', 'C', 'D', 'E'];
const scenes = [
  ['night', 'menu', 'idle'], ['day', 'menu', 'idle'],
  ['night', 'game', 'idle'], ['night', 'game', 'cell'], ['night', 'game', 'word'], ['night', 'game', 'over'],
  ['day', 'game', 'idle'], ['day', 'game', 'cell'], ['day', 'game', 'word'],
];
const only = process.env.SHOT_ONLY;
const chosen = only ? scenes.filter((x) => x.join('-') === only) : scenes;
const viewports = {
  '390': { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  '1280': { width: 1280, height: 800, deviceScaleFactor: 1 },
};
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
for (const [vp, opts] of Object.entries(viewports)) {
  if (quick && vp !== '390') continue;
  const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce' });
  for (const v of variants) {
    for (const [theme, screen, state] of chosen) {
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('console', m.type(), m.text().slice(0, 300)); });
      page.on('pageerror', (e) => { failed++; console.error('pageerror', v, theme, screen, state, e.message); });
      const url = `http://localhost:8080/?shots=1&variant=${v}&theme=${theme}&screen=${screen}&state=${state}&seed=20260101`;
      await page.goto(url);
      try {
        await page.waitForFunction('window.__shotReady === true', null, { timeout: 15000 });
      } catch {
        failed++;
        console.error('не дождались __shotReady', url);
        console.error('состояние', await page.evaluate('document.title + " | canvas=" + document.querySelectorAll("canvas").length').catch((e) => 'busy: ' + e.message));
      }
      await page.screenshot({ timeout: 90000, path: `${out}/${v}-${theme}-${screen}-${state}-${vp}.png` });
      await page.close();
    }
  }
  await ctx.close();
}
await browser.close();
if (failed > 0) process.exit(1);
