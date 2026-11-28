import { describe, expect, it } from 'vitest';
import { installAudioUnlock } from '../src/audio/Sound';

describe('разблокировка звука', () => {
  it('ловит жесты, которые на телефоне считаются активацией (отпускание, клик), и возврат на вкладку', () => {
    const seen: string[] = [];
    const docSeen: string[] = [];
    const target = {
      addEventListener: (t: string) => seen.push(t),
      document: { hidden: false, addEventListener: (t: string) => docSeen.push(t) },
    } as unknown as Window;
    installAudioUnlock(target);
    for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) expect(seen).toContain(t);
    expect(docSeen).toContain('visibilitychange');
  });
});
