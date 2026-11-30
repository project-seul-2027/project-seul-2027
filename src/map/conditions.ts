import { watchWeatherRefresh } from '../data/weatherRefresh';
import { useEffect, useState } from 'react';
import { fetchAirQuality, type AirQuality } from '../data/airQuality';
import { WEATHER_LOCATIONS, fetchLiveWeather, type LiveWeatherData } from '../data/weatherData';

export interface MapCondition {
  kind: 'air' | 'rain';
  text: string;
}

let cache: { at: number; air: AirQuality | null; weather: LiveWeatherData | null } | null = null;

/** Messaggi da dare a chi cammina: mascherina se l'aria è scarsa, ombrello se sta per piovere. */
export function conditionsFrom(air: AirQuality | null, weather: LiveWeatherData | null): MapCondition[] {
  const out: MapCondition[] = [];
  if (weather && !weather.isStale) {
    const soon = weather.hourly.slice(0, 3);
    const raining = weather.current.precipitationMm > 0.1;
    const likely = soon.some((h) => h.precipitationProbability >= 60);
    if (raining) out.push({ kind: 'rain', text: 'Sta piovendo: ombrello' });
    else if (likely) out.push({ kind: 'rain', text: 'Pioggia nelle prossime ore: ombrello' });
  }
  if (air && !air.isStale && air.level >= 2) out.push({ kind: 'air', text: `Aria ${air.labelIt.toLowerCase()} (PM2,5 ${air.pm25}): mascherina FFP2` });
  return out;
}

/** Aria e pioggia a Seul: stessa cache oraria delle altre pagine, solo in primo piano. */
export function useMapConditions(enabled: boolean): MapCondition[] {
  const [items, setItems] = useState<MapCondition[]>(() => (cache ? conditionsFrom(cache.air, cache.weather) : []));
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      const seoul = WEATHER_LOCATIONS[0];
      const [air, weather] = await Promise.all([
        fetchAirQuality(seoul.lat, seoul.lng).catch(() => null),
        fetchLiveWeather(seoul).catch(() => null)
      ]);
      cache = { at: Date.now(), air, weather };
      if (!cancelled) setItems(conditionsFrom(air, weather));
    };
    const stop = watchWeatherRefresh(() => { void load(); });
    return () => {
      cancelled = true;
      stop();
    };
  }, [enabled]);
  return items;
}
