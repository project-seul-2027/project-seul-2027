// Absolute instants keep the suggestions stable when the device changes zone.
export function travelPhase(now: number) {
  const local = new Date(now + 9 * 3600000);
  const hour = local.getUTCHours();
  const day = local.getUTCDate();
  const before = (iso: string) => now < Date.parse(iso);
  if (before('2027-03-01T00:00+01:00')) return 'planning';
  if (before('2027-03-02T05:35+08:00')) return 'departure';
  if (before('2027-03-02T11:40+09:00')) return 'transfer';
  if (before('2027-03-02T19:00+09:00')) return 'arrival';
  if (before('2027-03-19T05:00+09:00')) {
    if (hour >= 21 || hour < 5) return 'night';
    return day < 10 ? 'four' : day === 10 ? 'change' : 'three';
  }
  if (before('2027-03-19T13:10+09:00')) return 'checkout';
  if (before('2027-03-20T02:15+08:00')) return 'beijing';
  if (before('2027-03-21T00:00+01:00')) return 'return';
  return 'memories';
}

export function matchesTripText(query: string, value: string) {
  const fold = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const target = fold(value);
  return fold(query.trim())
    .split(/\s+/)
    .every((t) => target.includes(t));
}

export function rainPlan(
  now: number,
  forecast: { date: string; probability: number; at: number },
  outdoor: boolean
) {
  const local = new Date(now + 9 * 3600000);
  const tomorrow = new Date(local.getTime() + 86400000).toISOString().slice(0, 10);
  return (
    outdoor &&
    local.getUTCHours() >= 17 &&
    forecast.date === tomorrow &&
    tomorrow >= '2027-03-03' &&
    tomorrow <= '2027-03-18' &&
    forecast.probability >= 60 &&
    now >= forecast.at &&
    now - forecast.at < 3 * 3600000
  );
}
