import React, { useEffect, useMemo, useState } from 'react';
import { categoryIconSvg } from './map/categoryIcons';
import { takeSharedPlace } from '../native/tripActions';
import { useQuickIntent } from '../utils/quickIntent';
import { useMediaQuery } from '../pwa';
import { createPortal } from 'react-dom';
import {
  Bookmark, CalendarPlus, Check, ChevronDown, CircleAlert, ExternalLink, Loader2, LocateFixed, Map as MapIcon, MapPin, Navigation, Pencil, Plus, Search, SlidersHorizontal, ThumbsDown, ThumbsUp, Trash2, X
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ITINERARY_DAYS, MAP_LOCATIONS, getNaverMapSearchUrl } from '../data/tripData';
import { addStopToDay, useItineraryLive } from '../services/itineraryLiveService';
import { haversineMeters } from '../data/metroRouter';
import type { TravelerSlotId } from '../shared/travelerProfile';
import { isSlot } from '../types/expenses';
import {
  PLACE_CATEGORIES, PLACE_PRIORITIES, categoryOf, directionsUrl, isShortLink, parseSharedText, placeScore, priorityOf, sortPlaces,
  type PlaceCategory, type PlacePriority, type SharedPlace
} from '../shared/places';
import { activeShare, formatDistance } from '../shared/groupLive';
import { currentPosition, useGroupLive } from './group/groupLiveStore';
import { focusPlace, markVisited, removePlace, savePlace, updatePlace, usePlaces, vote } from './places/placesStore';
import { PLACE_ID_PREFIX } from './places/placeLocation';
import { LocationPicker } from './places/LocationPicker';
import { geocodeAddress, type GeocodeHit } from '../utils/geocode';
import { useSwipeTabs } from '../utils/useSwipeTabs';

const NEAR_RADIUS_M = 1500;

type Mode = 'all' | 'todo' | 'near' | 'done';
const MODES: { id: Mode; label: string }[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'todo', label: 'Da fare' },
  { id: 'near', label: 'Vicino a noi' },
  { id: 'done', label: 'Visitati' }
];

interface Shared {
  title: string;
  text: string;
  url: string;
}

/* ---------- Aggiunta / modifica ---------- */

