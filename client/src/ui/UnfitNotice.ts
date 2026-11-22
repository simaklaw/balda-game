import { Container, Graphics, Text } from 'pixi.js';
import { FONT_FAMILY, palette } from '../theme';
import { Button } from './Button';
import { unfitMessage } from './layout';

/**
 * Честная подсказка вместо обрезанного интерфейса: если поле или клавиатура
 * не помещаются, партия не играется — предлагаем повернуть устройство или выйти.
 */
export class UnfitNotice extends Container {
  private readonly dim = new Graphics();
  private readonly text: Text;
  private readonly button: Button;

  constructor(onMenu: () => void) {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.text = new Text({
      text: '',
      style: {
        fontFamily: FONT_FAMILY,
        fontSize: 18,
        fill: palette().text,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 280,
      },
    });
    this.text.anchor.set(0.5);
    this.button = new Button({ caption: 'В меню', width: 160, height: 44, fontSize: 17, sfx: 'back', onTap: onMenu });
    this.addChild(this.dim, this.text, this.button);
  }

  update(width: number, height: number, reason: 'board-too-tall' | 'board-too-wide' | null): void {
    this.visible = reason !== null;
    if (reason === null) return;
    this.dim.clear().rect(0, 0, width, height).fill({ color: palette().bg, alpha: 0.96 });
    this.text.style.wordWrapWidth = Math.max(160, Math.min(360, width - 48));
    this.text.style.fill = palette().text;
    this.text.text = unfitMessage(reason);
    this.text.position.set(width / 2, height / 2 - 26);
    this.button.position.set((width - 160) / 2, height / 2 + this.text.height / 2 + 4);
  }
}
