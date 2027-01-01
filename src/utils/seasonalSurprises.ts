export interface SeasonalSurprise {
  id: 'new-year-2027' | 'niccolo-birthday-2027';
  kind: 'new-year' | 'birthday';
  title: string;
  message: string;
  startsAt: number;
  endsAt: number;
}

// Both occasions take place before the trip: midnight is always Italian time,
// even if the device uses another time zone. These are one-off events for 2027.
const SURPRISES: readonly SeasonalSurprise[] = [
  {
    id: 'new-year-2027',
    kind: 'new-year',
    title: 'Benvenuto, 2027.',
    message: 'È l’anno di Seul. Brindiamo?',
    startsAt: Date.parse('2027-01-01T00:00:00+01:00'),
    endsAt: Date.parse('2027-01-02T00:00:00+01:00'),
  },
  {
    id: 'niccolo-birthday-2027',
    kind: 'birthday',
    title: 'Auguri, Niccolò!',
    message: 'Una candelina, prima di Seul.',
    startsAt: Date.parse('2027-01-06T00:00:00+01:00'),
    endsAt: Date.parse('2027-01-07T00:00:00+01:00'),
  },
];

export function seasonalSurpriseAt(now: number): SeasonalSurprise | null {
  return SURPRISES.find((event) => now >= event.startsAt && now < event.endsAt) ?? null;
}

/** Schedule only the next start/end, rather than polling every second. */
export function nextSeasonalBoundary(now: number): number | null {
  return SURPRISES.flatMap((event) => [event.startsAt, event.endsAt])
    .find((boundary) => boundary > now) ?? null;
}
