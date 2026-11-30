import { firebase, isFirebaseConfigured } from '../firebase/client';
import type { LiveWeatherData, WeatherLocation } from './weatherData';
import { parseWttrWeather } from './wttrWeather';

const FRESH_MS = 45 * 60_000;
const STALE_MS = 3 * 60 * 60_000;
const KEY = 'seul:weather-backup:v1:';
const COOLDOWN_KEY = `${KEY}cooldown`;
const pending = new Map<string, Promise<LiveWeatherData>>();

type Saved = { at: number; value: LiveWeatherData };

function saved(locationId: string): Saved | null {
  try {
    const raw = localStorage.getItem(`${KEY}${locationId}`);
    const entry = raw ? JSON.parse(raw) as Saved : null;
    return entry && Number.isFinite(entry.at) && entry.value?.source === 'wttr.in' ? entry : null;
  } catch { return null; }
}

export async function fetchBackupWeather(location: WeatherLocation): Promise<LiveWeatherData> {
  const entry = saved(location.id);
  const age = entry ? Date.now() - entry.at : Infinity;
  if (entry && age < FRESH_MS) return { ...entry.value, isStale: false };
  let coolingDown = false;
  try { coolingDown = Number(localStorage.getItem(COOLDOWN_KEY) ?? 0) > Date.now(); } catch { /* Private mode. */ }
  if (coolingDown) {
    if (entry && age < STALE_MS) return { ...entry.value, isStale: true };
    throw new Error('Backup meteo temporaneamente non disponibile.');
  }

  const existing = pending.get(location.id);
  if (existing) return existing;
  const work = (async () => {
    try {
      const endpoint = import.meta.env.VITE_MAP_SEARCH_URL?.trim().replace(/\/+$/, '');
      const user = isFirebaseConfigured ? firebase().auth.currentUser : null;
      if (!endpoint || !user) throw new Error('Backup meteo non configurato.');
      const response = await fetch(`${endpoint}/weather-fallback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationId: location.id }),
        signal: AbortSignal.timeout(20_000)
      });
      if (!response.ok) throw new Error(`Backup meteo non disponibile (${response.status}).`);
      const result = await response.json() as { data?: unknown };
      const value = parseWttrWeather(result.data, location);
      try { localStorage.setItem(`${KEY}${location.id}`, JSON.stringify({ at: Date.now(), value } satisfies Saved)); } catch { /* Private mode. */ }
      return value;
    } catch (error) {
      try { localStorage.setItem(COOLDOWN_KEY, String(Date.now() + 5 * 60_000)); } catch { /* Private mode. */ }
      if (entry && age < STALE_MS) return { ...entry.value, isStale: true };
      throw error;
    }
  })();
  pending.set(location.id, work);
  try { return await work; }
  finally { pending.delete(location.id); }
}
