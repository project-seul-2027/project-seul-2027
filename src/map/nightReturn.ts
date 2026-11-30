import type { MetroRouteResult } from '../data/metroRouter';
import { OFFICIAL_METRO_LINE_DATA } from '../data/seoulMetroOfficialData';
import { routeDeadline, taxiEstimateBetween, type TaxiEstimate } from '../utils/routeCost';

export type NightMetroDecision = {
  state: 'possible' | 'tight' | 'past' | 'unknown';
  departBy: string | null;
  minutesLeft: number | null;
  lineName: string | null;
};

/** Gli orari sono per linea, non per stazione: il margine riduce il rischio, non conferma la corsa. */
export function nightMetroDecision(route: MetroRouteResult | null, now: number, marginMinutes = 10): NightMetroDecision {
  if (!route?.reachable || route.segments.some(segment => !OFFICIAL_METRO_LINE_DATA[segment.line.id]))
    return { state: 'unknown', departBy: null, minutesLeft: null, lineName: null };
  const deadline = routeDeadline(route, now);
  if (!deadline) return { state: 'unknown', departBy: null, minutesLeft: null, lineName: null };
  const safeMinute = ((deadline.departBy - marginMinutes) % 1440 + 1440) % 1440;
  const departBy = `${String(Math.floor(safeMinute / 60)).padStart(2, '0')}:${String(safeMinute % 60).padStart(2, '0')}`;
  const minutesLeft = deadline.minutesLeft - marginMinutes;
  return {
    state: minutesLeft < 0 ? 'past' : minutesLeft <= 30 ? 'tight' : 'possible',
    departBy,
    minutesLeft,
    lineName: deadline.lineName
  };
}

export function nightTaxiEstimate(origin: [number, number], destination: [number, number], now: number): TaxiEstimate {
  const korea = new Date(now + 9 * 3_600_000);
  return taxiEstimateBetween(origin, destination, korea.getUTCHours() * 60 + korea.getUTCMinutes());
}
