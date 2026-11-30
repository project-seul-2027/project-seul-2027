import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { firebase } from '../../firebase/client';
import type { MapLocation } from '../../data/tripData';
import { romanize } from '../../utils/romanize';
import { nightBusNames } from '../../map/nightBus';
import { ArrowLeft, Footprints, Gauge, Shuffle } from 'lucide-react';

type Point = { latitude: number; longitude: number };
type Stop = { name: string; location: { latLng: Point } };
type Ride = { stops?: string[]; headsign?: string; stopCount?: number; transitLine: { name?: string; nameShort?: string; alternatives?: string[]; vehicle: { type: string }; agencies?: { name: string; uri?: string }[] }; stopDetails: { departureStop: Stop; arrivalStop: Stop; departureTime?: string; arrivalTime?: string } };
type Step = { instruction?: string; travelMode: string; distanceMeters?: number; transitDetails?: Ride };
type Route = { board?:number; source?:string; start?:number; end?:number; polyline?: {geoJsonLinestring?: {coordinates: number[][]}}; duration: string; legs: { steps: Step[] }[] };
export type BusRouteSummary = { minutes: number; stops: number; changes: number; walkMeters: number };
const rides = (r: Route) => r.legs.flatMap(l => l.steps.flatMap(s => s.transitDetails ? [s.transitDetails] : []));
const walk = (r: Route) => r.legs.flatMap(l => l.steps).reduce((m,s) => m + (s.travelMode === 'WALK' ? s.distanceMeters || 0 : 0),0);
const minutes = (r: Route) => Math.ceil(parseFloat(r.duration)/60);
const clock = (iso?: string) => iso ? new Intl.DateTimeFormat('it-IT',{timeZone:'Asia/Seoul',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(iso)) : 'Orario non disponibile';
const coords = (s: Stop): [number,number] => [s.location.latLng.latitude,s.location.latLng.longitude];
const lineNames = (ride: Ride, nightOnly = false) => {
  const all = ride.transitLine.alternatives?.length
  ? [...new Set(ride.transitLine.alternatives.filter(Boolean))]
  : [...new Set((ride.transitLine.nameShort || ride.transitLine.name || 'Bus').split(/\s*\/\s*/).filter(Boolean))];
  return nightOnly ? nightBusNames(all) : all;
};
const lineSummary = (ride: Ride, nightOnly = false) => {
  const lines = lineNames(ride, nightOnly);
  return lines.length > 1 ? `${lines[0]} + ${lines.length - 1} ${lines.length === 2 ? 'alternativa' : 'alternative'}` : lines[0];
};
const latinName = (text: string) => {
  const normalized = text.replace(/종로/g, 'Jongno')
    .replace(/(\d+)가/g, ' $1-ga')
    .replace(/역(?![가-힣])/g, ' Station')
    .replace(/동(?![가-힣])/g, '-dong')
    .replace(/구(?![가-힣])/g, '-gu');
  return romanize(normalized).replace(/\b(?:jongro|jongno)(\d+)ga(yeok)?\b/gi, (_, number: string, station: string | undefined) => `Jongno ${number}-ga${station ? ' Station' : ''}`)
    .replace(/\s+/g, ' ').trim()
    .replace(/(^|[\s(])([a-z])/g, (_, space: string, letter: string) => space + letter.toUpperCase());
};
const readable = (text: string) => latinName(text) === text ? text : `${latinName(text)} · ${text}`;
type Props = { origin: MapLocation; dest: MapLocation; map: L.Map | null; focus: (p:[number,number])=>void; fitRoute: (bounds:L.LatLngBounds)=>void; here: [number,number] | null; onEnableGps: () => void; compact?: boolean; nightOnly?: boolean; onSummary?: (summary: BusRouteSummary | null) => void };

export function BusRoutes({origin,dest,map,focus,fitRoute,here,onEnableGps,compact=false,nightOnly=false,onSummary}:Props) {
  const fitRouteRef = useRef(fitRoute);
  fitRouteRef.current = fitRoute;
  const onSummaryRef = useRef(onSummary);
  onSummaryRef.current = onSummary;
  const [timeStatus,setTimeStatus] = useState('');
  const [kakaoLink, setKakaoLink] = useState('');
  const [pref,setPref] = useState('');
  const [revision,refresh] = useState(0);
  const [receivedRoutes,setRoutes] = useState<Route[]>([]);
  const [index,select] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [following, setFollowing] = useState(false);
  const [nextRide, setNextRide] = useState(0);
  const [expandedRide, setExpandedRide] = useState<number | null>(null);
  const [selectedLines, setSelectedLines] = useState<Record<number, string>>({});
  const [status,message] = useState('');
  const start = useRef(origin);
  start.current = origin;
  // Una nuova ricerca solo dopo ~100 m di movimento GPS, non a ogni aggiornamento del sensore.
  const originGridLat = Math.round(origin.lat * 1000) / 1000;
  const originGridLng = Math.round(origin.lng * 1000) / 1000;
  const {lat:c,lng:d} = dest;
  useEffect(()=>{
    const {lat:a,lng:b} = start.current;
    const ctrl = new AbortController();
    setRoutes([]); select(0); setDetailsOpen(false); setFollowing(false); setNextRide(0); setExpandedRide(null); setSelectedLines({}); message('Cerco i percorsi bus…');
    setTimeStatus('');
    setKakaoLink('');
    async function request() {
      const endpoint = import.meta.env.VITE_MAP_SEARCH_URL;
      const user = firebase().auth.currentUser;
      if (!endpoint) throw new Error('Collegamento al servizio bus mancante. Riavvia localhost.');
      if (!user) throw new Error('Accedi per cercare i bus.');
      const token = await user.getIdToken();
      const response = await fetch(endpoint.replace(/\/+$/,'')+'/bus-routes',{method:'POST',signal:ctrl.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({a,b,c,d,pref:'',provider:'kakao'})});
      if (!response.ok) throw new Error(response.status===503 ? 'Percorsi Kakao non configurati nel Worker.' : response.status===429?'Troppe richieste. Riprova tra un minuto.':'Percorsi non disponibili. Riprova.');
      return await response.json() as {routes?: Route[];source?:string;notice?:string;landingURL?:string};
    }
    async function load() {
      const data = await request();
      if (!ctrl.signal.aborted) setTimeStatus('Percorsi KakaoMap');
      if (!ctrl.signal.aborted && data.landingURL?.startsWith('https://map.kakao.com/link/')) setKakaoLink(data.landingURL);

      const list = (data.routes || []).filter(r=>rides(r).length && rides(r).every(s=>['BUS','INTERCITY_BUS','TROLLEYBUS'].includes(s.transitLine.vehicle.type)) && (!nightOnly || rides(r).every(s=>lineNames(s,true).length > 0)));
      if (!ctrl.signal.aborted) { setRoutes(list); message(list.length?'':nightOnly ? 'Nessuna linea N trovata per questo tragitto. Controlla KakaoMap o valuta il taxi.' : data.notice || 'Nessun percorso bus trovato per questa ricerca.'); }

    }
    load().catch(e=>{if (!ctrl.signal.aborted) message(navigator.onLine ? e.message : 'Sei offline. Riconnettiti per cercare i percorsi bus.');});
    return ()=>ctrl.abort();
  },[origin.id,originGridLat,originGridLng,dest.id,c,d,revision,nightOnly]);
  const routes = useMemo(()=>{
      const score = (r:Route) => pref==='LESS_WALKING'?walk(r):pref==='FEWER_TRANSFERS'?rides(r).length:minutes(r);
      return [...receivedRoutes].sort((x,y)=>score(x)-score(y) || (x.end ?? 0)-(y.end ?? 0) || minutes(x)-minutes(y));
  },[receivedRoutes,pref]);
  const current = routes[index];
  const rideList = current ? rides(current) : [];
  useEffect(() => {
    onSummaryRef.current?.(current ? {
      minutes: minutes(current),
      stops: rides(current).reduce((count, ride) => count + (ride.stops?.length ?? ride.stopCount ?? 0), 0),
      changes: Math.max(0, rides(current).length - 1),
      walkMeters: walk(current)
    } : null);
  }, [current]);
  const nextStop = rideList[nextRide]?.stopDetails.arrivalStop;
  const metersToStop = here && nextStop?.location?.latLng ? Math.round(L.latLng(here).distanceTo(coords(nextStop))) : null;
  useEffect(() => {
    if (following && here && map) map.panTo(here, { animate: true });
  }, [following, here, map]);
  const bestFor = (value: string) => [...routes].sort((left, right) => {
    const score = (route: Route) => value === 'LESS_WALKING' ? walk(route) : value === 'FEWER_TRANSFERS' ? rides(route).length : minutes(route);
    return score(left) - score(right) || minutes(left) - minutes(right);
  })[0];
  useEffect(()=>{
    if (!map || !current) return;
    const group = L.layerGroup().addTo(map);
    if (!map.getPane('busRoutePane')) map.createPane('busRoutePane').style.zIndex = '430';
    const path = current.polyline?.geoJsonLinestring?.coordinates;
    if (path?.length && path.length > 1) {
      const line = L.polyline(path.map(([lng,lat]): L.LatLngTuple => [lat,lng]),{pane:'busRoutePane',color:'#52d9e6',weight:5}).addTo(group);
      fitRouteRef.current(line.getBounds());
    }
    for (const ride of rides(current)) {
      for (const stop of [ride.stopDetails.departureStop,ride.stopDetails.arrivalStop]) {
        if (!stop.location?.latLng) continue;
        const label = document.createElement('span'); label.textContent = readable(stop.name);
        L.circleMarker(coords(stop),{radius:7,color:'#152231',fillColor:'#52d9e6',fillOpacity:1}).bindPopup(label).addTo(group);
      }
    }
    return ()=>{group.remove();};
  },[current,map]);
  return <section className={`overflow-y-auto space-y-3 text-sm text-slate-100 ${compact ? 'px-4 pb-4 pt-1' : 'p-4'}`}>
    {detailsOpen && current ? <button type="button" onClick={() => { setDetailsOpen(false); setFollowing(false); }}
      className="flex min-h-11 items-center gap-2 text-[14px] font-medium text-[#52d9e6] focus-visible:outline-2 focus-visible:outline-[#52d9e6]">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Tutti i percorsi
    </button> : !compact && <p className="font-[Outfit] text-[18px] leading-snug text-[#eaf0f6]">{origin.italianName} → {dest.italianName}</p>}
    {!detailsOpen && <>
    <p className="text-[12px] text-[#b2c2d4]">{nightOnly ? 'Linee N sul tragitto · controlla la prossima partenza su KakaoMap' : 'Percorsi disponibili ora · orari da confermare alla fermata'}</p>
    <div role="group" aria-label="Tipo di percorso" className="grid grid-cols-3 gap-1.5">
      {([
        ['', 'Più veloce', Gauge],
        ['FEWER_TRANSFERS', 'Meno cambi', Shuffle],
        ['LESS_WALKING', 'Meno cammino', Footprints],
      ] as const).map(([value, label, Icon]) => (
        <button key={value} type="button" aria-pressed={pref === value} onClick={() => { setPref(value); select(0); }}
          className={`min-h-[70px] rounded-xl border px-1.5 py-2 text-center transition-colors ${pref === value ? 'border-cyan-400 bg-cyan-500/15 text-white' : 'border-slate-800 bg-slate-950 text-slate-300'}`}>
          <span className="flex items-center justify-center gap-1 text-[10.5px] font-bold"><Icon className="h-3 w-3" />{label}</span>
          {bestFor(value) && <><span className="mt-0.5 block text-sm font-mono font-bold tabular-nums">{minutes(bestFor(value))} min</span>
          <span className="block whitespace-nowrap text-[10px] leading-tight text-slate-400">{rides(bestFor(value)).length > 1 ? `${rides(bestFor(value)).length - 1} cambi` : 'diretto'} · {walk(bestFor(value))} m</span></>}
        </button>
      ))}
    </div>
    {status && <p role="status" className="text-[13px] text-[#b2c2d4]">{status}</p>}
    {routes.length > 0 && <div className="space-y-1" role="group" aria-label="Percorsi disponibili">
      {routes.map((route, routeIndex) => <button key={routeIndex} type="button" aria-pressed={index === routeIndex}
        onClick={() => { select(routeIndex); setNextRide(0); setExpandedRide(null); setSelectedLines({}); setDetailsOpen(true); }} className={`w-full min-h-14 py-3 text-left border-b border-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-[#52d9e6] ${index === routeIndex ? 'text-[#eaf0f6]' : 'text-[#b2c2d4]'}`}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-[Outfit] text-[18px] font-medium">{rides(route).map(ride => lineSummary(ride, nightOnly)).join(' → ')}</span>
          <span className="shrink-0 font-[Outfit] text-[18px] tabular-nums">{minutes(route)} min</span>
        </span>
        {route.start && route.end && <span className="block text-sm">{route.source && <small className="block text-cyan-300">{route.source}{route.source==='Passaggio live' && route.board ? ' · Bus alle '+clock(new Date(route.board).toISOString()) : ''}</small>}Partenza {clock(new Date(route.start).toISOString())} / Arrivo stimato {clock(new Date(route.end).toISOString())}</span>}
        <span className="block mt-1 text-[12px]">{rides(route).length > 1 ? `${rides(route).length - 1} cambi` : 'Diretto'} · {walk(route)} m a piedi</span>
      </button>)}
    </div>}
    </>}
    {detailsOpen && current && <div key={`detail-${index}`} className="motion-safe:animate-sheet-up">
      <div className="pb-3 border-b border-white/10">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 font-[Outfit] text-[22px] font-medium text-[#eaf0f6]">{rides(current).map(ride => lineSummary(ride, nightOnly)).join(' → ')}</p>
          <button type="button" onClick={() => { setFollowing(value => !value); if (!following && !here) onEnableGps(); }}
            aria-pressed={following} aria-label={following ? 'Termina guida GPS' : 'Segui tratta con GPS'}
            className={`shrink-0 min-h-11 rounded-xl px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-[#52d9e6] ${following ? 'bg-[#52d9e6] text-[#04242a]' : 'bg-[#152231] text-[#52d9e6]'}`}>
            {following ? 'GPS attivo' : 'Segui · GPS'}
          </button>
        </div>
        <p className="mt-1 text-[13px] text-[#b2c2d4]">{minutes(current)} min · {rides(current).length > 1 ? `${rides(current).length - 1} cambi` : 'Diretto'} · {walk(current)} m a piedi</p>
        {following && <div className="mt-2 text-[13px]" role="status">
          {!here ? 'Attiva la posizione per seguire la tratta.' : nextStop ? <>
            <span className="text-[#b2c2d4]">Discesa · </span>{readable(nextStop.name)}
            {metersToStop != null && <span className="ml-2 tabular-nums text-[#52d9e6]">{metersToStop} m</span>}
            {nextRide < rideList.length - 1 && <button type="button" className="block min-h-11 text-[#52d9e6]" onClick={() => setNextRide(value => value + 1)}>Sono sceso · prossimo bus</button>}
          </> : 'Hai raggiunto l’ultima tratta.'}
        </div>}
      </div>
    <ol className="space-y-1" aria-label="Indicazioni del percorso">{current.legs.flatMap(l=>l.steps).map((step,i)=>{
      const s=step.transitDetails;
      if (!s) return <li key={i} className="py-3 text-[13px] text-[#b2c2d4]">A piedi · {step.distanceMeters ?? 0} m{step.instruction ? ` · ${readable(step.instruction)}` : ''}</li>;
      const rideNumber = current.legs.flatMap(l => l.steps).slice(0, i).filter(previous => previous.transitDetails).length;
      const options = lineNames(s, nightOnly);
      const selectedLine = selectedLines[rideNumber];
      const isExpanded = expandedRide === rideNumber;
      const schedule = !nightOnly && (!selectedLine || selectedLine === s.transitLine.nameShort) && s.stopDetails.departureTime ? s.stopDetails : undefined;
      return <li key={i} className="py-4 border-t border-white/10 first:border-t-0">
      <p className="text-[12px] font-semibold text-[#b2c2d4]">{rideNumber > 0 ? 'Cambia bus' : 'Prendi il bus'}</p>
      {options.length === 1 || selectedLine || schedule ?
        <p className="mt-1 font-[Outfit] text-[22px] font-semibold text-[#eaf0f6]">Bus {readable(selectedLine || (nightOnly ? options[0] : s.transitLine.nameShort || options[0]))}</p> :
        <p className="mt-1 font-[Outfit] text-[22px] font-semibold text-[#eaf0f6]">{options.length} bus possibili</p>}
      {options.length > 1 && <>
        <button type="button" aria-expanded={isExpanded} aria-controls={`bus-lines-${index}-${rideNumber}`}
          onClick={() => setExpandedRide(isExpanded ? null : rideNumber)}
          className="mt-1 flex min-h-11 items-center text-[13px] font-semibold text-[#52d9e6] focus-visible:outline-2 focus-visible:outline-[#52d9e6]">
          {isExpanded ? 'Nascondi i bus' : `Vedi tutti i ${options.length} bus`}
        </button>
        {isExpanded && <div id={`bus-lines-${index}-${rideNumber}`} className="mb-1 space-y-1 motion-safe:animate-sheet-up" role="group" aria-label="Bus alternativi per questa tratta">
          <p className="pb-1 text-[12px] text-[#b2c2d4]">Ne basta uno per arrivare alla fermata di discesa.</p>
          {options.map((name, optionIndex) => <button key={`${name}-${optionIndex}`} type="button" aria-pressed={selectedLine === name}
            onClick={() => setSelectedLines(previous => ({ ...previous, [rideNumber]: name }))}
            className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#52d9e6] ${selectedLine === name ? 'bg-[#152231] text-[#52d9e6]' : 'text-[#eaf0f6] hover:bg-[#152231]'}`}>
            <span className="font-[Outfit] text-[17px] font-medium">Bus {readable(name)}</span>
            {selectedLine === name && <span className="shrink-0 text-[12px] font-semibold">Scelto</span>}
          </button>)}
        </div>}
      </>}
      {s.headsign && <p className="mt-1 text-[13px] text-[#b2c2d4]">Direzione {readable(s.headsign)}</p>}
      <div className="mt-3 space-y-2">
        {([['Sali',s.stopDetails.departureStop,schedule?.departureTime],['Scendi',s.stopDetails.arrivalStop,schedule?.arrivalTime]] as const).map(([label,stop,time])=><button key={label} type="button" className="flex w-full min-h-11 items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-[#52d9e6] disabled:opacity-80" disabled={!stop.location?.latLng} onClick={()=>focus(coords(stop))}>
          <span className="min-w-0"><span className="block text-[12px] text-[#b2c2d4]">{label}</span><span className="block text-[15px] font-medium text-[#eaf0f6]">{readable(stop.name)}</span></span>
          {time && <span className="shrink-0 text-[12px] tabular-nums text-[#52d9e6]">{clock(time)}</span>}
        </button>)}
      </div>
      {options.length > 1 && !selectedLine && !schedule && !timeStatus ? <p className="mt-2 text-[12px] text-[#b2c2d4]">Scegli un bus per vedere l’orario, se disponibile.</p>
        : !schedule && !timeStatus && <p className="mt-2 text-[12px] text-[#b2c2d4]">Orario non confermato</p>}
      {!!s.stops?.length && <div className="mt-3 text-[13px] text-[#b2c2d4]"><p className="font-medium">{s.stops.length} fermate</p><ol className="mt-2 space-y-2 pb-2">{s.stops.map((name,n)=><li key={n}>{readable(name)}</li>)}</ol></div>}
      {s.transitLine.agencies?.map(agency=><span key={agency.name} className="text-xs text-slate-400">{agency.uri?.startsWith('https://')?<a href={agency.uri} target="_blank" rel="noreferrer">{agency.name}</a>:agency.name} </span>)}
    </li>;})}</ol></div>}
    <button className="min-h-11 text-cyan-300" onClick={()=>refresh(v=>v+1)}>Aggiorna percorsi</button>
    {nightOnly && kakaoLink && <a href={kakaoLink} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-cyan-300">Apri il percorso in KakaoMap</a>}
    {current && <small>{timeStatus}</small>}
  </section>;
}
