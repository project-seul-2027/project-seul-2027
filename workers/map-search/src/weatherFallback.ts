/** Keyless weather backup. Only the four trip locations are accepted. */
const LOCATIONS: Record<string, string> = {
  seoul: '37.5665,126.9780',
  incheon: '37.4602,126.4407',
  suwon: '37.2636,127.0286',
  beijing: '39.9042,116.4074'
};
const CACHE_SECONDS = 45 * 60;
const memory = new Map<string, { until: number; data: unknown }>();
const pending = new Map<string, Promise<unknown>>();
const failedUntil = new Map<string, number>();
class AccessLimitedError extends Error {}

export async function wttrBackup(locationId: string, requestUrl: string): Promise<unknown> {
  const coordinates = LOCATIONS[locationId];
  if (!coordinates) throw new Error('Unknown weather location');

  const saved = memory.get(locationId);
  if (saved && saved.until > Date.now()) return saved.data;

  const edgeCache = (globalThis as typeof globalThis & { caches?: { default: Cache } }).caches?.default;
  const cacheUrl = new URL('/weather-fallback/cache', requestUrl);
  cacheUrl.searchParams.set('location', locationId);
  const cacheKey = new Request(cacheUrl);
  if (edgeCache) {
    const hit = await edgeCache.match(cacheKey);
    if (hit) return hit.json();
  }
  if ((failedUntil.get(locationId) ?? 0) > Date.now()) throw new Error('Weather backup cooling down');

  const existing = pending.get(locationId);
  if (existing) return existing;
  const work = (async () => {
    let lastError: unknown;
    for (const host of ['wttr.is', 'wttr.in']) {
      try {
        const response = await fetch(`https://${host}/${coordinates}?format=j1`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7_000)
        });
        if ([403, 429].includes(response.status)) throw new AccessLimitedError(`wttr HTTP ${response.status}`);
        if (!response.ok) throw new Error(`wttr HTTP ${response.status}`);
        const json = await response.json() as Record<string, unknown>;
        const content = (json.data && typeof json.data === 'object' ? json.data : json) as Record<string, unknown>;
        if (!Array.isArray(content.current_condition) || !content.current_condition[0] ||
            !Array.isArray(content.weather) || !content.weather[0]) throw new Error('Incomplete wttr response');
        memory.set(locationId, { until: Date.now() + CACHE_SECONDS * 1000, data: content });
        if (edgeCache) {
          await edgeCache.put(cacheKey, new Response(JSON.stringify(content), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` }
          })).catch(() => {});
        }
        return content;
      } catch (error) {
        lastError = error;
        if (error instanceof AccessLimitedError) break;
      }
    }
    failedUntil.set(locationId, Date.now() + 5 * 60_000);
    throw lastError ?? new Error('Weather backup unavailable');
  })();
  pending.set(locationId, work);
  try { return await work; }
  finally { pending.delete(locationId); }
}
