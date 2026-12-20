// Проверка dist: в index.html нет абсолютных путей к ассетам, словарь скопирован.
// Абсолютные пути ломают игру на площадках с вложенным хостингом (Яндекс/VK/OK).
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

// Каталог сборки: `node scripts/check-dist.mjs [каталог] [цель]`.
// По умолчанию — обычная сборка client/dist; для площадок, например:
// `node scripts/check-dist.mjs client/dist/yandex yandex`.
const DIST = (process.argv[2] ?? 'client/dist').replace(/\/+$/, '');
const EXPECTED_TARGET = process.argv[3] ?? null;
const htmlPath = DIST + '/index.html';
if (!existsSync(htmlPath)) {
  console.error('dist не собран: нет ' + htmlPath);
  process.exit(1);
}
const html = readFileSync(htmlPath, 'utf8');
const bad = [...html.matchAll(/(?:src|href)="(\/[^/][^"]*)"/g)].map((m) => m[1]);
if (bad.length) {
  console.error('Абсолютные пути в dist:', bad);
  process.exit(1);
}
// Скрипт Telegram SDK блокирует старт; площадкам Яндекс/VK/OK он не нужен (и сторонние скрипты не любят модераторы).
if (['yandex', 'vk', 'ok'].includes(EXPECTED_TARGET ?? '') && html.includes('telegram.org')) {
  console.error('В index.html сборки ' + EXPECTED_TARGET + ' остался скрипт telegram.org');
  process.exit(1);
}
if (!existsSync(DIST + '/dict/words.txt')) {
  console.error('Словарь не скопирован в dist');
  process.exit(1);
}
for (const file of ['definitions.json', 'DEFINITIONS-MANIFEST.json']) {
  if (!existsSync(DIST + '/dict/' + file)) {
    console.error('Локальные толкования не скопированы в dist: ' + file);
    process.exit(1);
  }
}

if (!existsSync(DIST + '/LICENSES/Harrix-Russian-Nouns-MIT.txt')) {
  console.error('В dist нет LICENSES/Harrix-Russian-Nouns-MIT.txt');
  process.exit(1);
}

for (const lic of ['LICENSE-DATA.txt']) {
  if (!existsSync(DIST + '/LICENSES/' + lic)) {
    console.error('В dist нет LICENSES/' + lic + ' (лицензия данных словаря, CC BY-SA)');
    process.exit(1);
  }
}

// Бюджеты размеров (фаза F ужесточит: precompress + gzip-бюджет).
// Словарь вырос с 49 тыс. до ~67 тыс. слов (OpenCorpora + Harrix): сырой файл ≤ 1,4 МБ, gzip ≤ 300 КБ.
const wordsBytes = statSync(DIST + '/dict/words.txt').size;
if (wordsBytes > 1400 * 1024) {
  console.error('words.txt больше бюджета 1,4 МБ: ' + wordsBytes + ' байт');
  process.exit(1);
}
const wordsRaw = readFileSync(DIST + '/dict/words.txt');
const wordsGzip = gzipSync(wordsRaw, { level: 9 }).length;
if (wordsGzip > 300 * 1024) {
  console.error('words.txt (gzip) больше бюджета 300 КБ: ' + wordsGzip + ' байт');
  process.exit(1);
}
// Манифест обязан соответствовать файлу: число слов и тот же файл, что собран пайплайном.
if (!existsSync(DIST + '/dict/MANIFEST.json')) {
  console.error('В dist нет dict/MANIFEST.json');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(DIST + '/dict/MANIFEST.json', 'utf8'));
