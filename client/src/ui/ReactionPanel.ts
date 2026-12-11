import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import type { Application } from 'pixi.js';
import { REACTIONS } from '@balda/shared';
import { Button } from './Button';
import { UI_FONT, palette } from '../theme';

/** Панель быстрых реакций: готовые фразы, выбор закрывает панель. Метка 'overlay' — клавиши доске не мешают. */
export function showReactionPanel(app: Application, parent: Container, onPick: (id: number) => void): void {
  const width = app.screen.width;
  const height = app.screen.height;
  const overlay = new Container();
  overlay.label = 'overlay';
  overlay.eventMode = 'static';
  overlay.hitArea = new Rectangle(0, 0, width, height);
  const close = (): void => {
    if (overlay.destroyed) return;
    parent.removeChild(overlay);
    overlay.destroy({ children: true });
  };
  const dim = new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.6 });
  dim.eventMode = 'static';
  dim.on('pointertap', close);
  overlay.addChild(dim);

  const cols = width >= 420 ? 2 : 1;
  const rows = Math.ceil(REACTIONS.length / cols);
  const panelW = Math.min(360, width - 32);
  const btnH = height < 420 ? 40 : 48;
  const gap = 8;
  const pad = 16;
  const headH = 40;
  const panelH = headH + rows * btnH + (rows - 1) * gap + pad * 2;
  const x0 = Math.floor((width - panelW) / 2);
  const y0 = Math.max(8, Math.floor((height - panelH) / 2));
  const P = palette();
  overlay.addChild(
    new Graphics().roundRect(x0, y0, panelW, panelH, 16).fill({ color: P.panel }).stroke({ width: 2, color: P.panelBorder }),
  );
  const title = new Text({ text: 'Реакция', style: { fontFamily: UI_FONT, fontSize: 18, fontWeight: '600', fill: P.text } });
  title.anchor.set(0.5);
  title.position.set(width / 2, y0 + pad + 10);
  overlay.addChild(title);
  const bw = Math.floor((panelW - pad * 2 - gap * (cols - 1)) / cols);
  REACTIONS.forEach((text, i) => {
    const b = new Button({
      caption: text,
      shape: 'tile',
      sfx: 'tap',
      width: bw,
      height: btnH,
      color: P.panel,
      fontSize: 16,
      onTap: () => {
        close();
        onPick(i);
      },
    });
    b.position.set(x0 + pad + (i % cols) * (bw + gap), y0 + pad + headH + Math.floor(i / cols) * (btnH + gap));
    overlay.addChild(b);
  });
  parent.addChild(overlay);
}
