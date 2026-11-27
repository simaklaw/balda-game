import { Application, Container, Graphics, Text } from 'pixi.js';
import { questDone, questTitle } from '../economy/progress';
import type { LeagueInfo, Quest } from '../economy/progress';
import { DIFFICULTY_CAPTION, TABLES, fmt, lockReason, tablePayout } from '../economy/tables';
import type { Table } from '../economy/tables';
import { DISPLAY_FONT, UI_FONT, palette } from '../theme';
import { Button } from './Button';
import { safeInsets } from './safeArea';

export interface TablesInfo {
  elo: number;
  league: LeagueInfo;
  quest: Quest;
}

export interface TablesSceneCallbacks {
  onBack: () => void;
  onClaim: () => void;
  onPlay: (table: Table) => void;
}

/** Экран «Столы»: восемь строк по возрастанию ставки; стол задаёт сложность и размер поля. */
export class TablesScene {
  readonly view = new Container();
  private readonly title: Text;
  private readonly balance: Text;
  private readonly hint: Text;
  private readonly rows: Button[] = [];
  private readonly back: Button;
  private readonly league: Text;
  private readonly note = new Container();
  private readonly noteBg = new Graphics();
  private readonly noteTitle: Text;
  private readonly noteInfo: Text;
  private readonly claim: Button | null;

  constructor(
    private readonly app: Application,
    private readonly coins: number,
    private readonly info: TablesInfo,
    callbacks: TablesSceneCallbacks,
  ) {
    this.title = new Text({
      text: 'Столы',
      style: { fontFamily: DISPLAY_FONT, fontSize: 34, fontWeight: '700', fontStyle: 'italic', fill: palette().text },
    });
    this.title.anchor.set(0.5, 0);
    this.balance = new Text({
      text: 'Фишки: ' + fmt(coins),
      style: { fontFamily: UI_FONT, fontSize: 17, fontWeight: '600', fill: palette().text },
    });
    this.balance.anchor.set(0.5, 0);
    this.hint = new Text({
      text: 'Стол задаёт ставку, сложность и поле. Свободная игра без ставки — в меню.',
      style: { fontFamily: UI_FONT, fontSize: 13, fill: palette().textDim, align: 'center', wordWrap: true, wordWrapWidth: 320 },
    });
    this.hint.anchor.set(0.5, 0);
    this.league = new Text({
      text:
        info.league.name +
        ' · Эло ' +
        info.elo +
        (info.league.next !== null ? ' · до «' + info.league.next.name + '» ' + info.league.next.need : ''),
      style: { fontFamily: UI_FONT, fontSize: 13, fill: palette().textDim },
    });
    this.league.anchor.set(0.5, 0);
    // Записка задания дня: единственный жёлтый предмет на экране, с загнутым углом.
    this.noteTitle = new Text({ text: questTitle(info.quest), style: { fontFamily: UI_FONT, fontSize: 13, fontWeight: '700', fill: 0x2a2310 } });
    const progress = info.quest.claimed
      ? 'Награда получена'
      : info.quest.progress + ' из ' + info.quest.goal + ' · награда ' + fmt(info.quest.reward) + ' ф.';
    this.noteInfo = new Text({ text: progress, style: { fontFamily: UI_FONT, fontSize: 12, fill: 0x4a3f1e } });
    this.note.addChild(this.noteBg, this.noteTitle, this.noteInfo);
    this.note.rotation = (-0.5 * Math.PI) / 180;
    if (questDone(info.quest) && !info.quest.claimed) {
      this.claim = new Button({
        caption: 'Забрать',
        sfx: 'confirm',
        width: 84,
        height: 28,
        fontSize: 13,
        onTap: () => {
          setTimeout(() => callbacks.onClaim(), 0);
        },
      });
      this.note.addChild(this.claim);
    } else {
      this.claim = null;
    }
    this.view.addChild(this.title, this.balance, this.league, this.note, this.hint);

    for (const table of TABLES) {
      const reason = lockReason(table, coins);
      const line1 = 'Стол ' + table.id + ' · ставка ' + fmt(table.stake);
      const line2 =
        reason !== null
          ? reason
          : DIFFICULTY_CAPTION[table.difficulty] + ' · ' + table.boardSize + '×' + table.boardSize + ' · выигрыш ' + fmt(tablePayout(table));
      const row = new Button({
        caption: line1 + '\n' + line2,
        sfx: 'play',
        width: 300,
        height: 52,
        color: palette().panel,
        fontSize: 14,
        onTap: () => {
          setTimeout(() => callbacks.onPlay(table), 0);
        },
      });
      row.setEnabled(reason === null);
      this.rows.push(row);
      this.view.addChild(row);
    }

    this.back = new Button({
      caption: 'Меню',
      sfx: 'back',
      icon: 'undo_2',
      width: 160,
      height: 44,
      color: palette().panel,
      fontSize: 16,
      onTap: () => {
        setTimeout(() => callbacks.onBack(), 0);
      },
    });
    this.view.addChild(this.back);
    window.addEventListener('resize', this.onResize);
    this.layout();
  }

