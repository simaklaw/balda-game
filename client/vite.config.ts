import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Площадочные режимы сборки: `vite build --mode <цель>`. Остальное (production) — обычная сборка. */
const TARGETS = ['web', 'yandex', 'vk', 'telegram', 'ok', 'apk'] as const;
type Target = (typeof TARGETS)[number];

/** Кладёт в сборку build-info.json с целью: check-dist сверяет метку с каталогом. */
function buildInfo(target: Target, outDir: string): Plugin {
  return {
    name: 'balda-build-info',
    apply: 'build',
    closeBundle() {
      writeFileSync(join(outDir, 'build-info.json'), JSON.stringify({ target }) + '\n');
    },
  };
}

/** Скрипт Telegram SDK блокирует старт и не нужен площадкам, где игра запускается не в Telegram. */
function stripTelegramSdk(target: Target): Plugin {
  const needsSdk = target === 'telegram' || target === 'web';
  // apk: внутри приложения Telegram SDK не нужен, как и на площадках.
  return {
    name: 'balda-strip-telegram-sdk',
    transformIndexHtml(html) {
      if (needsSdk) return html;
      return html.replace(/\s*<!--[^>]*Telegram[^>]*-->\s*<script[^>]*telegram-web-app\.js[^>]*><\/script>/, '');
    },
  };
}

export default defineConfig(({ mode }) => {
  const explicit = (TARGETS as readonly string[]).includes(mode);
  const target: Target = explicit ? (mode as Target) : 'web';
  // Обычный `npm run build` остаётся в dist (его ждут Docker/CI); площадочные — в dist/<цель>.
  const outDir = explicit ? `dist/${target}` : 'dist';
  return {
    // Относительные пути обязательны для zip-архивов Яндекс/VK/OK:
    // площадки хостят игру во вложенном каталоге, абсолютные пути
    // уходят в корень чужого origin и дают белый экран.
    base: './',
    define: {
      // Цель сборки только для явных площадочных режимов; в обычной сборке — web с детектором.
      // APK — это web-платформа внутри Capacitor WebView: отдельного адаптера нет, свой только адрес сервера.
      __BALDA_PLATFORM__: JSON.stringify(explicit && target !== 'apk' ? target : 'web'),
      __BALDA_WS_URL__: JSON.stringify(process.env.BALDA_WS_URL ?? ''),
      __BALDA_APK__: JSON.stringify(target === 'apk'),
    },
    resolve: {
      alias: {
        '@balda/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
      },
    },
    plugins: [buildInfo(target, resolve(outDir)), stripTelegramSdk(target)],
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2019', // запас по старым Android WebView
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
    },
  };
});
