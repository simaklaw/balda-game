import { describe, expect, it } from 'vitest';
import { authWithFallback } from '../src/net/authFlow';
import type { AuthAttempt } from '../src/net/authFlow';
import { TelegramAdapter } from '../src/platform/telegram';
import type { TelegramWebAppLike } from '../src/platform/telegram';
import { YandexAdapter } from '../src/platform/yandex';
import type { YandexSdk } from '../src/platform/yandex';

const okAll: AuthAttempt = async () => ({ ok: true });

describe('authWithFallback', () => {
  it('без доказательства входит гостем', async () => {
    const calls: string[] = [];
    const out = await authWithFallback(null, async (p) => {
      calls.push(p.provider);
      return { ok: true };
    });
    expect(calls).toEqual(['guest']);
    expect(out).toEqual({ ok: true, provider: 'guest' });
  });

  it('успешное доказательство площадки — без отката', async () => {
    const out = await authWithFallback({ provider: 'telegram', proof: 'x' }, okAll);
    expect(out).toEqual({ ok: true, provider: 'telegram' });
  });

  it('отказ сервера → гость с честным уведомлением', async () => {
    const calls: string[] = [];
    const out = await authWithFallback({ provider: 'vk', proof: 'bad' }, async (p) => {
      calls.push(p.provider);
      return p.provider === 'guest' ? { ok: true } : { ok: false, message: 'Подпись неверна' };
    });
    expect(calls).toEqual(['vk', 'guest']);
    expect(out.ok).toBe(true);
    expect(out.provider).toBe('guest');
    expect(out.notice).toContain('гость');
  });

  it('если не вышел и гость — ошибка с сообщением сервера', async () => {
    const out = await authWithFallback({ provider: 'vk', proof: 'bad' }, async () => ({ ok: false, message: 'Нет соединения' }));
    expect(out).toEqual({ ok: false, provider: 'guest', notice: 'Нет соединения' });
  });
});

describe('getAuthProof адаптеров', () => {
  it('Telegram отдаёт сырой initData, а не initDataUnsafe', async () => {
    const a = new TelegramAdapter({ ready: () => undefined, initData: 'query_id=1&hash=ab' } as TelegramWebAppLike);
    expect(await a.getAuthProof()).toEqual({ provider: 'telegram', proof: 'query_id=1&hash=ab' });
  });

  it('Telegram без initData или со слишком длинным — null (играем гостем)', async () => {
    expect(await new TelegramAdapter({ ready: () => undefined } as TelegramWebAppLike).getAuthProof()).toBeNull();
    const huge = 'a'.repeat(5000);
    expect(await new TelegramAdapter({ ready: () => undefined, initData: huge } as TelegramWebAppLike).getAuthProof()).toBeNull();
  });

  it('Yandex передаёт только идентификатор, без proof', async () => {
    const sdk = {
      getPlayer: async () => ({ getName: () => 'Аня', getUniqueID: () => 'uid-1' }),
    } as unknown as YandexSdk;
    expect(await new YandexAdapter(sdk).getAuthProof()).toEqual({ provider: 'yandex', externalId: 'uid-1' });
  });
});
