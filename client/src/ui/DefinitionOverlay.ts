import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import type { Application } from 'pixi.js';
import type { MoveHistoryEntry } from '@balda/shared';
import { lookupWordDetailed } from '../dict/definitions';
import { Button } from './Button';
import { safeInsets } from './safeArea';
import { UI_FONT, palette } from '../theme';

/** Толкование слова из локального словаря или Wiktionary в модальной панели поверх parent. */
export function showDefinitionOverlay(app: Application, parent: Container, word: string): void {
  const insets = safeInsets();
  const width = app.screen.width;
  const height = app.screen.height;
  const overlay = new Container();
  overlay.label = 'overlay';
  overlay.eventMode = 'static';
  overlay.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.85 }));
  const panelWidth = Math.min(360, width - 40);
  const panelX = Math.floor((width - panelWidth) / 2);
  const maxPanelHeight = height - insets.top - 96;
  const panel = new Graphics();
  overlay.addChild(panel);
  const title = new Text({
    text: word.toUpperCase(),
    style: { fontFamily: UI_FONT, fontSize: 24, fill: palette().text },
  });
  title.anchor.set(0.5);
  overlay.addChild(title);

  // Текст толкования в окне с прокруткой: тянуть пальцем / колесо мыши.
  const viewport = new Container();
  viewport.eventMode = 'static';
  const viewMask = new Graphics();
  const content = new Container();
  const body = new Text({
    text: '',
    style: {
      fontFamily: UI_FONT,
      fontSize: 15,
      fill: palette().text,
      wordWrap: true,
      wordWrapWidth: panelWidth - 52,
      lineHeight: 21,
    },
  });
  content.addChild(body);
  viewport.addChild(content);
  viewport.addChild(viewMask);
  content.mask = viewMask;
  const bar = new Graphics();
  viewport.addChild(bar);
  overlay.addChild(viewport);

  const btnClose = new Button({
    caption: 'Закрыть',
    sfx: 'back',
    width: panelWidth - 30,
    height: 44,
    color: palette().panel,
    onTap: () => {
      parent.removeChild(overlay);
      overlay.destroy({ children: true });
    },
  });
  overlay.addChild(btnClose);
  parent.addChild(overlay);

  let viewH = 0;
  let scrollY = 0;
  const maxScroll = (): number => Math.max(0, Math.ceil(body.height) - viewH);
  const applyScroll = (): void => {
    scrollY = Math.min(maxScroll(), Math.max(0, scrollY));
    content.y = -scrollY;
    bar.clear();
    const total = Math.ceil(body.height);
    if (total > viewH && viewH > 0) {
      const h = Math.max(24, (viewH * viewH) / total);
      const y = (scrollY / (total - viewH)) * (viewH - h);
      bar.roundRect(panelWidth - 40, y, 3, h, 1.5).fill({ color: palette().textDim, alpha: 0.7 });
    }
  };
  let dragY: number | null = null;
  viewport.on('pointerdown', (e) => {
    dragY = e.global.y;
  });
  viewport.on('globalpointermove', (e) => {
    if (dragY === null) return;
    scrollY -= e.global.y - dragY;
    dragY = e.global.y;
    applyScroll();
  });
  const endDrag = (): void => {
    dragY = null;
  };
  viewport.on('pointerup', endDrag);
  viewport.on('pointerupoutside', endDrag);
  viewport.on('wheel', (e) => {
    scrollY += e.deltaY;
    applyScroll();
  });

  const render = (text: string): void => {
    if (body.destroyed) return;
    body.text = text;
    const need = Math.min(Math.max(240, 72 + Math.ceil(body.height) + 76), maxPanelHeight);
    const panelY = Math.max(48 + insets.top, Math.floor((height - need) / 2));
    panel.clear();
    panel
      .roundRect(panelX, panelY, panelWidth, need, 16)
      .fill({ color: palette().panel })
      .stroke({ width: 2, color: palette().panelBorder });
    title.position.set(width / 2, panelY + 40);
    viewH = need - 72 - 66;
    viewport.position.set(panelX + 20, panelY + 72);
    viewport.hitArea = new Rectangle(0, 0, panelWidth - 40, viewH);
    viewMask.clear();
    viewMask.rect(0, 0, panelWidth - 40, viewH).fill({ color: 0xffffff });
    body.position.set(0, 0);
    scrollY = 0;
    applyScroll();
    btnClose.position.set(panelX + 15, panelY + need - 56);
  };
  render('Ищем локальное толкование…');
  void lookupWordDetailed(word)
    .then(({ definition, offline }) => {
      if (body.destroyed) return;
      if (definition === null) {
        render(
          offline
            ? 'Не удалось загрузить толкование.\nПроверьте подключение и откройте слово ещё раз.'
            : 'В словарях этого слова нет.',
        );
        return;
      }
      render(definition.definitions.map((item, index) => index + 1 + '. ' + item).join('\n'));
    })
    .catch(() => {
      if (!body.destroyed) render('Не удалось загрузить толкование.\nПроверьте подключение и попробуйте ещё раз.');
    });
}

