#!/usr/bin/env node
/**
 * Карта проекта без зависимостей: модуль → экспорты, внутренние импорты, число строк.
 * Идея та же, что у graphify (граф кода вместо перечитывания файлов), но на чистом Node.
 * Запуск: node scripts/project-map.mjs  → docs/PROJECT_MAP.md. Проверка свежести: --check.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const DIRS = ['shared/src', 'server/src', 'client/src'];
const OUT = join(ROOT, 'docs/PROJECT_MAP.md');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const EXPORT_RE = /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(class|function|const|let|interface|type|enum)\s+([A-Za-z0-9_$]+)/gm;
const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]/g;

const lines = [
  '# Карта проекта',
  '',
  'Генерируется `node scripts/project-map.mjs`; не править руками. Читать ЭТО вместо обхода всех файлов:',
  'сначала найти модуль здесь, потом открывать только нужный файл.',
  '',
];
const fanIn = new Map();
const modules = [];
for (const d of DIRS) {
  for (const file of walk(join(ROOT, d))) {
    const src = readFileSync(file, 'utf8');
    const rel = relative(ROOT, file);
    const exports = [...src.matchAll(EXPORT_RE)].map((m) => m[2]);
    const imports = new Set();
    for (const m of src.matchAll(IMPORT_RE)) {
      if (!m[1].startsWith('.')) continue;
      const target = relative(ROOT, resolve(dirname(file), m[1])).replace(/\.ts$/, '');
      imports.add(target);
      fanIn.set(target, (fanIn.get(target) ?? 0) + 1);
    }
    modules.push({ rel, exports, imports: [...imports].sort(), loc: src.split('\n').length });
  }
}
const hubs = [...fanIn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
lines.push('## Центральные модули (больше всего входящих импортов)', '');
for (const [t, n] of hubs) lines.push(`- \`${t}\` — ${n}`);
lines.push('');
for (const d of DIRS) {
  lines.push(`## ${d}`, '');
  for (const m of modules.filter((x) => x.rel.startsWith(d + '/'))) {
    const short = m.rel.slice(d.length + 1);
    const ex = m.exports.length ? m.exports.slice(0, 8).join(', ') + (m.exports.length > 8 ? ', …' : '') : '—';
    const im = m.imports.map((i) => i.replace(/^(client|server|shared)\/src\//, '$1:')).join(', ');
    lines.push(`- **${short}** (${m.loc} стр.) экспорт: ${ex}${im ? ` · импорт: ${im}` : ''}`);
  }
  lines.push('');
}
const text = lines.join('\n');
if (process.argv.includes('--check')) {
  let cur = '';
  try { cur = readFileSync(OUT, 'utf8'); } catch { /* нет файла */ }
  if (cur !== text) { console.error('docs/PROJECT_MAP.md устарел: node scripts/project-map.mjs'); process.exit(1); }
} else {
  writeFileSync(OUT, text);
  console.log('Записано', relative(ROOT, OUT), modules.length, 'модулей');
}
