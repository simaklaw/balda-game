/**
 * Проверка Origin WebSocket-клиента по списку разрешённых.
 * Элемент списка — точный Origin («https://simaklaw.github.io») или маска поддоменов
 * («https://*.games.s3.yandex.net»): совпадает схема и любое непустое число поддоменов слева.
 * Площадки отдают игру из iframe на поддомене с меняющимся именем, поэтому маски нужны.
 */
export function originMatches(origin: string, allowed: readonly string[]): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  for (const entry of allowed) {
    if (entry === origin) return true;
    const star = entry.indexOf('://*.');
    if (star < 0) continue;
    const scheme = entry.slice(0, star + 1); // «https:»
    const suffix = entry.slice(star + 4); // «.games.s3.yandex.net»
    if (url.protocol !== scheme) continue;
    if (url.hostname.length > suffix.length && url.hostname.endsWith(suffix)) return true;
  }
  return false;
}