/**
 * Список сыгранных слов (последние ходы); нажатие на слово открывает его толкование.
 * names — подписи игроков по индексу. onClose вызывается после закрытия панели.
 */
export function showWordsOverlay(
  app: Application,
  parent: Container,
  history: readonly MoveHistoryEntry[],
  names: readonly [string, string],
  onClose: () => void,
): void {
  const insets = safeInsets();
  const width = app.screen.width;
  const height = app.screen.height;
  const lineHeight = 42;
  const maxVisible = Math.max(1, Math.floor((height - 300) / lineHeight));
  const visible = history.slice(-maxVisible);
  const overlay = new Container();
  overlay.label = 'overlay';
  overlay.eventMode = 'static';
  overlay.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.75 }));
  const panelWidth = Math.min(340, width - 40);
  const panelHeight = Math.min(height - 80, 120 + visible.length * lineHeight + 64);
  const panelX = Math.floor((width - panelWidth) / 2);
  const panelY = Math.max(48 + insets.top, Math.floor((height - panelHeight) / 2));
  overlay.addChild(
    new Graphics()
      .roundRect(panelX, panelY, panelWidth, panelHeight, 16)
      .fill({ color: palette().panel })
      .stroke({ width: 2, color: palette().panelBorder }),
  );
  const title = new Text({
    text: 'Слова партии',
    style: { fontFamily: UI_FONT, fontSize: 20, fill: palette().text },
  });
  title.anchor.set(0.5);
  title.position.set(width / 2, panelY + 32);
  overlay.addChild(title);
  const firstIndex = history.length - visible.length;
  visible.forEach((entry, i) => {
    const rowY = panelY + 60 + i * lineHeight;
    const line = new Text({
      text: firstIndex + i + 1 + '. ' + names[entry.player === 0 ? 0 : 1] + ': ' + entry.word.toUpperCase() + ' (+' + entry.points + ')',
      style: {
        fontFamily: UI_FONT,
        fontSize: 14,
        fill: palette().text,
        wordWrap: true,
        wordWrapWidth: panelWidth - 88,
      },
    });
    line.anchor.set(0, 0.5);
    line.position.set(panelX + 18, rowY + lineHeight / 2);
    line.eventMode = 'static';
    line.cursor = 'pointer';
    line.on('pointertap', () => showDefinitionOverlay(app, parent, entry.word));
    overlay.addChild(line);
    const definitionButton = new Button({
      caption: '?',
      sfx: 'none',
      width: 40,
      height: 40,
      fontSize: 17,
      color: palette().accent,
      onTap: () => showDefinitionOverlay(app, parent, entry.word),
    });
    definitionButton.position.set(panelX + panelWidth - 55, rowY + 1);
    overlay.addChild(definitionButton);
  });
  const hint = new Text({
    text: visible.length === 0 ? 'Ходов ещё не было' : 'Нажмите «?» у слова, чтобы открыть толкование',
    style: { fontFamily: UI_FONT, fontSize: 12, fill: palette().textDim },
  });
  hint.anchor.set(0.5);
  hint.position.set(width / 2, panelY + panelHeight - 78);
  overlay.addChild(hint);
  const btnClose = new Button({
    caption: 'Закрыть',
    sfx: 'back',
    width: panelWidth - 30,
    height: 46,
    color: palette().panel,
    onTap: () => {
      parent.removeChild(overlay);
      overlay.destroy({ children: true });
      onClose();
    },
  });
  btnClose.position.set(panelX + 15, panelY + panelHeight - 60);
  overlay.addChild(btnClose);
  parent.addChild(overlay);
}
