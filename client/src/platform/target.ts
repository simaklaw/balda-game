import type { PlatformId } from './types';

/** Явная цель сборки: задаётся режимом Vite (`vite build --mode yandex`). */
declare const __BALDA_PLATFORM__: string | undefined;

declare const __BALDA_APK__: boolean | undefined;

/** Сборка для Android-приложения (Capacitor): страница живёт на https://localhost, сервер — внешний. */
export function isApkBuild(): boolean {
  return typeof __BALDA_APK__ !== 'undefined' && __BALDA_APK__;
}

const TARGETS: readonly PlatformId[] = ['web', 'yandex', 'vk', 'telegram', 'ok'];

/** Приводит произвольную строку к известной цели; незнакомое — 'web'. */
export function parseTarget(value: string | undefined | null): PlatformId {
  return TARGETS.find((t) => t === value) ?? 'web';
}

/** Цель текущей сборки (в тестах и dev без define — 'web'). */
export function buildTarget(): PlatformId {
  return parseTarget(typeof __BALDA_PLATFORM__ === 'undefined' ? undefined : __BALDA_PLATFORM__);
}

/**
 * Какую платформу считать текущей. В площадочной сборке цель задана явно и
 * URL/user-agent её не меняют (OK не уйдёт в VK и наоборот). Универсальная
 * web-сборка работает как раньше: платформу определяет детектор.
 */
export function resolvePlatform(target: PlatformId, detected: PlatformId): PlatformId {
  return target === 'web' ? detected : target;
}
