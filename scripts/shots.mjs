import { chromium } from 'playwright';
const url = 'http://localhost:8080/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
for (const theme of ['dark', 'light']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript((t) => { try { localStorage.setItem('balda.theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(url);
  await p.waitForTimeout(10000);
  await p.screenshot({ path: `shots/d-${theme}-menu.png` });
  for (let y = 790; y > 100; y -= 10) {
    await p.mouse.click(195, y);
    await p.waitForTimeout(350);
    if (await p.evaluate(() => !!window.__scene)) break;
  }
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const s = window.__scene; if (!s) return; s.selection.tapCell(1, 2); s.keyboard.visible = s.selection.snapshot.phase === 'choosingLetter'; s.refresh(); });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `shots/d-${theme}-game.png` });
  await ctx.close();
}
await browser.close();
