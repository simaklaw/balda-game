import { describe, expect, it } from 'vitest';
import { originMatches } from '../src/origin';

const LIST = ['https://simaklaw.github.io', 'https://*.games.s3.yandex.net', 'https://*.vk-apps.com'];

describe('originMatches', () => {
  it('точное совпадение', () => {
    expect(originMatches('https://simaklaw.github.io', LIST)).toBe(true);
    expect(originMatches('https://simaklaw.github.io.evil.com', LIST)).toBe(false);
  });
  it('маска поддоменов: любой поддомен, но не сам домен и не похожий', () => {
    expect(originMatches('https://app-123.games.s3.yandex.net', LIST)).toBe(true);
    expect(originMatches('https://a.b.games.s3.yandex.net', LIST)).toBe(true);
    expect(originMatches('https://games.s3.yandex.net', LIST)).toBe(false);
    expect(originMatches('https://evilgames.s3.yandex.net', LIST)).toBe(false);
    expect(originMatches('https://x.games.s3.yandex.net.evil.com', LIST)).toBe(false);
  });
  it('схема обязана совпасть', () => {
    expect(originMatches('http://app-1.games.s3.yandex.net', LIST)).toBe(false);
  });
  it('мусор не проходит', () => {
    expect(originMatches('null', LIST)).toBe(false);
    expect(originMatches('', LIST)).toBe(false);
  });
});
