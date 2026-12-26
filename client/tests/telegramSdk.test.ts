import { describe, expect, it } from 'vitest';
import { loadTelegramSdk } from '../src/platform/telegram';

describe('loadTelegramSdk', () => {
  it('вне браузера и без SDK возвращает null, не бросая', async () => {
    await expect(loadTelegramSdk()).resolves.toBeNull();
  });
});