const wordCount = wordsRaw.toString('utf8').split('\n').filter(Boolean).length;
if (manifest.counts?.total !== wordCount) {
  console.error('MANIFEST.counts.total (' + manifest.counts?.total + ') != число слов в words.txt (' + wordCount + ')');
  process.exit(1);
}
const definitionsRaw = readFileSync(DIST + '/dict/definitions.json');
const definitions = JSON.parse(definitionsRaw.toString('utf8'));
const definitionsManifest = JSON.parse(readFileSync(DIST + '/dict/DEFINITIONS-MANIFEST.json', 'utf8'));
const definitionsCount = Object.keys(definitions).length;
const definitionsSha = createHash('sha256').update(definitionsRaw).digest('hex');
const definitionsGzip = gzipSync(definitionsRaw, { level: 9 }).length;
if (definitionsManifest.output?.sha256 !== definitionsSha || definitionsManifest.output?.bytes !== definitionsRaw.length) {
  console.error('Хеш/размер definitions.json не совпадает с DEFINITIONS-MANIFEST.json');
  process.exit(1);
}
if (definitionsManifest.counts?.gameWords !== wordCount || definitionsManifest.counts?.wordsWithDefinitions !== definitionsCount) {
  console.error('Счётчики DEFINITIONS-MANIFEST.json не совпадают с words.txt/definitions.json');
  process.exit(1);
}
if (definitionsRaw.length > 12 * 1024 * 1024 || definitionsGzip > 3 * 1024 * 1024) {
  console.error('definitions.json превысил бюджет 12 МБ raw / 3 МБ gzip: ' + definitionsRaw.length + ' / ' + definitionsGzip);
  process.exit(1);
}
if (existsSync(DIST + '/dict/words-extra.txt')) {
  console.error('words-extra.txt больше не используется: словарь собирается в один words.txt');
  process.exit(1);
}
// Метка платформы: build-info.json обязан совпадать с ожидаемой целью.
if (EXPECTED_TARGET !== null) {
  const infoPath = DIST + '/build-info.json';
  if (!existsSync(infoPath)) {
    console.error('В ' + DIST + ' нет build-info.json');
    process.exit(1);
  }
  const info = JSON.parse(readFileSync(infoPath, 'utf8'));
  if (info.target !== EXPECTED_TARGET) {
    console.error('Цель сборки ' + info.target + ' не совпадает с ожидаемой ' + EXPECTED_TARGET);
    process.exit(1);
  }
}
const jsFiles = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => DIST + '/' + m[1]);
let jsTotal = 0;
// Серверные секреты не должны попасть в клиентский JS и HTML.
const SECRET_MARKERS = ['TELEGRAM_BOT_TOKEN', 'VK_SECRET', 'OK_SECRET', 'BOT_TOKEN', 'DATABASE_URL'];
for (const file of [htmlPath, ...jsFiles]) {
  if (!existsSync(file)) continue;
  const text = readFileSync(file, 'utf8');
  const hit = SECRET_MARKERS.find((m) => text.includes(m));
  if (hit !== undefined) {
    console.error('В ' + file + ' найден маркер серверного секрета: ' + hit);
    process.exit(1);
  }
}
for (const file of jsFiles) {
  // Внешние скрипты (CDN площадок, например telegram-web-app.js) не считаем.
  if (!existsSync(file)) continue;
  jsTotal += statSync(file).size;
}
// В фазе B — предупреждение; жёсткий падающий бюджет вводится в фазе F.
if (jsTotal > 700 * 1024) {
  console.warn('ПРЕДУПРЕЖДЕНИЕ: JS-бандл больше бюджета 700 КБ: ' + jsTotal + ' байт');
}

console.log(
  'dist OK: относительные пути, словарь на месте (' +
    Math.round(wordsBytes / 1024) + ' КБ, gzip ' + Math.round(wordsGzip / 1024) + ' КБ, ' + wordCount +
    ' слов; определения ' + Math.round(definitionsRaw.length / 1024) + ' КБ, gzip ' +
    Math.round(definitionsGzip / 1024) + ' КБ, ' + definitionsCount + ' слов), JS ' +
    Math.round(jsTotal / 1024) + ' КБ',
);
