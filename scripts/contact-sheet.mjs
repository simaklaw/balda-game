// Сводный лист: строки — сцены, столбцы — варианты A–E. Пишет shots/index.html.
import { readdirSync, writeFileSync } from 'node:fs';

const dir = process.argv[2] ?? 'shots';
const files = new Set(readdirSync(dir));
const names = { A: 'Апельсин', B: 'Мандарин', C: 'Пламя', D: 'Янтарь', E: 'Приглушённый' };
const scenes = [
  'night-menu-idle', 'day-menu-idle', 'night-game-idle', 'night-game-cell', 'night-game-word',
  'night-game-over', 'day-game-idle', 'day-game-cell', 'day-game-word',
];
let html = '<!doctype html><meta charset="utf-8"><title>Апельсин на графите</title><style>body{margin:16px;background:#14161a;color:#efece5;font:14px system-ui}table{border-collapse:collapse}td,th{padding:4px;vertical-align:top}img{width:200px;display:block}h2{margin:24px 0 8px}</style>';
for (const vp of ['390', '1280']) {
  html += `<h2>Вьюпорт ${vp}</h2><table><tr><th></th>${Object.entries(names).map(([k, n]) => `<th>${k} — ${n}</th>`).join('')}</tr>`;
  for (const s of scenes) {
    html += `<tr><th>${s}</th>`;
    for (const v of Object.keys(names)) {
      const f = `${v}-${s}-${vp}.png`;
      html += `<td>${files.has(f) ? `<img src="${f}" alt="${f}">` : '—'}</td>`;
    }
    html += '</tr>';
  }
  html += '</table>';
}
writeFileSync(`${dir}/index.html`, html);
console.log('ok', files.size, 'файлов');
