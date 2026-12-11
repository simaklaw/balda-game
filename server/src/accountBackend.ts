import type { Account } from './accounts';

/** Постоянное хранилище аккаунтов. AccountStore держит всё в памяти и пишет сюда только изменённое. */
export interface AccountBackend {
  loadAll(): Promise<unknown[]>;
  save(changed: Account[]): Promise<void>;
}

const HASH_KEY = 'balda:accounts';
const ELO_KEY = 'balda:elo';
const CHUNK = 100;
const TIMEOUT_MS = 8000;

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Upstash Redis по REST (обычный fetch, без TCP-драйвера).
 * Аккаунты — хеш balda:accounts (id → JSON); рейтинговые игроки дополнительно в
 * sorted set balda:elo (для будущей таблицы лидеров: ZREVRANGE balda:elo 0 49 WITHSCORES).
 */
export class UpstashAccountBackend implements AccountBackend {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
  ) {}

  private async post(path: string, body: unknown): Promise<unknown> {
    const res = await this.fetchFn(this.url.replace(/\/+$/, '') + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error('Upstash HTTP ' + res.status);
    return res.json();
  }

  async loadAll(): Promise<unknown[]> {
    const data = (await this.post('', ['HGETALL', HASH_KEY])) as { result?: unknown; error?: string };
    if (typeof data.error === 'string') throw new Error('Upstash: ' + data.error);
    const flat = Array.isArray(data.result) ? data.result : [];
    const out: unknown[] = [];
    // Ответ: [id1, json1, id2, json2, ...]
    for (let i = 1; i < flat.length; i += 2) {
      try {
        out.push(JSON.parse(String(flat[i])));
      } catch {
        /* битая запись пропускается */
      }
    }
    return out;
  }

  async save(changed: Account[]): Promise<void> {
    for (let i = 0; i < changed.length; i += CHUNK) {
      const commands: unknown[][] = [];
      for (const a of changed.slice(i, i + CHUNK)) {
        commands.push(['HSET', HASH_KEY, a.id, JSON.stringify(a)]);
        if (a.rated) commands.push(['ZADD', ELO_KEY, a.rating, a.id]);
      }
      const results = (await this.post('/pipeline', commands)) as { error?: string }[];
      const failed = Array.isArray(results) ? results.find((r) => typeof r?.error === 'string') : undefined;
      if (failed !== undefined) throw new Error('Upstash: ' + failed.error);
    }
  }
}