  private readonly onResize = (): void => {
    this.layout();
  };

  private layout(): void {
    const insets = safeInsets();
    const width = this.app.screen.width;
    const height = this.app.screen.height;
    const availH = height - insets.top - insets.bottom;
    const cols = width >= 640 ? 2 : 1;
    const perCol = Math.ceil(this.rows.length / cols);
    const compact = availH < 420;
    const titleFont = compact ? 26 : 34;
    this.title.style.fontSize = titleFont;
    const noteH = 54;
    const headerH = titleFont + 8 + 22 + 20 + noteH + 8;
    const hintH = compact || cols === 2 ? 0 : 34;
    this.hint.visible = hintH > 0;
    const backH = compact ? 36 : 44;
    const gap = compact ? 6 : 8;
    const rowH = Math.max(38, Math.min(56, Math.floor((availH - headerH - hintH - backH - 24 - gap * (perCol + 1)) / perCol)));
    const colW = Math.min(cols === 2 ? 300 : 360, Math.floor((width - 32 - (cols - 1) * 16) / cols));
    this.hint.style.wordWrapWidth = Math.min(340, width - 32);

    const blockH = headerH + hintH + perCol * (rowH + gap) + backH + 12;
    let y = insets.top + Math.max(6, Math.floor((availH - blockH) / 2));
    this.title.position.set(width / 2, y);
    y += titleFont + 8;
    this.balance.position.set(width / 2, y);
    y += 22;
    this.league.position.set(width / 2, y);
    y += 20;
    const noteW = Math.min(360, width - 32);
    this.noteBg.clear();
    this.noteBg.rect(0, 0, noteW, noteH).fill({ color: 0xf4e3a0 });
    this.noteBg.rect(0, noteH - 3, noteW, 3).fill({ color: 0xd8c47a });
    this.noteBg.poly([noteW - 16, noteH, noteW, noteH - 16, noteW, noteH]).fill({ color: 0xc9b46a });
    this.noteTitle.position.set(12, 8);
    this.noteInfo.position.set(12, 30);
    this.claim?.position.set(noteW - 84 - 14, 8);
    this.note.position.set(Math.floor((width - noteW) / 2), y);
    y += noteH + 8;
    if (hintH > 0) {
      this.hint.position.set(width / 2, y - 4);
      y += hintH;
    }
    const totalW = cols * colW + (cols - 1) * 16;
    const x0 = Math.floor((width - totalW) / 2);
    this.rows.forEach((row, i) => {
      row.setWidth(colW);
      row.setHeight(rowH);
      const col = Math.floor(i / perCol);
      const r = i % perCol;
      row.position.set(x0 + col * (colW + 16), y + r * (rowH + gap));
    });
    y += perCol * (rowH + gap) + 4;
    this.back.setHeight(backH);
    this.back.setWidth(160);
    this.back.position.set(Math.floor((width - 160) / 2), y);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
    this.view.destroy({ children: true });
  }
}
