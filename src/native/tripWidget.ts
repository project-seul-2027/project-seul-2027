export const MEETUP_AT = Date.parse('2027-03-01T10:00:00+01:00');
export type WidgetDay = { date: string; title: string };
export function tripWidgetState(now: number, days: WidgetDay[]) {
  const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(now));
  if (now < MEETUP_AT) return { phase: 'countdown', value: String(Math.floor((MEETUP_AT - now) / 86_400_000)), label: 'giorni al viaggio', title: 'Si parte per Seul', page: 'today' };
  const index = days.findIndex(day => day.date === localDate);
  if (index >= 0) return { phase: 'trip', value: String(index + 1), label: `giorno ${index + 1} di ${days.length}`, title: days[index].title, page: 'itinerary' };
  return { phase: 'memories', value: 'Seul', label: 'Il nostro viaggio', title: 'Rivivi i ricordi', page: 'recap' };
}
