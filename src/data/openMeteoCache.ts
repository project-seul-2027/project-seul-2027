/** One cache for all Open-Meteo callers (Oggi, Meteo and Mappa). */
const FRESH_MS = 60 * 60_000;
const ERROR_PAUSE_MS = 5 * 60_000;
const STALE_MS = 3 * 60 * 60_000;
const RATE_LIMIT_MS = 60 * 60_000;
const PREFIX = 'seul:open-meteo:v1:';
const COOLDOWN_KEY = `${PREFIX}cooldown`;
const failureKey = (key: string) => `${key}:retry`;
const fresh = (at: number) => at <= Date.now() && Math.floor(at / FRESH_MS) === Math.floor(Date.now() / FRESH_MS);

type Entry<T> = { at: number; value: T };
export type CachedResult<T> = { value: T; stale: boolean };

const memory = new Map<string, string>();
const pending = new Map<string, Promise<CachedResult<unknown>>>();

function read(key: string): string | null {
  try { return localStorage.getItem(key) ?? memory.get(key) ?? null; }
  catch { return memory.get(key) ?? null; }
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* Private mode or full storage. */ }
}

function cached<T>(key: string): Entry<T> | null {
  try {
    const entry = JSON.parse(read(key) ?? 'null') as Entry<T> | null;
    return entry && Number.isFinite(entry.at) && entry.value != null ? entry : null;
  } catch { return null; }
}

function retryAt(response: Response): number {
  const header = response.headers.get('Retry-After');
  const seconds = Number(header);
  const parsed = header && Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(header ?? '');
  return Number.isFinite(parsed) ? Math.max(Date.now() + 15 * 60_000, parsed) : Date.now() + RATE_LIMIT_MS;
}

export function fetchOpenMeteo<T>(
  key: string,
  url: string,
  parse: (json: any) => T,
  _refresh = false
): Promise<CachedResult<T>> {
  const storageKey = `${PREFIX}${key}`;
  const entry = cached<T>(storageKey);
  const age = entry ? Date.now() - entry.at : Infinity;
  if (entry && fresh(entry.at)) {
    return Promise.resolve({ value: entry.value, stale: false });
  }

  const existing = pending.get(storageKey);
  if (existing) return existing as Promise<CachedResult<T>>;

  const cooldown = Math.max(Number(read(COOLDOWN_KEY) ?? 0), Number(read(failureKey(storageKey)) ?? 0));
  if (Date.now() < cooldown) {
    if (entry && age < STALE_MS) return Promise.resolve({ value: entry.value, stale: true });
    return Promise.reject(new Error('Limite temporaneo del meteo: riprova più tardi.'));
  }

  const run = async (): Promise<CachedResult<T>> => {
    // Another browser tab may have filled the cache while this tab waited for its lock.
    const latest = cached<T>(storageKey);
    if (latest && fresh(latest.at)) return { value: latest.value, stale: false };
    const paused = Math.max(Number(read(COOLDOWN_KEY) ?? 0), Number(read(failureKey(storageKey)) ?? 0));
    if (Date.now() < paused || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      if (latest && Date.now() - latest.at < STALE_MS) return { value: latest.value, stale: true };
      throw new Error('Meteo temporaneamente non disponibile.');
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (response.status === 429) {
        write(COOLDOWN_KEY, String(retryAt(response)));
        throw new Error('Limite temporaneo del meteo: riprova più tardi.');
      }
      if (!response.ok) throw new Error(`Servizio meteo non disponibile (${response.status}).`);
      const value = parse(await response.json());
      write(storageKey, JSON.stringify({ at: Date.now(), value } satisfies Entry<T>));
      return { value, stale: false };
    } catch (error) {
      write(failureKey(storageKey), String(Date.now() + ERROR_PAUSE_MS));
      if (entry && Date.now() - entry.at < STALE_MS) return { value: entry.value, stale: true };
      throw error;
    }
  };
  // Web Locks serializes same-origin tabs; localStorage shares the resulting forecast.
  const work = typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request(storageKey, run)
    : run();
  const request = work.finally(() => pending.delete(storageKey));
  pending.set(storageKey, request as Promise<CachedResult<unknown>>);
  return request;
}
