import { OfflineAvailability } from './mobile/TravelReady';
import React, { useMemo, useState } from 'react';
import { CalendarDays, Hotel, MapPin, Phone, Plane, Navigation } from 'lucide-react';
import { ACCOMMODATIONS, FLIGHTS_SCHEDULE, ITINERARY_DAYS, MAP_LOCATIONS } from '../data/tripData';
import { EMERGENCY_NUMBERS } from '../data/koreanHelp';
import { DEFAULT_HOME_ID, loadHomeId, stopsOfDay, tripDayAt } from '../map/tripToday';
import { SOS_SNAPSHOT_KEY } from './SosView';
import { loadGroupContacts } from '../services/tripCardSnapshot';
import { QuickMeetupSheet } from './QuickMeetupSheet';
import { SeoulHomeCard } from './SeoulHomeCard';
import { useItineraryLive } from '../services/itineraryLiveService';
import { useSwipeTabs } from '../utils/useSwipeTabs';

const DAY_IDS = ITINERARY_DAYS.map((d) => d.id);

const HEADING: React.CSSProperties = { fontFamily: 'Outfit, system-ui, sans-serif' };
const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';

const telHref = (n: string) => `tel:${n.replace(/[^+\d]/g, '')}`;

/**
 * Su desktop resta una scheda morbida; su telefono diventa una sezione piatta a filetto (--ms-line)
 * senza card annidate e senza icone decorative nel titolo.
 */
const Card: React.FC<{ title: string; icon: React.ReactNode; testId: string; children: React.ReactNode }> = ({
  title,
  icon,
  testId,
  children
}) => (
  <section
    data-testid={testId}
    className="border-t border-[rgba(234,240,246,0.11)] pt-5 lg:border-0 lg:rounded-xl lg:bg-[rgba(96,150,214,0.13)] lg:px-5 lg:py-5"
  >
    <h2 className="flex items-center gap-2 text-[20px] lg:text-base font-medium lg:font-semibold text-[#eaf0f6]" style={HEADING}>
      <span className="max-lg:hidden text-[#52d9e6]" aria-hidden="true">{icon}</span>
      {title}
    </h2>
    <div className="mt-3 space-y-3">{children}</div>
  </section>
);

const Line: React.FC<{ label?: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="text-[14.5px] leading-relaxed text-[#eaf0f6]">
    {label && <span className="block text-[12.5px] font-medium text-[#97a5b9]">{label}</span>}
    {children}
  </div>
);

const KoreanText: React.FC<{ text: string }> = ({ text }) => (
  <span lang="ko" className="block break-keep text-[16px] font-medium text-[#eaf0f6]">{text}</span>
);

const readSosContact = (): { contactName: string; contactPhone: string; insurance: string } => {
  try {
    const raw = JSON.parse(localStorage.getItem(SOS_SNAPSHOT_KEY) || 'null') as Record<string, unknown> | null;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    return { contactName: str(raw?.contactName), contactPhone: str(raw?.contactPhone), insurance: str(raw?.insurance) };
  } catch {
    return { contactName: '', contactPhone: '', insurance: '' };
  }
};

