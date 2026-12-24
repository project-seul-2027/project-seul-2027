import { useEffect, useMemo, useState } from 'react';
import { ITINERARY_DAYS, MAP_LOCATIONS, type MapLocation } from '../../data/tripData';
import { loadSeoulMetro, type MetroNetwork } from '../../data/seoulMetro';
import { buildSearchIndex, searchLocal, kindLabel } from '../../map/searchIndex';
import { useBookings } from '../../services/bookingsService';
import { usePlaces } from '../places/placesStore';

import { matchesTripText } from '../../utils/travelPhase';

export function TripSearch({
  query,
  hasSections,
  onLocate,
  onDay,
  onBookings,
}: {
  query: string;
  hasSections: boolean;
  onLocate: (place: MapLocation) => void;
  onDay: (id: number) => void;
  onBookings: (id: string) => void;
}) {
  const { places, ready, error } = usePlaces();
  const { bookings } = useBookings();
  const [network, setNetwork] = useState<MetroNetwork | null>();
  useEffect(() => {
    let live = true;
    loadSeoulMetro().then(
      (data) => {
        if (live) setNetwork(data);
      },
      () => {
        if (live) setNetwork(null);
      }
    );
    return () => {
      live = false;
    };
  }, []);
  const index = useMemo(() => buildSearchIndex(MAP_LOCATIONS, places, network ?? null), [places, network]);
  if (query.length < 2) return hasSections ? null : <p>Scrivi almeno due caratteri</p>;
  const matches = (s: string) => matchesTripText(query, s);
  const pins = searchLocal(index, query, null);
  const days = ITINERARY_DAYS.flatMap((day) => {
    const candidates = [
      day.title,
      day.subtitle,
      ...(day.schedule?.map((item) => item.activity) ?? []),
      ...day.locationIds.map((id) => MAP_LOCATIONS.find((loc) => loc.id === id)?.italianName ?? ''),
    ];
    const hit = candidates.find((value) => matches(day.dateStr + ' ' + value));
    if (!hit) return [];
    const detail =
      hit === day.title
        ? ''
        : hit
            .split(/[.;]/)
            .find((part) => matches(part))
            ?.trim();
    return [{ day, detail }];
  });
  const reservations = bookings.filter((item) => matches(item.title));
  const empty = !hasSections && !pins.length && !days.length && !reservations.length;
  function row(key: string, title: string, hint: string, open: () => void) {
    return (
      <button key={key} type="button" className="ms-li text-left" onClick={open}>
        <div className="min-w-0 break-words py-1">
          {title}
          <small className="ms-mute block text-[13px]">{hint}</small>
        </div>
      </button>
    );
  }
  return (
    <>
      {pins.map(({ item }) =>
        row(
          item.loc.id,
          item.loc.italianName,
          [kindLabel(item.kind), item.loc.district].filter(Boolean).join(' · '),
          () => onLocate(item.loc)
        )
      )}
      {days.map(({ day: d, detail }) =>
        row(
          'day' + d.id,
          d.title,
          d.dateStr + ' · ' + (detail && detail.length < 65 ? detail : 'Itinerario'),
          () => onDay(d.id)
        )
      )}
      {reservations.map((b) =>
        row('booking' + b.id, b.title, b.status === 'booked' ? 'Prenotato' : 'Da prenotare', () =>
          onBookings(b.id)
        )
      )}
      {empty && (
        <p className="ms-mute" data-testid="more-empty">
          {network === undefined || !ready ? 'Cerco nel viaggio…' : 'Nessun risultato per «' + query + '»'}
        </p>
      )}
      {(network === null || error) && (
        <small className="ms-mute">Alcuni dati non sono disponibili offline.</small>
      )}
    </>
  );
}
