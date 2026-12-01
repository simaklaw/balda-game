import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDefinitions, lookupWord, stripHtml } from '../src/dict/definitions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stripHtml', () => {
  it('убирает теги и раскодирует entities', () => {
    expect(stripHtml('<b>отряд</b>')).toBe('отряд');
    expect(stripHtml('то, что <a href="./слово">строится</a>')).toBe('то, что строится');
    expect(stripHtml('медведь &amp; волк')).toBe('медведь & волк');
    expect(stripHtml('&quot;ёлка&quot;')).toBe('"ёлка"');
    expect(stripHtml('&lt;скобки&gt;')).toBe('<скобки>');
    expect(stripHtml('a&nbsp;&nbsp;b')).toBe('a b');
    expect(stripHtml('<style>.x{color:red}</style>текст')).toBe('текст');
  });

  it('схлопывает пробелы и может вернуть пустую строку', () => {
    expect(stripHtml('  несколько   пробелов  ')).toBe('несколько пробелов');
    expect(stripHtml('<br/>')).toBe('');
  });
});

describe('formatDefinitions', () => {
  it('достаёт русские толкования и дедуплицирует', () => {
    const api = {
      ru: [
        {
          partOfSpeech: 'существительное',
          definitions: [{ definition: 'небольшой <b>отряд</b>' }, { definition: '' }, { definition: 'небольшой отряд' }],
        },
        { definitions: [{ definition: 'объект <a href="/wiki/x">строительства</a>' }] },
      ],
      en: [{ definitions: [{ definition: 'squad' }] }],
    };
    expect(formatDefinitions(api)).toEqual(['небольшой отряд', 'объект строительства']);
  });

  it('защита от мусорного ответа', () => {
    expect(formatDefinitions(null)).toEqual([]);
    expect(formatDefinitions('строка')).toEqual([]);
    expect(formatDefinitions({})).toEqual([]);
    expect(formatDefinitions({ en: [{ definitions: [{ definition: 'x' }] }] })).toEqual([]);
    expect(
      formatDefinitions({ ru: [null, { definitions: null }, { definitions: [null, { definition: 5 }, { definition: 'тест' }] }] }),
    ).toEqual(['тест']);
  });

  it('ограничивает количество и длину толкований', () => {
    const six = { ru: [{ definitions: [1, 2, 3, 4, 5, 6].map((n) => ({ definition: 'определение ' + n })) }] };
    expect(formatDefinitions(six)).toHaveLength(4);

    const long = { ru: [{ definitions: [{ definition: 'д'.repeat(1200) }] }] };
    const truncated = formatDefinitions(long)[0] ?? '';
    expect(truncated).toHaveLength(900);
    expect(truncated.endsWith('…')).toBe(true);
  });
});

describe('lookupWord', () => {
  it('возвращает null, а не выбрасывает ошибку при сетевом сбое', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unavailable')));
    await expect(lookupWord('неизвестное')).resolves.toBeNull();
  });

  it('сначала использует локальные данные, сохраняет варианты и запрашивает Wiktionary для пропуска', async () => {
    vi.stubGlobal('document', { baseURI: 'https://balda.example/game/' });
    const cache = new Map([['balda.def.слово', JSON.stringify(['устаревший ответ Wiktionary'])]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => cache.get(key) ?? null,
      setItem: (key: string, value: string) => cache.set(key, value),
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/dict/definitions.json')) {
        return {
          ok: true,
          json: async () => ({ слово: ['локальное толкование', 'второй вариант'] }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ru: [{ definitions: [{ definition: 'Толкование из API' }] }] }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(lookupWord('СЛОВО')).resolves.toEqual({
      word: 'слово',
      definitions: ['локальное толкование', 'второй вариант'],
      source: 'efremova',
    });
    await expect(lookupWord('запасное')).resolves.toEqual({
      word: 'запасное',
      definitions: ['Толкование из API'],
      source: 'wiktionary',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(String(fetchMock.mock.calls[1]?.[0]))).toContain('/api/rest_v1/page/definition/запасное');
  });
});
