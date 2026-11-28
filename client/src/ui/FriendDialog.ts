import { createGuestLink, createHostLink, p2pSupported } from '../net/p2p/link';
import { startFastGuest, startFastHost } from '../net/p2p/fast';
import type { GameNet } from '../net/GameNet';
import type { RoomState } from '../net/protocol';
import type { Dawg } from '@balda/shared';
import { palette } from '../theme';

export interface FriendDialogOptions {
  name: string;
  dawg: Dawg;
  onReady: (net: GameNet, state: RoomState) => void;
}

export interface FriendDialog {
  close(): void;
}

const css = (n: number): string => '#' + n.toString(16).padStart(6, '0');

/**
 * Окно «Игра с другом»: обмен кодами связи через мессенджер, без сервера.
 * DOM поверх canvas — поля ввода и буфер обмена работают нативно на телефоне.
 */
export function openFriendDialog(o: FriendDialogOptions): FriendDialog {
  const p = palette();
  const root = document.createElement('div');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Игра с другом');
  root.style.cssText = `position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(10,11,13,.82);padding:12px;box-sizing:border-box;`;
  const card = document.createElement('div');
  card.style.cssText = `width:min(420px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:16px;border-radius:12px;background:${css(p.panel)};border:1px solid ${css(p.panelBorder)};color:${css(p.text)};font:15px/1.4 system-ui,sans-serif;user-select:text;-webkit-user-select:text;touch-action:pan-y;`;
  root.appendChild(card);

  let link: { close(): void } | null = null;
  let role: 'host' | 'guest' = 'host';
  let mode: 'fast' | 'manual' = 'fast';
  let closed = false;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css0 = '', text = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (css0 !== '') e.style.cssText = css0;
    if (text !== '') e.textContent = text;
    return e;
  };
  const btnCss = (primary: boolean): string =>
    `width:100%;padding:12px;margin:6px 0;border-radius:8px;font:600 15px system-ui,sans-serif;cursor:pointer;border:1px solid ${primary ? css(p.accent) : css(p.panelBorder)};background:${primary ? css(p.accent) : css(p.bg)};color:${primary ? css(p.letterText) : css(p.text)};`;
  const boxCss = `width:100%;box-sizing:border-box;height:84px;margin:6px 0;padding:8px;border-radius:8px;border:1px solid ${css(p.panelBorder)};background:${css(p.bg)};color:${css(p.text)};font:12px/1.3 ui-monospace,monospace;resize:none;user-select:text;-webkit-user-select:text;`;
  const labelCss = `margin:10px 0 0;color:${css(p.textDim)};font-size:14px;`;

  const title = el('div', 'font:700 18px system-ui,sans-serif;margin-bottom:4px;', 'Игра с другом');
  const hint = el('div', `color:${css(p.textDim)};font-size:13px;margin-bottom:8px;`, 'Тестовый режим, без ставок. «Быстро»: хост создаёт комнату, друг вводит короткий код. «Вручную»: два длинных кода через мессенджер.');
  const modes = el('div', 'display:flex;gap:8px;margin-bottom:4px;');
  const modeFast = el('button', btnCss(true), 'Быстро (по коду)');
  const modeManual = el('button', btnCss(false), 'Вручную (коды)');
  modes.append(modeFast, modeManual);
  const tabs = el('div', 'display:flex;gap:8px;');
  const tabHost = el('button', btnCss(true), 'Я создаю партию');
  const tabGuest = el('button', btnCss(false), 'Я присоединяюсь');
  tabs.append(tabHost, tabGuest);
  const body = el('div');
  const status = el('div', `margin-top:8px;min-height:20px;font-size:14px;color:${css(p.textDim)};`);
  const logLines: string[] = [];
  const logBox = el('textarea', `${boxCss}height:96px;font-size:11px;display:none;`);
  logBox.readOnly = true;
  const logCopy = el('button', btnCss(false) + 'display:none;font-size:13px;padding:8px;', 'Копировать журнал (для диагностики)');
  logCopy.onclick = () => {
    logBox.select();
    void navigator.clipboard?.writeText(logBox.value).then(() => setStatus('Журнал скопирован', 'ok')).catch(() => undefined);
  };
  const back = el('button', btnCss(false), 'Назад');
  card.append(title, hint, modes, tabs, body, status, logBox, logCopy, back);

  const setStatus = (text: string, kind: 'info' | 'ok' | 'error' = 'info'): void => {
    status.textContent = text;
    status.style.color = kind === 'error' ? css(p.danger) : kind === 'ok' ? css(p.text) : css(p.textDim);
  };
  const copyBtn = (box: HTMLTextAreaElement): HTMLButtonElement => {
    const b = el('button', btnCss(false), 'Копировать');
    b.onclick = () => {
      box.select();
      void (navigator.clipboard?.writeText(box.value) ?? Promise.reject(new Error('no clipboard')))
        .then(() => setStatus('Скопировано', 'ok'))
        .catch(() => { document.execCommand('copy'); setStatus('Скопировано', 'ok'); });
    };
    return b;
  };
  const shareBtn = (box: HTMLTextAreaElement): HTMLButtonElement => {
    const b = el('button', btnCss(false), 'Поделиться');
    b.onclick = () => {
      if (box.value === '') return;
      if (navigator.share) void navigator.share({ text: box.value }).catch(() => undefined);
      else setStatus('Поделиться недоступно: используйте «Копировать»', 'info');
    };
    return b;
  };
  const guard = async (fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Ошибка связи', 'error');
    }
  };

  const events = {
    onStatus: setStatus,
    onLog: (line: string): void => {
      const t = new Date().toLocaleTimeString('ru-RU', { hour12: false });
      logLines.push(`${t} ${line}`);
      logBox.value = logLines.slice(-60).join('\n');
      logBox.scrollTop = logBox.scrollHeight;
      logBox.style.display = 'block';
      logCopy.style.display = 'block';
    },
    onReady: (net: GameNet, state: RoomState): void => {
      if (closed) return;
      closed = true;
      root.remove();
      o.onReady(net, state);
    },
  };

  const render = (): void => {
    link?.close();
    link = null;
    setStatus('');
    body.replaceChildren();
    tabHost.style.cssText = btnCss(role === 'host');
    tabGuest.style.cssText = btnCss(role === 'guest');
    modeFast.style.cssText = btnCss(mode === 'fast');
    modeManual.style.cssText = btnCss(mode === 'manual');
    if (!p2pSupported()) {
      setStatus('Этот браузер не поддерживает прямое соединение', 'error');
      return;
    }
    if (mode === 'fast') {
      if (role === 'host') {
        const make = el('button', btnCss(true), 'Создать комнату');
        const big = el('div', `margin:10px 0;padding:14px;text-align:center;border-radius:8px;border:1px solid ${css(p.panelBorder)};background:${css(p.bg)};font:700 30px ui-monospace,monospace;letter-spacing:3px;min-height:40px;user-select:text;-webkit-user-select:text;`);
        big.setAttribute('aria-live', 'polite');
        const row = el('div', 'display:flex;gap:8px;');
        const box = document.createElement('textarea');
        box.style.display = 'none';
        row.append(copyBtn(box), shareBtn(box));
        make.onclick = () => {
          link?.close();
          const room = startFastHost(o.name, o.dawg, events);
          link = room;
          big.textContent = room.code;
          box.value = `Играем в Балду! Открой ${location.href.split('?')[0]} → Онлайн → «С другом», вкладка «Быстро», «Я присоединяюсь», код комнаты: ${room.code}`;
          make.textContent = 'Создать новую комнату';
        };
        body.append(make, big, row, box);
      } else {
        const inLabel = el('div', labelCss, 'Введите код комнаты друга');
        const input = el('input', `${boxCss}height:auto;padding:12px;margin:6px 0;font:700 24px ui-monospace,monospace;letter-spacing:3px;text-align:center;text-transform:uppercase;`);
        input.placeholder = 'XXXX-XXXX';
        input.autocapitalize = 'characters';
        input.autocomplete = 'off';
        const go = el('button', btnCss(true), 'Войти в комнату');
        go.onclick = () => {
          try {
            link?.close();
            link = startFastGuest(o.name, input.value, events);
          } catch (e) {
            setStatus(e instanceof Error ? e.message : 'Ошибка связи', 'error');
          }
        };
        body.append(inLabel, input, go);
      }
      return;
    }
    if (role === 'host') {
      const l = createHostLink(o.name, o.dawg, events);
      link = l;
      const make = el('button', btnCss(true), '1. Создать код');
      const out = el('textarea', boxCss);
      out.readOnly = true;
      out.placeholder = 'Код появится здесь';
      const row = el('div', 'display:flex;gap:8px;');
      row.append(copyBtn(out), shareBtn(out));
      const inLabel = el('div', labelCss, '2. Вставьте ответный код друга');
      const inBox = el('textarea', boxCss);
      inBox.placeholder = 'BD1.…';
      const go = el('button', btnCss(true), '3. Подключить');
      make.onclick = () => void guard(async () => { make.disabled = true; out.value = await l.createCode(); make.disabled = false; });
      go.onclick = () => void guard(() => l.acceptAnswer(inBox.value));
      body.append(make, out, row, inLabel, inBox, go);
    } else {
      const l = createGuestLink(o.name, events);
      link = l;
      const inLabel = el('div', labelCss, '1. Вставьте код друга-хоста');
      const inBox = el('textarea', boxCss);
      inBox.placeholder = 'BD1.…';
      const make = el('button', btnCss(true), '2. Создать ответ');
      const out = el('textarea', boxCss);
      out.readOnly = true;
      out.placeholder = 'Ответ появится здесь: отправьте его хосту';
      const row = el('div', 'display:flex;gap:8px;');
      row.append(copyBtn(out), shareBtn(out));
      make.onclick = () => void guard(async () => { out.value = await l.createCode(inBox.value); });
      body.append(inLabel, inBox, make, out, row);
    }
  };

  modeFast.onclick = () => { mode = 'fast'; render(); };
  modeManual.onclick = () => { mode = 'manual'; render(); };
  tabHost.onclick = () => { role = 'host'; render(); };
  tabGuest.onclick = () => { role = 'guest'; render(); };
  const close = (): void => {
    if (closed) return;
    closed = true;
    link?.close();
    root.remove();
  };
  back.onclick = close;
  document.body.appendChild(root);
  render();
  return { close };
}
