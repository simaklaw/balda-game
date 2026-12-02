import { Application, Container, Graphics, Text } from 'pixi.js';
import { safeInsets } from './safeArea';
import { Button } from './Button';
import { UI_FONT, LETTER_FONT, palette, setTheme, shade, themeKind } from '../theme';
import { sound } from '../audio/Sound';

export interface MenuSceneCallbacks {
  /** Партия с другом по коду (основной сценарий). */
  onFriend: () => void;
  /** Быстрая игра через сервер: подбор соперника, комнаты. */
  onQuick: () => void;
  onThemeChange: () => void;
}

const RULES_TEXT =
  '1. Игра на двоих: ходите по очереди. В начале на поле стоит слово.\n' +
  '2. Коснитесь пустой клетки рядом с буквами и выберите букву.\n' +
  '3. Составьте слово из соседних букв — цепочка должна проходить через новую букву.\n' +
  '4. Нажмите OK. Очки равны длине слова.\n' +
  '5. Только нарицательные существительные в единственном числе: от 3 букв. Повторять слова нельзя.\n' +
  '6. Три пропуска подряд завершают партию. Просрочка хода — поражение.';

/** Заголовок, набранный пятью литерами: каждая слегка скошена, как набрана вручную. */
class TitleSorts extends Container {
  private readonly word: string;
  private size_ = 0;

  constructor(word: string) {
    super();
    this.word = word;
  }

  setSize(size: number): void {
    if (size === this.size_) return;
    this.size_ = size;
    for (const child of [...this.children]) child.destroy({ children: true });
    const side = Math.round(size * 0.98);
    const gap = Math.max(4, Math.round(size * 0.08));
    const lip = Math.max(3, Math.round(side * 0.1));
    const total = this.word.length * side + (this.word.length - 1) * gap;
    const tilts = [-0.035, 0.025, -0.015, 0.03, -0.025];
    [...this.word].forEach((ch, i) => {
      const tile = new Container();
      const g = new Graphics();
      g.roundRect(-side / 2 - 1, -side / 2 + lip + 4, side + 2, side - lip, 4).fill({ color: 0x000000, alpha: 0.3 });
      g.roundRect(-side / 2, -side / 2 + lip, side, side - lip, 3).fill({ color: palette().tileEdge });
      g.roundRect(-side / 2, -side / 2, side, side - lip, 3).fill({ color: palette().cell });
      g.roundRect(-side / 2 + 4, -side / 2 + 4, side - 8, side - lip - 8, 1.5).stroke({ width: 1, color: palette().tileEdge, alpha: 0.55 });
      g.rect(-side / 2 + 4, -side / 2 + 4, 5, 5).fill({ color: palette().player });
      const t = new Text({
        text: ch,
        style: { fontFamily: LETTER_FONT, fontSize: Math.round(side * 0.62), fontWeight: '700', fill: i === 4 ? shade(palette().accent, -0.1) : palette().letterText },
      });
      t.anchor.set(0.5);
      t.position.set(0, -lip / 2);
      tile.addChild(g, t);
      tile.position.set(-total / 2 + side / 2 + i * (side + gap), 0);
      tile.rotation = tilts[i % tilts.length]!;
      this.addChild(tile);
    });
  }
}

export class MenuScene {
  readonly view = new Container();
  private readonly app: Application;
  private readonly callbacks: MenuSceneCallbacks;
  private readonly title: TitleSorts;
  private readonly subtitle: Text;
  private readonly footer: Text;
  private readonly btnFriend: Button;
  private readonly btnQuick: Button;
  private readonly btnRules: Button;
  private readonly btnSound: Button;
  private readonly btnTheme: Button;

  constructor(app: Application, callbacks: MenuSceneCallbacks, dictInfo = '') {
    this.app = app;
    this.callbacks = callbacks;
    this.title = new TitleSorts('БАЛДА');
    this.subtitle = new Text({
      text: 'словесная игра для двоих',
      style: { fontFamily: UI_FONT, fontSize: 18, letterSpacing: 1, fill: palette().textDim },
    });
    this.subtitle.anchor.set(0.5);
    this.footer = new Text({ text: dictInfo, style: { fontFamily: UI_FONT, fontSize: 13, fill: palette().textDim } });
    this.footer.anchor.set(0.5, 1);
    this.view.addChild(this.title, this.subtitle, this.footer);

    this.btnFriend = new Button({
      caption: 'Игра с другом',
      sfx: 'play',
      icon: 'play',
      width: 300,
      height: 60,
      fontSize: 22,
      onTap: () => setTimeout(() => this.callbacks.onFriend(), 0),
    });
    this.btnQuick = new Button({
      caption: 'Быстрая игра',
      sfx: 'open',
      icon: 'globe',
      width: 300,
      height: 52,
      color: palette().panel,
      fontSize: 18,
      onTap: () => setTimeout(() => this.callbacks.onQuick(), 0),
    });
    this.btnRules = new Button({
      caption: 'Правила',
      sfx: 'open',
      icon: 'book_open',
      width: 96,
      height: 44,
      color: palette().panel,
      fontSize: 13,
      onTap: () => this.showRules(),
    });
    this.btnSound = new Button({
      caption: 'Звук',
      icon: sound.enabled ? 'volume_2' : 'volume_x',
      width: 96,
      height: 44,
      color: palette().panel,
      fontSize: 13,
      sfx: 'none',
      onTap: () => {
        sound.setEnabled(!sound.enabled);
        this.btnSound.setIcon(sound.enabled ? 'volume_2' : 'volume_x');
        if (sound.enabled) sound.play('toggle', 1);
      },
    });
    this.btnTheme = new Button({
      caption: 'Тема',
      icon: themeKind() === 'dark' ? 'moon' : 'sun',
      width: 96,
      height: 44,
      color: palette().panel,
      fontSize: 13,
      sfx: 'none',
      onTap: () => {
        const next = themeKind() === 'dark' ? 'light' : 'dark';
        sound.play('toggle', next === 'light' ? 1 : 0);
        setTheme(next);
        try {
          localStorage.setItem('balda.theme', next);
        } catch {
          /* приватный режим — не сохраняем */
        }
        setTimeout(() => this.callbacks.onThemeChange(), 0);
      },
    });
    this.view.addChild(this.btnFriend, this.btnQuick, this.btnRules, this.btnSound, this.btnTheme);

    window.addEventListener('resize', this.onResize);
    this.layout();
  }

