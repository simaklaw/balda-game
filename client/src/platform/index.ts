import type { PlatformAdapter, PlatformId, PlatformProfile } from './types';
import { WebAdapter } from './web';
import { loadYandexSdk, YandexAdapter } from './yandex';
import { VKAdapter } from './vk';
import type { VkBridgeApi } from './vk';
import { TelegramAdapter, loadTelegramSdk } from './telegram';
import { buildTarget, resolvePlatform } from './target';

export { buildTarget, parseTarget, resolvePlatform } from './target';
export type {
  AuthProof,
  CapabilityResult,
  LeaderboardRow,
  PlatformAdapter,
  PlatformCapabilities,
  PlatformId,
  PlatformLeaderboards,
  PlatformProfile,
  PlatformSocial,
  PlatformStorage,
} from './types';
export { buildInviteLink, parseLaunchRoom } from './social';

/** Минимальный интервал между межстраничными рекламами. */
export const AD_MIN_INTERVAL_MS = 180000;

/** Определяет платформу по URL и user-agent (чистая функция, покрыта тестами). */
export function detectPlatform(rawUrl: string, userAgent: string): PlatformId {
  const url = rawUrl.toLowerCase();
  const ua = userAgent.toLowerCase();
  if (url.includes('yandex') || url.includes('ysdk') || url.includes('ya.ru')) return 'yandex';
  if (ua.includes('yandex') || ua.includes('yaapp')) return 'yandex';
  // VK Mini Apps: iframe-запуск содержит vk_app_id, обычные ссылки — vk.com/vk.ru.
  if (url.includes('vk_app_id') || url.includes('vk.com') || url.includes('vk.ru')) return 'vk';
  // OK распознаём отдельно; официального OK-адаптера в клиенте пока нет.
  // Не вызываем VK Bridge на странице OK — createAdapter безопасно вернёт web fallback.
  if (url.includes('ok.ru')) return 'ok';
  // Telegram Mini Apps: запуск через t.me или параметры tgWebApp* в URL/хэше.
  if (url.includes('t.me') || url.includes('telegram') || url.includes('tgwebapp')) return 'telegram';
  return 'web';
}

/** Разрешает межстраничную рекламу не чаще, чем раз в minIntervalMs. */
export function shouldShowInterstitial(
  lastShownAt: number,
  now: number,
  minIntervalMs: number = AD_MIN_INTERVAL_MS,
): boolean {
  return lastShownAt <= 0 || now - lastShownAt >= minIntervalMs;
}

/** Создаёт адаптер платформы; при любом сбое молча откатываемся на веб. */
export async function createAdapter(): Promise<PlatformAdapter> {
  let detected: PlatformId;
  try {
    detected = detectPlatform(window.location.href, navigator.userAgent);
  } catch {
    detected = 'web';
  }
  const hint = resolvePlatform(buildTarget(), detected);
  if (hint === 'yandex') {
    const sdk = await loadYandexSdk();
    if (sdk !== null) return new YandexAdapter(sdk);
  }
  if (hint === 'vk') {
    try {
      // Динамический импорт: vk-bridge попадает в отдельный чанк и грузится
      // только внутри VK.
      const mod = await import('@vkontakte/vk-bridge');
      return new VKAdapter(mod.default as unknown as VkBridgeApi);
    } catch {
      /* фолбэк на веб */
    }
  }
  if (hint === 'telegram') {
    // Скрипт telegram-web-app.js подгружается здесь, а не из index.html (см. loadTelegramSdk).
    const webApp = await loadTelegramSdk();
    if (webApp !== null) return new TelegramAdapter(webApp);
  }
  // Наличие OK-адаптера зависит от статуса приложения на платформе.
  // До его реализации оставляем общий веб-режим, не имитируя VK-авторизацию.
  return new WebAdapter();
}

/** Профиль игрока: из адаптера, иначе из имени, иначе null. Никогда не бросает. */
export async function fetchProfile(adapter: PlatformAdapter): Promise<PlatformProfile | null> {
  try {
    if (typeof adapter.getProfile === 'function') {
      const profile = await adapter.getProfile();
      if (profile !== null) return profile;
    }
    const name = await adapter.getPlayerName();
    return name === null ? null : { id: null, name, avatarUrl: null };
  } catch {
    return null;
  }
}
