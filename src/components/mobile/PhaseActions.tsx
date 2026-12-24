import { useEffect, useState } from 'react';
import { nowOrSim } from '../../shared/tripPresence';
import { travelPhase } from '../../utils/travelPhase';
import type { SectionId } from './sections';

export type TravelTarget = SectionId | 'night';
const suggestions: Record<
  ReturnType<typeof travelPhase>,
  [string, TravelTarget, string, TravelTarget, string]
> = {
  planning: ['Prima di partire', 'packing', 'Valigia', 'bookings', 'Prenotazioni'],
  departure: ['Partenza da Malpensa', 'flights', 'Voli', 'wallet', 'Documenti'],
  transfer: ['Scalo a Pechino', 'show', 'Traduci', 'flights', 'Coincidenza'],
  arrival: ['Arrivo a Incheon', 'map', 'Mappa', 'accommodations', 'Alloggio'],
  four: ['In quattro a Seul', 'itinerary', 'Programma', 'group', 'Il gruppo'],
  change: ['Oggi riparte Pietro', 'flights', 'Voli', 'group', 'Il gruppo'],
  three: ['In tre a Seul', 'itinerary', 'Programma', 'expenses', 'Spese'],
  night: ['Stasera a Seul', 'night', 'Torna a casa', 'group', 'Il gruppo'],
  checkout: ['Partenza da Incheon', 'accommodations', 'Check-out', 'flights', 'Volo'],
  beijing: ['Scalo a Pechino', 'show', 'Traduci', 'flights', 'Volo per Milano'],
  return: ['Rientro a Milano', 'flights', 'Arrivo', 'wallet', 'Biglietti'],
  memories: ['Dopo il viaggio', 'recap', 'Ricordi', 'expenses', 'Saldi'],
};

export function PhaseActions({ onGo, now }: { onGo: (id: TravelTarget) => void; now?: number }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const [time, setTime] = useState(nowOrSim);
  useEffect(() => {
    if (now !== undefined) return;
    const id = window.setInterval(() => setTime(nowOrSim()), 60000);
    return () => window.clearInterval(id);
  }, [now]);
  if (!online)
    return (
      <section className="ms-phase" aria-label="Offline">
        <strong>Senza rete</strong>
        <div>
          <button onClick={() => onGo('scheda')}>Scheda viaggio</button>
          <button onClick={() => onGo('wallet')}>Wallet</button>
        </div>
      </section>
    );
  const [title, a, first, b, second] = suggestions[travelPhase(now ?? time)];
  return (
    <section className="ms-phase" aria-label={title}>
      <strong>{title}</strong>
      <div>
        <button onClick={() => onGo(a)}>{first}</button>
        <button onClick={() => onGo(b)}>{second}</button>
      </div>
    </section>
  );
}