  private readonly onResize = (): void => {
    this.layout();
  };

  /** Панель с правилами игры. */
  private showRules(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const overlay = new Container();
    overlay.eventMode = 'static';
    overlay.addChild(new Graphics().rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.75 }));
    const panelWidth = Math.min(380, width - 32);
    const panelX = Math.floor((width - panelWidth) / 2);
    const body = new Text({
      text: RULES_TEXT,
      style: { fontFamily: UI_FONT, fontSize: 14, fill: palette().text, wordWrap: true, wordWrapWidth: panelWidth - 44, lineHeight: 20 },
    });
    const panelHeight = Math.min(height - insets.top - insets.bottom - 16, 62 + Math.ceil(body.height) + 66);
    const panelY = Math.max(insets.top + 8, Math.floor((height - panelHeight) / 2));
    const panel = new Graphics()
      .roundRect(panelX, panelY, panelWidth, panelHeight, 16)
      .fill({ color: palette().panel })
      .stroke({ width: 2, color: palette().panelBorder });
    const title = new Text({ text: 'Как играть', style: { fontFamily: UI_FONT, fontSize: 22, fill: palette().text } });
    title.anchor.set(0.5);
    title.position.set(width / 2, panelY + 32);
    body.position.set(panelX + 22, panelY + 62);
    const btnClose = new Button({
      caption: 'Понятно',
      sfx: 'back',
      width: panelWidth - 44,
      height: 46,
      color: palette().accent,
      onTap: () => {
        this.view.removeChild(overlay);
        overlay.destroy({ children: true });
      },
    });
    btnClose.position.set(panelX + 22, panelY + panelHeight - 58);
    overlay.addChild(panel, title, body, btnClose);
    this.view.addChild(overlay);
  }

  private layout(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const left = insets.left;
    const right = width - insets.right;
    const availH = Math.max(200, height - insets.top - insets.bottom);
    this.footer.position.set((left + right) / 2, height - insets.bottom - 8);
    const landscape = width > height * 1.1;
    const s = Math.min(1, Math.max(0.55, availH / 720));
    const bigH = Math.max(48, Math.round(60 * s));
    const midH = Math.max(44, Math.round(52 * s));
    const smallH = Math.max(40, Math.round(44 * s));
    const gap = Math.round(12 * s);
    if (landscape) {
      const colW = Math.min(340, Math.floor((right - left - 48) / 2));
      const titleFont = Math.max(34, Math.min(64, Math.floor(availH * 0.17)));
      const leftCx = left + 24 + Math.floor((right - left - 48) / 4);
      const rightCx = right - 24 - Math.floor((right - left - 48) / 4);
      this.title.setSize(titleFont);
      const leftH = titleFont + 14 + 24;
      const ly = insets.top + Math.max(8, Math.floor((availH - leftH) / 2));
      this.title.position.set(leftCx, ly + titleFont / 2);
      this.subtitle.visible = availH >= 260;
      this.subtitle.position.set(leftCx, ly + titleFont + 22);
      this.placeButtons(rightCx, colW, bigH, midH, smallH, gap, insets.top + availH / 2);
      this.footer.visible = availH >= 300;
      return;
    }
    const cx = (left + right) / 2;
    const colW = Math.min(320, right - left - 48);
    const titleFont = Math.max(30, Math.min(60, Math.floor(colW / 5.4), Math.floor(availH * 0.11)));
    this.title.setSize(titleFont);
    const blockH = bigH + gap + midH + gap + smallH;
    const total = titleFont + 40 + blockH;
    const top = insets.top + Math.max(12, Math.floor((availH - total) / 2.1));
    this.title.position.set(cx, top + titleFont / 2);
    this.subtitle.visible = true;
    this.subtitle.position.set(cx, top + titleFont + 22);
    this.footer.visible = true;
    this.placeButtons(cx, colW, bigH, midH, smallH, gap, top + titleFont + 60 + blockH / 2);
  }

  /** Три кнопки по центру колонки: главная, быстрая игра и ряд «Правила · Звук · Тема». */
  private placeButtons(cx: number, colW: number, bigH: number, midH: number, smallH: number, gap: number, centerY: number): void {
    const total = bigH + gap + midH + gap + smallH;
    let y = Math.round(centerY - total / 2);
    const x0 = Math.round(cx - colW / 2);
    this.btnFriend.setWidth(colW);
    this.btnFriend.setHeight(bigH);
    this.btnFriend.position.set(x0, y);
    y += bigH + gap;
    this.btnQuick.setWidth(colW);
    this.btnQuick.setHeight(midH);
    this.btnQuick.position.set(x0, y);
    y += midH + gap;
    const rowGap = Math.min(gap, 8);
    const w = Math.floor((colW - rowGap * 2) / 3);
    [this.btnRules, this.btnSound, this.btnTheme].forEach((b, i) => {
      b.setWidth(w);
      b.setHeight(smallH);
      b.position.set(x0 + i * (w + rowGap), y);
    });
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
    this.view.destroy({ children: true });
  }
}
