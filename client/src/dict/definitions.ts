/** Локальные определения Ефремовой как резерв; для непокрытых слов — Wiktionary REST API. */

export type DefinitionSource = 'efremova' | 'wiktionary';

export interface WordDefinition {
  word: string;
  definitions: string[];
  source: DefinitionSource;
}

const WIKTIONARY_API = 'https://ru.wiktionary.org/api/rest_v1/page/definition/';
const CACHE_PREFIX = 'balda.def.';
const FETCH_TIMEOUT_MS = 4000;
/** Локальный словарь весит ~9 МБ: на мобильной сети 4 с не хватает. */
const LOCAL_DICTIONARY_TIMEOUT_MS = 45000;
const MAX_LOCAL_DEFINITIONS = 8;
const MAX_WIKTIONARY_DEFINITIONS = 4;
const MAX_DEFINITION_LENGTH = 900;
const LOCAL_DICTIONARY_PATH = 'dict/definitions.json';

type LocalDictionary = Record<string, string[]>;
let localDictionaryPromise: Promise<LocalDictionary | null> | null = null;

function normalizeForLookup(word: string): string {
  return word.trim().toLowerCase().replace(/ё/g, 'е');
}

/** Убирает HTML-разметку из фрагмента Викисловаря, оставляя текст. */
export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

interface DefinitionItem {
  definition?: string;
}

interface ApiSection {
  definitions?: DefinitionItem[];
}

interface ApiPayload {
  ru?: ApiSection[];
}

/** Из ответа API достаёт русские толкования: без дублей, лимит длины и количества. */
export function formatDefinitions(api: unknown): string[] {
  if (api === null || typeof api !== 'object') return [];
  const sections = (api as ApiPayload).ru;
  if (!Array.isArray(sections)) return [];
  const result: string[] = [];
  for (const section of sections) {
    const definitions = section?.definitions;
    if (!Array.isArray(definitions)) continue;
    for (const item of definitions) {
      const raw = typeof item?.definition === 'string' ? item.definition : '';
      if (raw === '') continue;
      const text = stripHtml(raw);
      if (text === '' || result.includes(text)) continue;
      result.push(text.length > MAX_DEFINITION_LENGTH ? text.slice(0, MAX_DEFINITION_LENGTH - 1) + '…' : text);
      if (result.length >= MAX_WIKTIONARY_DEFINITIONS) return result;
    }
  }
  return result;
}

function readCache(word: string): string[] | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + word);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(word: string, definitions: string[]): void {
  try {
    localStorage.setItem(CACHE_PREFIX + word, JSON.stringify(definitions));
  } catch {
    /* приватный режим или переполнение хранилища — не кэшируем */
  }
}

async function loadLocalDictionary(): Promise<LocalDictionary | null> {
  if (typeof document === 'undefined') return null;
  if (localDictionaryPromise === null) {
    localDictionaryPromise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), LOCAL_DICTIONARY_TIMEOUT_MS);
      try {
        const url = new URL(LOCAL_DICTIONARY_PATH, document.baseURI).href;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return null;
        const payload: unknown = await response.json();
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null;
        const dictionary: LocalDictionary = {};
        for (const [key, value] of Object.entries(payload)) {
          if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
            dictionary[key] = value.slice(0, MAX_LOCAL_DEFINITIONS);
          }
        }
        return dictionary;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    })();
  }
  const result = await localDictionaryPromise;
  // A transient network/hosting failure should be retried on a later lookup.
  if (result === null) localDictionaryPromise = null;
  return result;
}

async function fetchJson(url: string): Promise<{ ok: boolean; status: number; json: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const json = res.ok ? ((await res.json()) as unknown) : null;
    return { ok: res.ok, status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Сначала использует включённое в игру локальное толкование Ефремовой. Для слов,
 * которых там нет, обращается к Wiktionary REST API и пробует варианты е/ё.
 * Сетевые ошибки не кэшируются; локальные и успешные API-результаты кэшируются.
 */
export async function lookupWord(rawWord: string): Promise<WordDefinition | null> {
  return (await lookupWordDetailed(rawWord)).definition;
}

export interface LookupOutcome {
  definition: WordDefinition | null;
  /** true — ответа нет из-за сети/сервера, а не потому, что слова нет в словарях. */
  offline: boolean;
}

export async function lookupWordDetailed(rawWord: string): Promise<LookupOutcome> {
  const word = normalizeForLookup(rawWord);
  if (word === '') return { definition: null, offline: false };
  const found = (definition: WordDefinition): LookupOutcome => ({ definition, offline: false });

  const localCached = readCache('local.' + word);
  if (localCached !== null && localCached.length > 0) {
    return found({ word, definitions: localCached, source: 'efremova' });
  }

  const localDictionary = await loadLocalDictionary();
  const localDefinitions = localDictionary?.[word];
  if (localDefinitions && localDefinitions.length > 0) {
    writeCache('local.' + word, localDefinitions);
    return found({ word, definitions: localDefinitions, source: 'efremova' });
  }
  const wiktionaryCached = readCache(word);
  if (wiktionaryCached !== null && wiktionaryCached.length > 0) {
    return found({ word, definitions: wiktionaryCached, source: 'wiktionary' });
  }
  // Negative Wiktionary responses are cached, but only after local fallback was tried.
  if (wiktionaryCached !== null) return { definition: null, offline: false };

  const candidates = word.includes('е') ? [word, word.replace(/е/g, 'ё')] : [word];
  for (const candidate of candidates) {
    let res: { ok: boolean; status: number; json: unknown };
    try {
      res = await fetchJson(WIKTIONARY_API + encodeURIComponent(candidate));
    } catch {
      // Ошибки сети/тайм-аута не кэшируем: при следующей попытке сеть может работать.
      return { definition: null, offline: true };
    }
    if (res.status === 404) continue;
    if (!res.ok) return { definition: null, offline: true };
    const definitions = formatDefinitions(res.json);
    if (definitions.length === 0) continue;
    writeCache(word, definitions);
    return found({ word, definitions, source: 'wiktionary' });
  }
  // Если локальный словарь не загрузился, «слова нет» утверждать нельзя — это сбой сети.
  if (localDictionary === null) return { definition: null, offline: true };
  writeCache(word, []);
  return { definition: null, offline: false };
}