export const TripCardView: React.FC = () => {
  const today = tripDayAt();
  const [dayId, setDayId] = useState<number>(today?.id ?? ITINERARY_DAYS[0].id);
  const [meetupOpen, setMeetupOpen] = useState(false);
  const { swipeProps, animClass, animKey } = useSwipeTabs(DAY_IDS, dayId, setDayId, { disabled: meetupOpen });
  const { byDay } = useItineraryLive();
  const day = ITINERARY_DAYS.find((d) => d.id === dayId) ?? ITINERARY_DAYS[0];
  const liveDay = byDay[day.id];
  const stops = useMemo(() => stopsOfDay(day), [day]);

  const homeId = loadHomeId() ?? DEFAULT_HOME_ID;
  const home = MAP_LOCATIONS.find((l) => l.id === homeId) ?? null;
  const homeAcc = ACCOMMODATIONS.find((a) => a.id === homeId) ?? null;
  const sos = useMemo(readSosContact, []);
  const group = useMemo(loadGroupContacts, []);

  return (
    <div {...swipeProps} className="mx-auto w-full max-w-2xl space-y-5 pb-10 lg:max-w-none lg:px-0" data-testid="trip-card">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="sr-only" style={HEADING}>Scheda viaggio</h1>
          <OfflineAvailability />
        </div>
        <button
          type="button"
          onClick={() => setMeetupOpen(true)}
          style={{ borderRadius: 12, background: '#52d9e6' }}
          className={`alloggi-tap inline-flex min-h-11 shrink-0 items-center gap-2 px-4 text-[14px] font-semibold text-[#04242a] ${FOCUS_RING}`}
        >
          <Navigation className="h-4 w-4" aria-hidden="true" /> Ritrovo
        </button>
      </header>

      {/* Selettore giorno scorrevole senza barra di scorrimento visibile */}
      <div role="radiogroup" aria-label="Giorno" className="flex min-w-0 gap-2 overflow-x-auto scrollbar-none pb-1">
        {ITINERARY_DAYS.map((d) => {
          const selected = d.id === day.id;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setDayId(d.id)}
              style={{
                borderRadius: 10,
                background: selected ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))'
              }}
              className={`alloggi-tap min-h-11 shrink-0 px-3.5 text-[13.5px] whitespace-nowrap ${FOCUS_RING} ${
                selected ? 'font-semibold text-[#04242a]' : 'text-[#eaf0f6]'
              }`}
            >
              {d.dayOfWeek.slice(0, 3)} {d.dateStr.replace(' 2027', '').replace('marzo', 'mar')}
            </button>
          );
        })}
      </div>

      <div key={animKey} className={`space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0 ${animClass}`}>
        <Card title={day.title} icon={<CalendarDays className="h-4 w-4" />} testId="trip-card-program">
          {liveDay?.note && (
            <p
              style={{ borderLeft: '2px solid #52d9e6' }}
              className="pl-3 text-[14px] text-[#eaf0f6] leading-snug"
              data-testid="trip-card-day-note"
            >
              <strong className="text-[#52d9e6] font-semibold">Nota del gruppo:</strong> {liveDay.note}
            </p>
          )}
          {day.schedule && day.schedule.length > 0 ? (
            <ol className="divide-y divide-[rgba(234,240,246,0.08)]">
              {day.schedule.map((item, i) => {
                const st = liveDay?.stopStates[`s_${i}`];
                return (
                  <li
                    key={`${item.time}-${i}`}
                    className={`py-2.5 first:pt-0 last:pb-0 grid grid-cols-[4.25rem_1fr] gap-3 text-[14.5px] ${
                      st === 'skipped' ? 'opacity-50 line-through' : ''
                    }`}
                  >
                    <span className={`tabular-nums ${item.isHighlight ? 'font-semibold text-[#52d9e6]' : 'text-[#97a5b9]'}`}>
                      {item.time}
                    </span>
                    <span className={item.isHighlight ? 'font-medium text-[#eaf0f6]' : 'text-[#c3cfdd]'}>
                      {item.activity}
                      {st === 'done' && <span className="ml-1.5 text-[12.5px] font-semibold text-[#52d9e6]">· fatta</span>}
                      {st === 'moved' && <span className="ml-1.5 text-[12.5px] font-semibold text-[#fbbf24]">· spostata</span>}
                      {item.notes && <span className="block text-[13px] text-[#97a5b9] mt-0.5">{item.notes}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <ul className="space-y-1.5 text-[14.5px] text-[#c3cfdd]">
              {(day.bulletPoints ?? []).map((b) => (
                <li key={b} className="flex gap-2.5">
                  <span className="text-[#52d9e6]">·</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}

          {(liveDay?.addedStops.length ?? 0) > 0 && (
            <div className="pt-3 border-t border-[rgba(234,240,246,0.11)] space-y-2">
              <p className="text-[13px] font-semibold text-[#52d9e6]">Tappe extra del gruppo</p>
              <ol className="space-y-2">
                {liveDay!.addedStops.map((st) => {
                  const status = liveDay!.stopStates[`a_${st.id}`];
                  return (
                    <li
                      key={st.id}
                      className={`grid grid-cols-[4.25rem_1fr] gap-3 text-[14.5px] ${
                        status === 'skipped' ? 'opacity-50 line-through' : ''
                      }`}
                    >
                      <span className="tabular-nums text-[#52d9e6] font-medium">{st.time || 'Extra'}</span>
                      <span className="text-[#c3cfdd]">
                        <strong className="font-semibold text-[#eaf0f6]">{st.name}</strong>
                        {status === 'done' && <span className="ml-1.5 text-[12.5px] font-semibold text-[#52d9e6]">· fatta</span>}
                        {st.note && <span className="block text-[13px] text-[#97a5b9]">{st.note}</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </Card>

        <Card title="Tappe e indirizzi" icon={<MapPin className="h-4 w-4" />} testId="trip-card-stops">
          {stops.length === 0 ? (
            <p className="text-[14px] text-[#97a5b9]">Nessuna tappa in Corea per questo giorno.</p>
          ) : (
            <div className="divide-y divide-[rgba(234,240,246,0.11)]">
              {stops.map((s) => (
                <div key={s.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <Line label={s.district}>
                    <span className="font-semibold text-[#eaf0f6]">{s.italianName}</span>
                  </Line>
                  {s.koreanName && <KoreanText text={s.koreanName} />}
                  {s.koreanAddress && <KoreanText text={s.koreanAddress} />}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Alloggio" icon={<Hotel className="h-4 w-4" />} testId="trip-card-home">
          {home ? (
            <div className="space-y-2.5">
              <Line label="Casa di riferimento">
                <span className="font-semibold text-[#eaf0f6]">{home.italianName}</span>
              </Line>
              {home.koreanName && <KoreanText text={home.koreanName} />}
              {home.koreanAddress && <KoreanText text={home.koreanAddress} />}
              {homeAcc?.metroWalk && <Line label="Metro">{homeAcc.metroWalk}</Line>}
              <SeoulHomeCard variant="compact" />
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[14px] text-[#97a5b9]">Nessun alloggio impostato sulla mappa.</p>
              <SeoulHomeCard variant="compact" />
            </div>
          )}
        </Card>

        <Card title="Voli" icon={<Plane className="h-4 w-4" />} testId="trip-card-flights">
          <div className="divide-y divide-[rgba(234,240,246,0.11)]">
            {FLIGHTS_SCHEDULE.map((leg) => (
              <div key={leg.id} className="py-3 first:pt-0 last:pb-0 text-[14.5px] text-[#c3cfdd] space-y-0.5">
                <p className="font-semibold text-[#eaf0f6]">
                  {leg.departureAirportCode} → {leg.arrivalAirportCode} · {leg.flightNumber.replace(/\s*\(indicativo\)/i, '')}
                </p>
                <p className="tabular-nums">
                  Partenza: {leg.departureDate.replace(' 2027', '')} {leg.departureTime} ({leg.departureTerminal})
                </p>
                <p className="tabular-nums">
                  Arrivo: {leg.arrivalDate.replace(' 2027', '')} {leg.arrivalTime} ({leg.arrivalTerminal})
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Contatti" icon={<Phone className="h-4 w-4" />} testId="trip-card-contacts">
          <div className="divide-y divide-[rgba(234,240,246,0.11)]">
            {EMERGENCY_NUMBERS.map((n) => (
              <a
                key={n.number}
                href={telHref(n.number)}
                className={`flex min-h-12 items-center justify-between gap-3 text-[15px] text-[#eaf0f6] ${FOCUS_RING}`}
              >
                <span>{n.label}</span>
                <span className="font-semibold tabular-nums text-[#52d9e6]">{n.number}</span>
              </a>
            ))}
          </div>

          {sos.contactName && (
            <div className="pt-3 border-t border-[rgba(234,240,246,0.11)] space-y-1">
              <span className="block text-[12.5px] font-medium text-[#97a5b9]">Contatto personale d’emergenza</span>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] font-semibold text-[#eaf0f6]">{sos.contactName}</span>
                {sos.contactPhone && (
                  <a href={telHref(sos.contactPhone)} className={`min-h-11 inline-flex items-center font-semibold text-[#52d9e6] tabular-nums ${FOCUS_RING}`}>
                    {sos.contactPhone}
                  </a>
                )}
              </div>
              {sos.insurance && <p className="text-[13.5px] text-[#97a5b9]">Polizza: {sos.insurance}</p>}
            </div>
          )}

          <div className="pt-3 border-t border-[rgba(234,240,246,0.11)] space-y-1">
            <span className="block text-[12.5px] font-medium text-[#97a5b9]">Numeri del gruppo</span>
            {group.length === 0 ? (
              <p className="text-[13.5px] text-[#97a5b9]">Apri la pagina Il gruppo con rete per salvarli offline.</p>
            ) : (
              <div className="divide-y divide-[rgba(234,240,246,0.08)]">
                {group.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-3 text-[14.5px]">
                    <div className="min-w-0">
                      <span className="block font-medium text-[#eaf0f6] truncate">{m.name}</span>
                      {m.emergencyPhone && (
                        <span className="block text-[12.5px] text-[#97a5b9] truncate">
                          ICE: {m.emergencyName || 'contatto'} · {m.emergencyPhone}
                        </span>
                      )}
                    </div>
                    {m.phone && (
                      <a href={telHref(m.phone)} className={`min-h-11 inline-flex items-center font-semibold text-[#52d9e6] tabular-nums shrink-0 ${FOCUS_RING}`}>
                        {m.phone}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {meetupOpen && <QuickMeetupSheet stops={stops} onClose={() => setMeetupOpen(false)} />}
    </div>
  );
};

export default TripCardView;
