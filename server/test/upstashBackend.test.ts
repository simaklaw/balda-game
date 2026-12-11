import { describe, expect, it, vi } from 'vitest';
import { UpstashAccountBackend } from '../src/accountBackend';
import { AccountStore } from '../src/accounts';

function fakeFetch(handler: (path: string, body: unknown) => unknown, status = 200) {
  const calls: { path: string; body: unknown }[] = [];
  const fn = vi.fn(async (input: string, init?: RequestInit) => {
    const path = input.replace('https://r.example', '');
    const body = JSON.parse(String(init?.body));
    calls.push({ path, body });
    return new Response(JSON.stringify(handler(path, body)), { status });
  });
  return { fn, calls };
}

describe('UpstashAccountBackend', () => {
  it('loadAll читает плоский ответ HGETALL', async () => {
    const acc = { id: 'a1' };
    const { fn } = fakeFetch(() => ({ result: ['a1', JSON.stringify(acc), 'a2', '{битый'] }));
    const backend = new UpstashAccountBackend('https://r.example', 'tok', fn);
    expect(await backend.loadAll()).toEqual([acc]);
  });

  it('AccountStore: пишет только изменённых и кладёт рейтинг в sorted set', async () => {
    const { fn, calls } = fakeFetch((path) => (path === '/pipeline' ? [{ result: 1 }, { result: 1 }] : { result: [] }));
    const store = new AccountStore('/нет/файла.json', 100, 10_000);
    store.useBackend(new UpstashAccountBackend('https://r.example', 'tok', fn));
    await store.loadRemote();
    const { account } = store.create('vk', 'vk-1', 'Игрок', { rated: true });
    store.touch(account.id);
    await store.drain();
    const pipeline = calls.filter((c) => c.path === '/pipeline');
    expect(pipeline).toHaveLength(1);
    const cmds = pipeline[0]!.body as unknown[][];
    expect(cmds[0]![0]).toBe('HSET');
    expect(cmds[1]![0]).toBe('ZADD');
    expect(cmds[1]![3]).toBe(account.id);
    store.dispose();
  });

  it('сбой сети не бросает и возвращает аккаунт в очередь', async () => {
    let fail = true;
    const { fn, calls } = fakeFetch((path) => (path === '/pipeline' ? [{ result: 1 }] : { result: [] }));
    const flaky = vi.fn(async (input: string, init?: RequestInit) => {
      if (fail && input.endsWith('/pipeline')) throw new Error('сеть');
      return fn(input, init);
    });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = new AccountStore('/нет/файла.json', 100, 60_000);
    store.useBackend(new UpstashAccountBackend('https://r.example', 'tok', flaky));
    await store.loadRemote();
    store.create('guest', 'g-1', 'Гость');
    await store.drain();
    expect(err).toHaveBeenCalled();
    fail = false;
    await store.drain();
    expect(calls.filter((c) => c.path === '/pipeline')).toHaveLength(1);
    err.mockRestore();
    store.dispose();
  });
});
