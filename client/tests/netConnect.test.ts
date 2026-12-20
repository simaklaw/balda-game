import { afterEach, describe, expect, it, vi } from 'vitest';
import { NetClient } from '../src/net/NetClient';

/** Поддельный WebSocket: никогда не открывается сам, тест управляет событиями. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  readyState = 0;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  close(): void {
    this.closed = true;
  }
  send(): void {}
}

describe('NetClient.connect', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    FakeSocket.instances = [];
  });

  it('не висит вечно: по таймауту отклоняет промис и закрывает сокет', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    const client = new NetClient('wss://example.test', { onMessage: () => {} }, undefined);
    const result = client.connect(5000);
    const assertion = expect(result).rejects.toThrow(/не отвечает/);
    await vi.advanceTimersByTimeAsync(5001);
    await assertion;
    expect(FakeSocket.instances[0]!.closed).toBe(true);
    expect(client.connected).toBe(false);
  });

  it('новое подключение отменяет предыдущее, а не оставляет его промис висеть', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const client = new NetClient('wss://example.test', { onMessage: () => {} }, undefined);
    const first = client.connect(60_000);
    const firstAssertion = expect(first).rejects.toThrow(/отменено/);
    const second = client.connect(60_000);
    await firstAssertion;
    FakeSocket.instances[1]!.readyState = 1;
    FakeSocket.instances[1]!.onopen?.();
    await expect(second).resolves.toBeUndefined();
  });
});