const PlaceSheet: React.FC<{ onClose: () => void; shared?: Shared | null; place?: SharedPlace | null; myUid: string; mySlot: TravelerSlotId }> = ({
  onClose, shared, place, myUid, mySlot
}) => {
  const initial = useMemo(() => (shared ? parseSharedText([shared.text, shared.url].filter(Boolean).join('\n'), shared.title) : null), [shared]);
  const [paste, setPaste] = useState(shared ? [shared.title, shared.text, shared.url].filter(Boolean).join('\n') : '');
  const [name, setName] = useState(place?.name ?? initial?.name ?? '');
  const [link, setLink] = useState(place?.link ?? initial?.url ?? '');
  const [category, setCategory] = useState<PlaceCategory>(place?.category ?? 'food');
  const [priority, setPriority] = useState<PlacePriority>(place?.priority ?? 'nice');
  const [note, setNote] = useState(place?.note ?? '');
  const [address, setAddress] = useState(place?.address ?? '');
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number; source: string } | null>(
    place ? { lat: place.lat, lng: place.lng, source: 'Posizione già salvata' } : initial?.lat != null && initial.lng != null ? { lat: initial.lat, lng: initial.lng, source: 'Trovata nel link' } : null
  );
  const [nearId, setNearId] = useState('');
  const [busy, setBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const seoulPlaces = useMemo(
    () => MAP_LOCATIONS.filter((l) => l.city === 'Seul' || l.city === 'Dintorni / Gite').sort((a, b) => a.italianName.localeCompare(b.italianName)),
    []
  );

  const onPaste = (v: string) => {
    setPaste(v);
    const p = parseSharedText(v);
    if (p.url) setLink(p.url);
    if (p.name && !name.trim()) setName(p.name);
    if (p.lat != null && p.lng != null) setCoords({ lat: p.lat, lng: p.lng, source: 'Trovata nel link' });
  };

  const useGps = async () => {
    setError(null);
    setGpsBusy(true);
    try {
      const [lat, lng] = await currentPosition();
      setCoords({ lat, lng, source: 'La tua posizione adesso' });
      setNearId('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGpsBusy(false);
    }
  };

  const searchAddress = async () => {
    setError(null);
    setHits([]);
    if (address.trim().length < 3) return setError('Scrivi l’indirizzo (almeno qualche lettera) e poi tocca Cerca.');
    setSearching(true);
    try {
      const found = await geocodeAddress(address, name);
      if (found.length === 0) setError('Nessun risultato per questo indirizzo: prova con il nome della via e il quartiere, oppure usa il GPS.');
      setHits(found);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const pickHit = (h: GeocodeHit) => {
    setCoords({ lat: h.lat, lng: h.lng, source: h.precise ? 'Trovata dall’indirizzo: controlla il segnaposto' : 'Posizione approssimata: sposta il segnaposto sul punto giusto' });
    setNearId('');
    setHits([]);
  };

  const pickNear = (id: string) => {
    setNearId(id);
    const p = MAP_LOCATIONS.find((l) => l.id === id);
    if (p) setCoords({ lat: p.lat, lng: p.lng, source: `Vicino a ${p.italianName || p.name} (approssimata)` });
  };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Scrivi il nome del posto.');
    if (link.trim() && !/^https?:\/\//i.test(link.trim())) return setError('Il link deve iniziare con http:// o https://.');
    setBusy(true);
    try {
      // Indirizzo scritto ma mai cercato: provo io a trovarlo
      let where = coords;
      if (!where && address.trim().length >= 3) {
        const found = await geocodeAddress(address, name).catch(() => []);
        if (found[0]) {
          // Il servizio può sbagliare di centinaia di metri: prima di salvare si controlla il segnaposto sulla mappa
          setCoords({ lat: found[0].lat, lng: found[0].lng, source: 'Trovata dall’indirizzo (da controllare)' });
          setBusy(false);
          return setError('Ho trovato una posizione dall’indirizzo: controlla sulla mappa che il segnaposto sia giusto (puoi trascinarlo), poi tocca di nuovo Aggiungi.');
        }
      }
      if (!where) {
        setBusy(false);
        return setError('Manca la posizione: cerca l’indirizzo, usa il GPS, incolla un link con le coordinate o scegli un luogo vicino.');
      }
      const input = { name, category, priority, lat: where.lat, lng: where.lng, address, link, note };
      if (place) await updatePlace(place.id, input);
      else await savePlace(myUid, mySlot, input);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Non sono riuscito a salvare il posto.');
      setBusy(false);
    }
  };

  const input = 'w-full min-h-[48px] rounded-xl bg-[#152231] px-3 text-sm text-white placeholder:text-slate-400 outline-none transition-shadow focus-visible:shadow-[inset_0_0_0_1.5px_#52d9e6]';
  const label = 'mb-2 block text-[13px] font-semibold text-slate-200';
  return createPortal(
    <div className="place-sheet-overlay fixed inset-0 z-[10000] flex items-end justify-center bg-black/65 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={place ? 'Modifica il posto' : 'Nuovo posto'} data-testid="place-sheet">
      <div className="place-sheet-panel flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-[#0a1119] shadow-[0_-12px_40px_rgba(0,0,0,0.38)] sm:max-w-lg sm:rounded-2xl">
        <div className="shrink-0 border-b border-white/[0.08] px-5 pb-3 pt-3 sm:pt-5">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-bold tracking-[-0.02em] text-white">{place ? 'Modifica luogo' : 'Aggiungi un luogo'}</h2>
              <p className="mt-0.5 text-xs text-slate-400">Condividilo con il gruppo.</p>
            </div>
            <button type="button" onClick={onClose} className="place-sheet-action flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6]" aria-label="Chiudi"><X className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5 overscroll-contain">
          {!place && (
            <label className="block">
              <span className={label}>Link o testo condiviso <span className="font-normal text-slate-400">· facoltativo</span></span>
              <textarea value={paste} onChange={(e) => onPaste(e.target.value)} rows={2} placeholder="Incolla da Naver, Google Maps o Instagram" className={`${input} resize-none py-3`} data-testid="place-paste" />
              {link && isShortLink(link) && <span className="mt-1.5 block text-xs leading-relaxed text-slate-400">Il link breve non include la posizione: puoi aggiungerla qui sotto.</span>}
            </label>
          )}
          <label className="block">
            <span className={label}>Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="es. Ramen di Mangwon" className={input} data-testid="place-name" />
          </label>
          <div>
            <span className={label}>Tipo di luogo</span>
            <div className="places-category-strip -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {PLACE_CATEGORIES.map((c) => (
                <button key={c.id} type="button" onClick={() => setCategory(c.id)} aria-pressed={category === c.id} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6] ${category === c.id ? 'bg-[#52d9e6] text-[#04242a]' : 'bg-[#152231] text-slate-300 hover:bg-[#1c2c3c]'}`} data-testid={`place-cat-${c.id}`}>
                  <span className="inline-flex" dangerouslySetInnerHTML={{ __html: categoryIconSvg(c.id, 14) }} />{c.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Priorità</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#152231] p-1">
              {PLACE_PRIORITIES.map((p) => (
                <button key={p.id} type="button" onClick={() => setPriority(p.id)} aria-pressed={priority === p.id} className={`min-h-10 rounded-lg px-1 text-[11.5px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6] ${priority === p.id ? 'bg-[#223449] text-white' : 'text-slate-400 hover:text-white'}`} data-testid={`place-pri-${p.id}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Posizione</span>
            <div className="grid grid-cols-1 gap-2">
              <div className="flex gap-2">
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void searchAddress(); } }}
                  maxLength={200}
                  autoComplete="street-address"
                  enterKeyHint="search"
                  placeholder="Indirizzo (es. 12 Wausan-ro, Mapo-gu)"
                  aria-label="Indirizzo"
                  className={`${input} flex-1 min-w-0`}
                  data-testid="place-address"
                />
                <button type="button" onClick={searchAddress} disabled={searching} className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#52d9e6] transition-colors hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6] disabled:opacity-60" data-testid="place-address-search">
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Cerca
                </button>
              </div>
              {hits.length > 0 && (
                <ul className="rounded-xl border border-slate-700 divide-y divide-slate-800 overflow-hidden" aria-label="Risultati della ricerca" data-testid="place-address-hits">
                  {hits.map((h, i) => (
                    <li key={`${h.lat},${h.lng},${i}`}>
                      <button type="button" onClick={() => pickHit(h)} className="w-full min-h-[48px] px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 flex items-start gap-2">
                        <MapPin className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" /> <span className="leading-snug">{h.label}{!h.precise && <span className="block text-[10.5px] text-amber-300 mt-0.5">Zona approssimata, non il civico esatto</span>}</span>
                      </button>
                    </li>
                  ))}
                  <li className="px-3 py-1.5 text-[10px] text-slate-500">Ricerca: © OpenStreetMap</li>
                </ul>
              )}
              <button type="button" onClick={useGps} disabled={gpsBusy} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-[#52d9e6] transition-colors hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6] disabled:opacity-60" data-testid="place-loc-gps">
                {gpsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />} Sono qui adesso
              </button>
              <select value={nearId} onChange={(e) => pickNear(e.target.value)} className={`${input} appearance-auto`} aria-label="Scegli un luogo vicino" data-testid="place-loc-near">
                <option value="">Oppure: è vicino a…</option>
                {seoulPlaces.map((p) => <option key={p.id} value={p.id}>{p.italianName || p.name}</option>)}
              </select>
            </div>
            <p className={`mt-2 flex items-center gap-1.5 text-xs leading-relaxed ${coords ? 'text-[#8fd9cc]' : 'text-slate-400'}`} data-testid="place-coords">
              {coords ? <><Check className="w-3.5 h-3.5" /> {coords.source}</> : 'Nessuna posizione scelta'}
            </p>
            {coords && (
              <div className="mt-2 space-y-1.5">
                <LocationPicker lat={coords.lat} lng={coords.lng} onChange={(lat, lng) => setCoords({ lat, lng, source: 'Segnaposto spostato a mano' })} />
                <p className="text-xs leading-relaxed text-slate-400">Controlla che il segnaposto sia sul posto giusto. Gli indirizzi coreani possono essere approssimati: trascina il segnaposto se serve.</p>
              </div>
            )}
          </div>
          <label className="block">
            <span className={label}>Link <span className="font-normal text-slate-400">· facoltativo</span></span>
            <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={500} inputMode="url" placeholder="https://…" className={input} data-testid="place-link" />
          </label>
          <label className="block">
            <span className={label}>Nota <span className="font-normal text-slate-400">· facoltativa</span></span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="es. Chiude alle 21, si paga solo in contanti" className={input} data-testid="place-note" />
          </label>
          {error && <p role="alert" className="flex gap-2 rounded-xl bg-amber-300/[0.08] px-3 py-2.5 text-xs leading-relaxed text-amber-100"><CircleAlert className="h-4 w-4 shrink-0 text-amber-300" />{error}</p>}
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-white/[0.08] px-5 pt-3" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
          <button type="button" onClick={onClose} className="place-sheet-action min-h-12 rounded-xl bg-[#152231] text-sm font-semibold text-slate-200 transition-colors hover:bg-[#1c2c3c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6]">Annulla</button>
          <button type="button" onClick={save} disabled={busy} className="place-sheet-action flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#52d9e6] text-sm font-bold text-[#04242a] transition-colors hover:bg-[#73e2eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6] disabled:cursor-not-allowed disabled:opacity-50" data-testid="place-save">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {place ? 'Salva luogo' : 'Aggiungi luogo'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ---------- Schermata ---------- */

export const PlacesView: React.FC<{ onShowMap: () => void; onRoute?: (destinationId: string) => void }> = ({ onShowMap, onRoute }) => {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { user, travelers } = useAuth();
  const slot: TravelerSlotId | null = user && isSlot(user.travelerId) ? user.travelerId : null;
  const bySlot = useMemo(() => Object.fromEntries(travelers.map((t) => [t.id, t])), [travelers]);
  const { places, ready, error } = usePlaces();
  const g = useGroupLive();
  const [mode, setMode] = useState<Mode>(()=> {
    try {return MODES.find(m=>m.id===sessionStorage.getItem('seul:places-mode'))?.id ?? 'all'}catch{return 'all'}
  });
  useEffect(()=>{try{sessionStorage.setItem('seul:places-mode',mode)}catch{}},[mode]);
  const [cat, setCat] = useState<PlaceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ place?: SharedPlace | null; shared?: Shared | null } | null>(null);
  const [promotePlace, setPromotePlace] = useState<SharedPlace | null>(null);
  const [promoteDayId, setPromoteDayId] = useState<number>(1);
  const [promoteTime, setPromoteTime] = useState<string>('Sera');
  const [promoteNote, setPromoteNote] = useState<string>('');
  const { daysForPlace } = useItineraryLive();
  // Pulsante + → Luogo
  useEffect(()=>{
    const receive=()=>{
      if(sheet)return;
      const shared=takeSharedPlace();
      if(shared)setSheet({shared:{...shared,url:''}});
    };
    receive();
    window.addEventListener('seul:shared-place',receive);
    return ()=>window.removeEventListener('seul:shared-place',receive);
  },[sheet]);
  useQuickIntent('place', () => setSheet({}));
  const [gps, setGps] = useState<[number, number] | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const modeIds = useMemo(() => MODES.map((m) => m.id), []);
  const { swipeProps, animClass, animKey } = useSwipeTabs(modeIds, mode, setMode, { disabled: !!sheet || !!promotePlace });

  // Apertura dal menù "Condividi" del telefono (Android) o da ?add=1
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const title = p.get('title') ?? '';
    const fragment = new URLSearchParams(location.hash.slice(1));
    const text = fragment.get('share')?.slice(0,2000) || p.get('text') || '';
    const url = p.get('url') ?? '';
    if (!(title || text || url || p.get('add') === '1')) return;
    setSheet({ shared: title || text || url ? { title, text, url } : null });
    for (const k of ['title', 'text', 'url', 'add']) p.delete(k);
    if(fragment.has('share')) p.delete('widget');
    const qs = p.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${fragment.has('share')?'':location.hash}`);
  }, []);

  // Punti di riferimento per "vicino a noi": la mia posizione e quella degli amici che la condividono
  const refs = useMemo(() => {
    const list: { label: string; p: [number, number] }[] = [];
    const mine = g.myPos ?? gps;
    if (mine) list.push({ label: 'te', p: mine });
    for (const d of g.live) {
      const sh = activeShare(d, now);
      if (sh && d.slot !== slot) list.push({ label: bySlot[d.slot]?.name ?? 'un amico', p: [sh.lat, sh.lng] });
    }
    return list;
  }, [g.myPos, g.live, gps, slot, bySlot, now]);

  const nearest = (pl: SharedPlace) => {
    let best: { label: string; m: number } | null = null;
    for (const r of refs) {
      const m = haversineMeters(r.p, [pl.lat, pl.lng]);
      if (!best || m < best.m) best = { label: r.label, m };
    }
    return best;
  };

  const list = useMemo(() => {
    let l = sortPlaces(places);
    if (cat !== 'all') l = l.filter((p) => p.category === cat);
    if (mode === 'todo') l = l.filter((p) => !p.visited);
    if (mode === 'done') l = l.filter((p) => p.visited);
    if (mode === 'near') {
      l = l
        .map((p) => ({ p, n: nearest(p) }))
        .filter((x) => x.n && x.n.m <= NEAR_RADIUS_M && !x.p.visited)
        .sort((a, b) => a.n!.m - b.n!.m)
        .map((x) => x.p);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      l = l.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.address?.toLowerCase().includes(q) ?? false) ||
          (p.note?.toLowerCase().includes(q) ?? false)
      );
    }
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, cat, mode, refs, searchQuery]);

  const locate = async () => {
    setGpsError(null);
    try {
      setGps(await currentPosition());
    } catch (err) {
      setGpsError((err as Error).message);
    }
  };

  const showOnMap = (id: string) => {
    focusPlace(id);
    onShowMap();
  };

  if (!user) return null;
  if (!slot) {
    return (
      <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/60 text-sm text-slate-300 space-y-1" data-testid="places-no-slot">
        <div className="font-bold text-white">Scegli il tuo posto nel gruppo</div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Per condividere e votare i luoghi serve un posto nel gruppo. Lo trovi nel profilo, alla voce Partecipanti.
        </p>
      </div>
    );
  }
  const openPromote = (p: SharedPlace) => {
    const existingDays = daysForPlace(p.id);
    setPromotePlace(p);
    setPromoteDayId(existingDays[0] ?? 1);
    setPromoteTime(p.category === 'night' || p.category === 'food' ? 'Sera' : 'Pomeriggio');
    setPromoteNote(p.note ?? '');
  };

  const portals = (
    <>
      {promotePlace &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Aggiungi luogo all'itinerario"
            className="fixed inset-0 z-[10000] bg-black/70 flex items-end sm:items-center justify-center sm:p-6"
            onClick={() => setPromotePlace(null)}
            data-keep-style
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void addStopToDay(promoteDayId, {
                  placeId: promotePlace.id,
                  name: promotePlace.name,
                  time: promoteTime.trim() || 'Extra',
                  note: promoteNote.trim(),
                  lat: promotePlace.lat,
                  lng: promotePlace.lng,
                  addedBySlot: slot
                });
                setPromotePlace(null);
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#0a1119] border border-white/10 p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
              data-keep-style
              data-testid="promote-place-sheet"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">Metti nell’itinerario</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{promotePlace.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPromotePlace(null)}
                  aria-label="Chiudi"
                  className="h-11 w-11 rounded-lg text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label htmlFor="promote-day" className="block text-xs text-slate-300 mb-1">Giorno del viaggio</label>
                <select
                  id="promote-day"
                  value={promoteDayId}
                  onChange={(e) => setPromoteDayId(Number(e.target.value))}
                  className="w-full min-h-11 rounded-xl bg-[#152231] border border-white/10 px-3 text-sm text-white focus:outline-none focus:border-[#52d9e6]"
                >
                  {ITINERARY_DAYS.map((d) => (
                    <option key={d.id} value={d.id}>
                      Giorno {d.id + 1} ({d.dateStr.replace(' 2027', '')}) · {d.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="promote-time" className="block text-xs text-slate-300 mb-1">Momento / Orario</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {['Mattina', 'Pranzo', 'Pomeriggio', 'Sera', '20:00'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPromoteTime(preset)}
                      className={`min-h-9 px-3 rounded-lg text-xs font-medium ${
                        promoteTime === preset ? 'bg-[#52d9e6] text-[#04242a] font-semibold' : 'bg-[#152231] text-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="promote-time"
                  type="text"
                  value={promoteTime}
                  onChange={(e) => setPromoteTime(e.target.value)}
                  maxLength={30}
                  placeholder="Es. 19:30 o Dopo cena"
                  className="w-full min-h-11 rounded-xl bg-[#152231] border border-white/10 px-3 text-sm text-white focus:outline-none focus:border-[#52d9e6]"
                />
              </div>

              <div>
                <label htmlFor="promote-note" className="block text-xs text-slate-300 mb-1">Nota per il gruppo (facoltativa)</label>
                <input
                  id="promote-note"
                  type="text"
                  value={promoteNote}
                  onChange={(e) => setPromoteNote(e.target.value)}
                  maxLength={200}
                  placeholder="Es. consigliato per il pollo fritto"
                  className="w-full min-h-11 rounded-xl bg-[#152231] border border-white/10 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#52d9e6]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 min-h-11 rounded-xl bg-[#52d9e6] hover:bg-[#6ae2ee] text-[#04242a] text-sm font-semibold"
                  data-testid="promote-place-confirm"
                >
                  Aggiungi al Giorno {promoteDayId + 1}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {sheet && <PlaceSheet onClose={() => setSheet(null)} shared={sheet.shared} place={sheet.place} myUid={user.id} mySlot={slot} />}
    </>
  );

  if (!isDesktop) {
    const activeCatLabel = cat === 'all' ? 'Tipo' : categoryOf(cat).label;
    return (
      <div {...swipeProps} data-testid="places-view">
        <div className="flex items-center justify-between gap-3 pb-2">
          <p className="text-[13.5px] text-[#97a5b9] leading-snug min-w-0">
            <strong className="text-[#eaf0f6] font-semibold tabular-nums">{places.length}</strong> salvati · in viola sulla mappa
          </p>
          <button
            type="button"
            onClick={() => setSheet({})}
            style={{ borderRadius: 12 }}
            className="min-h-11 px-4 bg-[#52d9e6] text-[#04242a] text-[14px] font-semibold inline-flex items-center gap-1.5 shrink-0"
            data-testid="place-add"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} /> Aggiungi
          </button>
        </div>

        <div className="ms-seg" role="tablist" aria-label="Filtra per stato">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              data-testid={`place-filter-${m.id}`}
            >
              {m.id === 'near' ? 'Vicino' : m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 mt-2">
          <label className="ms-find flex-1 min-w-0">
            <Search className="w-4 h-4" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca un luogo…"
              aria-label="Cerca un luogo"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Pulisci ricerca"
                className="p-1 text-[#97a5b9] hover:text-[#eaf0f6]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => setCatOpen((v) => !v)}
            aria-expanded={catOpen}
            style={{
              borderRadius: 10,
              background: cat !== 'all' ? 'rgba(82, 217, 230, 0.16)' : 'var(--ms-fill)',
              color: cat !== 'all' ? '#52d9e6' : '#eaf0f6'
            }}
            className="min-h-11 px-3 text-[13.5px] font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{activeCatLabel}</span>
          </button>
        </div>

        <div
          className="grid transition-[grid-template-rows] duration-200 ease-out"
          style={{ gridTemplateRows: catOpen ? '1fr' : '0fr' }}
        >
          <div className="overflow-hidden">
            <div className="places-category-strip flex gap-1.5 overflow-x-auto pt-3 pb-1" role="group" aria-label="Filtra per tipo">
              <button
                type="button"
                onClick={() => setCat('all')}
                aria-pressed={cat === 'all'}
                style={{
                  borderRadius: 10,
                  background: cat === 'all' ? '#52d9e6' : 'var(--ms-fill)',
                  color: cat === 'all' ? '#04242a' : '#eaf0f6'
                }}
                className="min-h-9 px-3 text-[13px] font-medium shrink-0 whitespace-nowrap"
              >
                Tutti i tipi
              </button>
              {PLACE_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  aria-pressed={cat === c.id}
                  style={{
                    borderRadius: 10,
                    background: cat === c.id ? '#52d9e6' : 'var(--ms-fill)',
                    color: cat === c.id ? '#04242a' : '#eaf0f6'
                  }}
                  className="min-h-9 px-3 text-[13px] font-medium shrink-0 whitespace-nowrap inline-flex items-center gap-1.5"
                  data-testid={`place-filter-cat-${c.id}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {mode === 'near' && (
          <div
            className="mt-3 pl-3 py-1 space-y-2 text-[13.5px] text-[#eaf0f6]"
            style={{ borderLeft: '2px solid #52d9e6' }}
            data-testid="place-near-info"
          >
            {refs.length === 0 ? (
              <>
                <p className="text-[#97a5b9]">Serve la tua posizione o quella di un amico attiva.</p>
                <button
                  type="button"
                  onClick={locate}
                  style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                  className="min-h-11 px-3.5 text-[14px] font-semibold text-[#52d9e6] inline-flex items-center gap-2"
                >
                  <LocateFixed className="w-4 h-4" /> Usa la mia posizione
                </button>
              </>
            ) : (
              <p className="text-[#97a5b9]">Entro {formatDistance(NEAR_RADIUS_M)} da {refs.map((r) => r.label).join(', ')}.</p>
            )}
            {gpsError && <p className="text-[#fbbf24]" role="alert">{gpsError}</p>}
          </div>
        )}

        {error && <p className="mt-3 text-[13px] text-[#fbbf24] flex gap-1.5" role="alert"><CircleAlert className="w-4 h-4 shrink-0 mt-0.5" />{error}</p>}
        {!ready && <p className="mt-4 text-[14px] text-[#97a5b9] flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carico i posti…</p>}
        {ready && list.length === 0 && (
          <div className="mt-4 border-t border-[rgba(234,240,246,0.11)] py-8 text-center text-[14px] text-[#97a5b9]" data-testid="places-empty">
            {places.length === 0 ? 'Nessun luogo salvato. Aggiungi il primo!' : 'Nessun luogo con questi filtri.'}
          </div>
        )}

        <ul key={animKey} className={`mt-3 divide-y divide-[rgba(234,240,246,0.11)] border-t border-[rgba(234,240,246,0.11)] ${animClass}`}>
          {list.map((p) => {
            const c = categoryOf(p.category);
            const pr = priorityOf(p.priority);
            const mine = p.votes[slot];
            const ups = Object.entries(p.votes).filter(([, v]) => v === 'up');
            const downs = Object.entries(p.votes).filter(([, v]) => v === 'down');
            const n = nearest(p);
            const open = expandedId === p.id;
            const authorRaw = p.addedBySlot === slot ? 'te' : bySlot[p.addedBySlot]?.name ?? 'gruppo';
            const author = authorRaw === 'te' ? 'te' : authorRaw.split(/\s+/)[0] || authorRaw;
            const dayNums = daysForPlace(p.id);

            return (
              <li key={p.id} className={`py-4 ${p.visited ? 'opacity-70' : ''}`} data-testid="place-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-[18px] font-medium text-[#eaf0f6] leading-snug truncate">
                        {p.name}
                      </h3>
                    </div>
                    <p className="text-[13px] text-[#97a5b9] mt-1 leading-snug tabular-nums">
                      {c.label}
                      {p.priority === 'must' && <> · <span className="text-[#a78bfa] font-medium">{pr.label}</span></>}
                      {' · '}di {author}
                      {n && <> · <span className="text-[#52d9e6]">a {formatDistance(n.m)}</span></>}
                      {dayNums.length > 0 && (
                        <> · <span className="text-[#52d9e6] font-medium">Giorno {dayNums.map((d) => d + 1).join(', ')}</span></>
                      )}
                      {p.visited && <> · <span className="text-[#52d9e6]">Visitato</span></>}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => vote(p.id, slot, mine === 'up' ? null : 'up')}
                    aria-pressed={mine === 'up'}
                    style={{
                      borderRadius: 10,
                      background: mine === 'up' ? '#52d9e6' : 'var(--ms-fill)',
                      color: mine === 'up' ? '#04242a' : '#eaf0f6'
                    }}
                    className="min-h-10 px-3 text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 tabular-nums"
                    data-testid="place-vote-up"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>{ups.length}</span>
                  </button>
                </div>

                {p.note && <p className="text-[14px] text-[#c3cfdd] mt-1.5 leading-snug">{p.note}</p>}
                {p.address && <p className="text-[13px] text-[#97a5b9] mt-1 leading-snug">{p.address}</p>}

                <div className="mt-3 flex items-center gap-2">
                  {onRoute && (
                    <button
                      type="button"
                      onClick={() => onRoute(`${PLACE_ID_PREFIX}${p.id}`)}
                      style={{ borderRadius: 12 }}
                      className="flex-1 min-h-11 px-3.5 bg-[#52d9e6] text-[#04242a] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
                      data-testid="place-route"
                    >
                      <Navigation className="w-3.5 h-3.5" /> Portami lì
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => showOnMap(p.id)}
                    style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                    className={`${onRoute ? '' : 'flex-1'} min-h-11 px-3.5 text-[#eaf0f6] text-[14px] font-medium inline-flex items-center justify-center gap-1.5`}
                    data-testid="place-on-map"
                  >
                    <MapIcon className="w-3.5 h-3.5 text-[#52d9e6]" /> Mappa
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : p.id)}
                    aria-expanded={open}
                    aria-label="Altre azioni"
                    style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                    className="min-h-11 px-3 text-[#eaf0f6] text-[13.5px] font-medium inline-flex items-center justify-center gap-1 shrink-0"
                  >
                    <span>Altro</span>
                    <ChevronDown className={`w-4 h-4 text-[#97a5b9] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                <div
                  className="grid transition-[grid-template-rows] duration-200 ease-out"
                  style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
                >
                  <div className="overflow-hidden">
                    <div className="pt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openPromote(p)}
                        style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                        className="min-h-11 px-3 text-[13.5px] font-medium text-[#eaf0f6] inline-flex items-center justify-center gap-1.5"
                        data-testid="place-promote-itinerary"
                      >
                        <CalendarPlus className="w-3.5 h-3.5 text-[#52d9e6]" /> Nell’itinerario
                      </button>
                      <button
                        type="button"
                        onClick={() => markVisited(p.id, !p.visited)}
                        aria-pressed={p.visited}
                        style={{
                          borderRadius: 10,
                          background: p.visited ? 'rgba(82, 217, 230, 0.16)' : 'var(--ms-fill)',
                          color: p.visited ? '#52d9e6' : '#eaf0f6'
                        }}
                        className="min-h-11 px-3 text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5"
                        data-testid="place-visited"
                      >
                        <Check className="w-3.5 h-3.5" /> {p.visited ? 'Visitato' : 'Segna visitato'}
                      </button>
                      <a
                        href={getNaverMapSearchUrl({ lat: p.lat, lng: p.lng, name: p.name })}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                        className="min-h-11 px-3 text-[13.5px] font-medium text-[#eaf0f6] inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#52d9e6]" /> Naver Map
                      </a>
                      <a
                        href={directionsUrl(p)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                        className="min-h-11 px-3 text-[13.5px] font-medium text-[#eaf0f6] inline-flex items-center justify-center gap-1.5"
                      >
                        <Navigation className="w-3.5 h-3.5 text-[#52d9e6]" /> Indicazioni
                      </a>
                      {p.link && (
                        <a
                          href={p.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                          className="min-h-11 px-3 text-[13.5px] font-medium text-[#eaf0f6] inline-flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#97a5b9]" /> Apri link
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => vote(p.id, slot, mine === 'down' ? null : 'down')}
                        aria-pressed={mine === 'down'}
                        style={{
                          borderRadius: 10,
                          background: mine === 'down' ? 'rgba(244, 114, 182, 0.18)' : 'var(--ms-fill)',
                          color: mine === 'down' ? '#f472b6' : '#eaf0f6'
                        }}
                        className="min-h-11 px-3 text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 tabular-nums"
                        data-testid="place-vote-down"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" /> Passo · {downs.length}
                      </button>
                      {p.addedBy === user.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSheet({ place: p })}
                            style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                            className="min-h-11 px-3 text-[13.5px] font-medium text-[#eaf0f6] inline-flex items-center justify-center gap-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[#97a5b9]" /> Modifica
                          </button>
                          <button
                            type="button"
                            onClick={() => removePlace(p.id)}
                            style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                            className="min-h-11 px-3 text-[13.5px] font-medium text-[#fca5a5] inline-flex items-center justify-center gap-1.5"
                            data-testid="place-delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Elimina
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {portals}
      </div>
    );
  }

  const chip = (active: boolean) => `motion-choice shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border ${active ? 'bg-violet-400 text-slate-950 border-violet-300' : 'bg-slate-900 text-slate-300 border-slate-700'}`;
  return (
    <div {...swipeProps} className="space-y-4" data-testid="places-view">
      <header className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-white font-display flex items-center gap-2"><Bookmark className="w-5 h-5 text-violet-300" /> Luoghi condivisi</h2>
          <p className="text-xs text-slate-400 mt-1 leading-snug">Posti scoperti per strada o su Instagram, fuori dall’itinerario. Compaiono in viola sulla mappa.</p>
        </div>
        <button type="button" onClick={() => setSheet({})} className="min-h-[44px] px-4 rounded-2xl bg-violet-400 text-slate-950 text-sm font-bold flex items-center gap-1.5 shrink-0" data-testid="place-add">
          <Plus className="w-4 h-4" /> Aggiungi
        </button>
      </header>

      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filtra per stato">
        {MODES.map((m) => (
          <button key={m.id} type="button" onClick={() => setMode(m.id)} aria-pressed={mode === m.id} className={chip(mode === m.id)} data-testid={`place-filter-${m.id}`}>{m.label}</button>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filtra per tipo">
        <button type="button" onClick={() => setCat('all')} aria-pressed={cat === 'all'} className={chip(cat === 'all')}>Tutti i tipi</button>
        {PLACE_CATEGORIES.map((c) => (
          <button key={c.id} type="button" onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={chip(cat === c.id)} data-testid={`place-filter-cat-${c.id}`}><span className="inline-flex align-middle mr-1" dangerouslySetInnerHTML={{ __html: categoryIconSvg(c.id, 14) }} />{c.label}</button>
        ))}
      </div>

      {mode === 'near' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300 space-y-2" data-testid="place-near-info">
          {refs.length === 0 ? (
            <>
              <p>Per vedere cosa c’è vicino serve la tua posizione (o quella di un amico che la condivide).</p>
              <button type="button" onClick={locate} className="min-h-[44px] px-4 rounded-xl bg-slate-800 text-cyan-100 font-semibold flex items-center gap-2"><LocateFixed className="w-4 h-4" /> Usa la mia posizione</button>
            </>
          ) : (
            <p>Entro {formatDistance(NEAR_RADIUS_M)} da: {refs.map((r) => r.label).join(', ')}.</p>
          )}
          {gpsError && <p className="text-amber-300" role="alert">{gpsError}</p>}
        </div>
      )}

      {error && <p className="text-xs text-amber-300 flex gap-1.5" role="alert"><CircleAlert className="w-4 h-4 shrink-0" />{error}</p>}
      {!ready && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carico i posti…</p>}
      {ready && list.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400" data-testid="places-empty">
          {places.length === 0 ? 'Nessun posto salvato. Trovato qualcosa di interessante? Aggiungilo!' : 'Nessun posto con questi filtri.'}
        </div>
      )}

      <ul key={animKey} className={`space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3 ${animClass}`}>
        {list.map((p) => {
          const c = categoryOf(p.category);
          const pr = priorityOf(p.priority);
          const mine = p.votes[slot];
          const ups = Object.entries(p.votes).filter(([, v]) => v === 'up');
          const downs = Object.entries(p.votes).filter(([, v]) => v === 'down');
          const n = nearest(p);
          const names = (arr: [string, string | undefined][]) => arr.map(([s]) => bySlot[s]?.name ?? s).join(', ');
          return (
            <li key={p.id} className={`motion-place-card rounded-2xl border p-3.5 ${p.visited ? 'border-slate-800 bg-slate-900/40 opacity-75' : 'border-violet-500/30 bg-violet-500/5'}`} data-testid="place-card">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${c.color}33`, color: c.color }} dangerouslySetInnerHTML={{ __html: categoryIconSvg(c.id, 18) }} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white leading-tight">{p.name}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {c.label} · <span className={p.priority === 'must' ? 'text-violet-300 font-semibold' : ''}>{pr.label}</span> · di {p.addedBySlot === slot ? 'te' : bySlot[p.addedBySlot]?.name ?? 'un amico'}
                    {n && <> · <span className="text-cyan-300">a {formatDistance(n.m)} da {n.label}</span></>}
                    {daysForPlace(p.id).length > 0 && (
                      <> · <span className="text-[#52d9e6] font-semibold">Giorno {daysForPlace(p.id).map((d) => d + 1).join(', ')}</span></>
                    )}
                  </p>
                  {p.address && <p className="text-xs text-slate-300 mt-1.5 leading-snug flex items-start gap-1"><MapPin className="w-3.5 h-3.5 text-violet-300 shrink-0 mt-px" /> {p.address}</p>}
                  {p.note && <p className="text-xs text-slate-300 mt-1.5 leading-snug">{p.note}</p>}
                </div>
                {p.addedBy === user.id && (
                  <div className="flex shrink-0">
                    <button type="button" onClick={() => setSheet({ place: p })} className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center" aria-label="Modifica"><Pencil className="w-4 h-4" /></button>
                    <button type="button" onClick={() => removePlace(p.id)} className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-rose-300 flex items-center justify-center" aria-label="Elimina" data-testid="place-delete"><Trash2 className="w-4 h-4" /></button>
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-3">
              {(ups.length > 0 || downs.length > 0) ? (
                <p className="min-w-0 flex-1 text-[11px] text-slate-500 leading-snug">
                  {ups.length > 0 && <>Ci stanno: {names(ups)}. </>}{downs.length > 0 && <>Passano: {names(downs)}.</>} Punteggio {placeScore(p) > 0 ? '+' : ''}{placeScore(p)}.
                </p>
              ) : <span className="flex-1" />}
              <div className="shrink-0 flex gap-1.5">
                <button type="button" onClick={() => vote(p.id, slot, mine === 'up' ? null : 'up')} aria-pressed={mine === 'up'} title={names(ups) || 'Nessun voto'} className={`min-h-[34px] px-3 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 ${mine === 'up' ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-200'}`} data-testid="place-vote-up">
                  <ThumbsUp className="w-3.5 h-3.5" /> Ci sto · {ups.length}
                </button>
                <button type="button" onClick={() => vote(p.id, slot, mine === 'down' ? null : 'down')} aria-pressed={mine === 'down'} title={names(downs) || 'Nessun voto'} className={`min-h-[34px] px-3 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 ${mine === 'down' ? 'bg-rose-400 text-slate-950' : 'bg-slate-800 text-slate-200'}`} data-testid="place-vote-down">
                  <ThumbsDown className="w-3.5 h-3.5" /> Passo · {downs.length}
                </button>
              </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => showOnMap(p.id)} className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-violet-200 text-[13px] font-semibold flex items-center justify-center gap-1.5" data-testid="place-on-map"><MapIcon className="w-3.5 h-3.5" /> Mappa</button>
                <a href={getNaverMapSearchUrl({ lat: p.lat, lng: p.lng, name: p.name })} target="_blank" rel="noopener noreferrer" className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-emerald-200 text-[13px] font-semibold flex items-center justify-center gap-1.5"><ExternalLink className="w-3.5 h-3.5" /> Naver</a>
                {onRoute && (
                  <button type="button" onClick={() => onRoute(`${PLACE_ID_PREFIX}${p.id}`)} className="min-h-[44px] px-3 rounded-xl bg-cyan-500 text-slate-950 text-[14px] font-bold flex items-center justify-center gap-1.5 col-span-2" data-testid="place-route">
                    <Navigation className="w-3.5 h-3.5" /> Portami lì
                  </button>
                )}
                <a href={directionsUrl(p)} target="_blank" rel="noopener noreferrer" className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-cyan-200 text-[13px] font-semibold flex items-center justify-center gap-1.5"><Navigation className="w-3.5 h-3.5" /> Indicazioni</a>
                {p.link && (
                  <a href={p.link} target="_blank" rel="noopener noreferrer" className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-slate-200 text-[13px] font-semibold flex items-center justify-center gap-1.5"><ExternalLink className="w-3.5 h-3.5" /> Link</a>
                )}
                <button
                  type="button"
                  onClick={() => openPromote(p)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-800 text-[#52d9e6] text-[13px] font-semibold flex items-center justify-center gap-1.5"
                  data-testid="place-promote-itinerary"
                >
                  <CalendarPlus className="w-3.5 h-3.5" /> Nell’itinerario
                </button>
                <button type="button" onClick={() => markVisited(p.id, !p.visited)} aria-pressed={p.visited} className={`motion-visited min-h-[44px] px-3 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 ${p.visited ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-800 text-slate-200'}`} data-testid="place-visited">
                  <Check className="w-3.5 h-3.5" /> {p.visited ? 'Visitato' : 'Segna visitato'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {portals}
    </div>
  );
};

export default PlacesView;
