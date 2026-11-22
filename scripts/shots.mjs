import { chromium } from 'playwright';
const url = 'http://localhost:8080/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [w, h, n] of [[640, 360, 5], [667, 375, 5], [736, 414, 5], [568, 340, 5], [640, 360, 7]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(url);
  await p.waitForTimeout(10000);
  if (n === 7) {
    for (let y = 40; y < h; y += 8) { await p.mouse.click(w * 0.76, y); await p.waitForTimeout(80); }
  }
  for (let y = h - 14; y > 30; y -= 8) {
    await p.mouse.click(w * 0.76, y);
    await p.waitForTimeout(400);
    if (await p.evaluate(() => !!window.__scene)) break;
  }
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const s = window.__scene; if (!s) return; s.selection.tapCell(1, 2); s.keyboard.visible = s.selection.snapshot.phase === 'choosingLetter'; s.refresh(); });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `shots/k-${w}x${h}-${n}.png` });
  await ctx.close();
}
await browser.close();
