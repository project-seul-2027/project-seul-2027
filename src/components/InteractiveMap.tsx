import React, { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react';
import { BusRoutes, type BusRouteSummary } from './map/BusRoutes';
import { categoryIconSvg } from './map/categoryIcons';
import L from 'leaflet';
import { MAP_LOCATIONS, MapLocation, ITINERARY_DAYS, getNaverMapSearchUrl } from '../data/tripData';
import {
  MapPin,
  Compass,
  Search,
  Moon,
  Sun,
  Home,
  ExternalLink,
  Calendar,
  TrainFront,
  X,
  Info,
  Route,
  Layers,
  Navigation,
  LocateFixed,
  BookOpen,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { loadSeoulMetro, lineStationKeys, type LatLng, type MetroNetwork } from '../data/seoulMetro';
import { AREX_LINE_ID, computeMetroRoute } from '../data/metroRouter';
import { useRoutePreference } from '../data/routePreference';
import {
  OFFICIAL_METRO_SOURCES,
  type SeoulSimulationPreset
} from '../data/seoulMetroOfficialData';
import { MetroLayer } from './map/metroLayer';
import { getMapPackState, loadOfflineStyle, MAP_PACK_EVENT } from '../offline/mapPack';
import { useGroupLive } from './group/groupLiveStore';
import { useAuth } from '../auth/AuthContext';
import { categoryOf, directionsUrl } from '../shared/places';
import { focusPlace, usePlaces } from './places/placesStore';
import { placeToLocation, PLACE_ID_PREFIX } from './places/placeLocation';
import { activeShare, fixedPoint, formatAgo, isLost, seoulClock, upcomingMeetups } from '../shared/groupLive';
import { MetroPanel, LineBadge } from './map/MetroPanel';
import { MetroRoutePanel, type LiveGeoState } from './map/MetroRoutePanel';
import { RealMetroDataDrawer } from './map/RealMetroDataDrawer';
import { CATEGORY_STYLE, mobileCategoryColor, originLabel } from './map/categoryStyle';
import { MobileMapOverlay, sheetHeight, useIsMobileMap, type NextStop, type SheetSnap } from './map/MobileMapUI';
import { MapSearch, OSM_ID_PREFIX } from '../map/MapSearch';
import { NearbyList, type NearbyEntry, type NearbyFriend } from '../map/NearbyList';
import type { WalkState } from '../map/WalkPanel';
import { buildSearchIndex, STATION_ID_PREFIX } from '../map/searchIndex';
import { progressAlong, walkRoute as fetchWalkRoute, type WalkRoute } from '../map/walkRoute';
import { distanceMeters } from '../map/geo';
import { lastMetroForRoute } from '../map/lastMetro';
import { useQuickIntent } from '../utils/quickIntent';
import { nightMetroDecision, nightTaxiEstimate } from '../map/nightReturn';
import { nowOrSim, presentSlots, seoulDateIso as presenceDateIso } from '../shared/tripPresence';
import { useMapConditions } from '../map/conditions';
import { exitForRoute, type ExitAdvice } from '../map/exits';
import { ARRIVED_METERS, defaultHomeId, loadDone, loadHomeId, saveDone, saveHomeId, stopsOfDay, tripDayAt } from '../map/tripToday';
import { savePlace } from './places/placesStore';

interface InteractiveMapProps {
  visible?: boolean;
  onWalkStateChange?: (state: WalkState | null) => void;
  selectedLocationId?: string | null;
  onSelectLocation?: (location: MapLocation | null) => void;
  selectedDayFilter?: number | null;
  /** Apre la mappa in modalità percorso: dalla posizione GPS (o dall'alloggio) verso la destinazione */
  saver?: boolean;
  searchPin?: MapLocation | null;
  onPinHandled?: () => void;
  routeRequest?: { destinationId: string; nonce: number } | null;
}

export type MapInteractionMode = 'explore' | 'route' | 'walk';

/** Punto toccato a lungo sulla mappa, o qualsiasi posto non nostro (stazione, OpenStreetMap): id "pin:", "station:", "osm:" */
export const PIN_ID_PREFIX = 'pin:';
const isSyntheticLoc = (loc: MapLocation | null): boolean =>
  !!loc && (loc.id.startsWith(PIN_ID_PREFIX) || loc.id.startsWith(STATION_ID_PREFIX) || loc.id.startsWith(OSM_ID_PREFIX));
const pinLocation = (lat: number, lng: number): MapLocation => ({
  id: `${PIN_ID_PREFIX}${lat.toFixed(5)},${lng.toFixed(5)}`,
  name: 'Punto sulla mappa',
  italianName: 'Punto sulla mappa',
  district: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
  city: 'Seul',
  category: 'luogo',
  lat,
  lng,
  dayNumbers: [],
  description: 'Un punto scelto tenendo premuto sulla mappa. Puoi andarci a piedi, in metro, o salvarlo tra i luoghi.'
});

// Google Maps English Tiles (Forces English labels across Seoul, subway stations, roads & districts via hl=en)
// Sugli schermi ad alta densità (telefoni) chiede i riquadri a doppia risoluzione (scale=2: 512 px mostrati in 256), altrimenti la mappa sgrana.
const RETINA = typeof window !== 'undefined' && (window.devicePixelRatio || 1) > 1.25 ? '&scale=2' : '';
const GOOGLE_EN_TILE_URL = `https://mt{s}.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}${RETINA}`;
// Stessa mappa senza le linee dei trasporti (stile "transit.line: off"): le linee metro le disegna
// il sito sopra la mappa, così si possono selezionare e nascondere una per una.
const GOOGLE_EN_NO_TRANSIT_TILE_URL = `${GOOGLE_EN_TILE_URL}&apistyle=s.t%3A65%7Cp.v%3Aoff`;
const TILE_OPTIONS = {
  maxZoom: 20,
  subdomains: ['0', '1', '2', '3']
};

const METRO_PREFS_KEY = 'seul2027.metro.v1';

interface MetroPrefs {
  visible: string[] | null;
  googleLines: boolean;
}

export type PlacesFilter = 'all' | 'stops' | 'added' | 'todo';

function readMetroPrefs(): MetroPrefs {
  try {
    const raw = localStorage.getItem(METRO_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MetroPrefs>;
      return {
        visible: Array.isArray(parsed.visible) ? parsed.visible.filter((v) => typeof v === 'string') : null,
        googleLines: parsed.googleLines === true
      };
    }
  } catch {
    // localStorage non disponibile (navigazione privata, anteprime): si usano i valori predefiniti
  }
  return { visible: null, googleLines: false };
}

function writeMetroPrefs(prefs: MetroPrefs) {
  try {
    localStorage.setItem(METRO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignorato: le preferenze restano solo per questa visita
  }
}

function makeMarkerIcon(
  loc: MapLocation,
  isSelected: boolean,
  routeRole?: 'origin' | 'destination' | 'dimmed' | null,
  touch = false
): L.DivIcon {
  const style = CATEGORY_STYLE[loc.category] ?? { badge: '#06b6d4', ring: 'rgba(6, 182, 212, 0.4)', icon: '' };
  const isAccommodation = loc.category === 'alloggio';
  const isRouteActiveNode = routeRole === 'origin' || routeRole === 'destination';
  const size = (isRouteActiveNode ? 42 : isSelected ? 38 : isAccommodation ? 34 : 30) + (touch ? 6 : 0);
  const borderColor =
    routeRole === 'origin'
      ? '#38bdf8'
      : routeRole === 'destination'
      ? '#34d399'
      : style.badge;
  const opacity = routeRole === 'dimmed' ? 0.55 : 1;

  // Telefono: mantiene lo stile piatto, ma mostra l'icona della categoria come su desktop.
  if (touch) {
    const ring = isRouteActiveNode ? borderColor : mobileCategoryColor(loc.category);
    const d = isRouteActiveNode ? 30 : isSelected ? 28 : 24;
    const iconSize = isRouteActiveNode || isSelected ? 16 : 14;
    return L.divIcon({
      className: 'custom-map-marker',
      html: `<div style="width:${d}px;height:${d}px;border-radius:50%;background:#0d1824;border:${isSelected || isRouteActiveNode ? 3 : 2}px solid ${ring};color:#fff;display:flex;align-items:center;justify-content:center;opacity:${opacity};cursor:pointer;box-sizing:border-box"><span style="display:flex;line-height:0">${categoryIconSvg(loc.category, iconSize)}</span></div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });
  }

  return L.divIcon({
    className: 'custom-map-marker',
    html: `
      <div style="
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${size}px;
        height: ${size}px;
        background-color: ${isAccommodation ? '#1e3a8a' : '#090d16'};
        border: ${isRouteActiveNode ? '3px' : '2px'} solid ${borderColor};
        border-radius: 50%;
        box-shadow: 0 0 ${isRouteActiveNode ? '20px' : isSelected ? '16px' : '8px'} ${style.ring};
        color: #ffffff;
        font-size: ${isRouteActiveNode ? '17px' : isSelected ? '16px' : '13px'};
        opacity: ${opacity};
        transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        cursor: pointer;
      ">
        <span style="display:flex">${categoryIconSvg(loc.category, isRouteActiveNode ? 20 : isSelected ? 18 : 16)}</span>
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

/** Vero se il dispositivo non ha un puntatore con hover (telefono, tablet touch): lì niente tooltip al passaggio. */
const noHoverDevice = (): boolean => typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches;

function makeGpsMarkerIcon(isSimulated: boolean, heading: number | null = null): L.DivIcon {
  const color = isSimulated ? '#f59e0b' : '#06b6d4';
  const glow = isSimulated ? 'rgba(245, 158, 11, 0.65)' : 'rgba(6, 182, 212, 0.7)';
  // Cono della bussola: dove guarda il telefono (solo con l'orientamento disponibile)
  const cone =
    heading === null
      ? ''
      : `<div style="position:absolute;left:-28px;top:-28px;width:80px;height:80px;border-radius:50%;background:conic-gradient(from ${Math.round(heading) - 30}deg, ${color}66 0deg, ${color}66 60deg, transparent 60deg);pointer-events:none"></div>`;
  return L.divIcon({
    className: 'custom-gps-marker',
    html: `${cone}
      <div style="
        display: flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        background-color: ${color};
        border: 3px solid #ffffff;
        border-radius: 50%;
        box-shadow: 0 0 18px ${glow};
      ">
        <div style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

function poiTooltipHtml(
  loc: MapLocation,
  mode: MapInteractionMode,
  isGpsOriginActive: boolean
): string {
  const warn =
    loc.id === 'valorant_masters_arena'
      ? '<div class="poi-tip-warn">Sede non ancora annunciata</div>'
      : '';
  const hint =
    mode === 'route'
      ? loc.category === 'alloggio' && !isGpsOriginActive
        ? 'Clicca per impostare come partenza o destinazione'
        : 'Clicca per calcolare il percorso metro fin qui'
      : 'Clicca per i dettagli';
  return `<div class="poi-tip">
    <div class="poi-tip-kicker">${loc.district} · ${loc.city}</div>
    <div class="poi-tip-title">${loc.italianName}</div>
    ${warn}
    <div class="poi-tip-hint">${hint}</div>
  </div>`;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  selectedLocationId,
  onSelectLocation,
  selectedDayFilter: initialDayFilter = null,
  saver=false, searchPin, onPinHandled, routeRequest = null,
  visible = true,
  onWalkStateChange
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const currentTileLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<{ [id: string]: L.Marker }>({});
  const gpsMarkerRef = useRef<L.Marker | null>(null);
  const gpsAccuracyCircleRef = useRef<L.Circle | null>(null);

  // Modalità Principale: 'explore' (Esplora Mappa & Legenda) vs 'route' (Calcola Percorso Metro)
  const isMobile = useIsMobileMap();
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;

  // Foglio trascinabile della versione per telefono
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>(() => (selectedLocationId ? 'mid' : 'peek'));
  const sheetSnapRef = useRef<SheetSnap>(sheetSnap);
  sheetSnapRef.current = sheetSnap;
  const shellRef = useRef<HTMLDivElement>(null);
  const [shellTop, setShellTop] = useState(64);
  const [shellH, setShellH] = useState(0);
  const [shellBottom, setShellBottom] = useState<number | null>(null);
  const [topInset, setTopInset] = useState(116);
  const topInsetRef = useRef(116);
  const handleTopInset = useCallback((px: number) => {
    topInsetRef.current = px;
    setTopInset(px);
  }, []);
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = useCallback((msg: string) => {
    setMapNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setMapNotice(null), 7000);
  }, []);
  const focusRef = useRef<(latlng: LatLng, zoom: number, snap?: SheetSnap) => void>(() => {});
  const pendingFocusRef = useRef<{ latlng: LatLng; zoom: number } | null>(null);
  const userMovedMapRef = useRef(false);

  const [mapMode, setMapModeState] = useState<MapInteractionMode>('explore');
  const [nightView, setNightView] = useState<'overview' | 'metro' | 'bus' | null>(null);
  /** Cambia modalità; sul telefono porta il foglio all'altezza giusta (percorso: a metà) */
  const setMapMode = useCallback((m: MapInteractionMode) => {
    setMapModeState(m);
    setSheetSnap(m === 'route' ? 'mid' : m === 'walk' ? 'peek' : selectedIdRef.current ? 'mid' : 'peek');
  }, []);
  const [isRealDataOpen, setIsRealDataOpen] = useState<boolean>(false);

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeCity, setActiveCity] = useState<string>('all');
  const [activeDay, setActiveDay] = useState<number | 'all'>(initialDayFilter ?? 'all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentSelectedLoc, setCurrentSelectedLoc] = useState<MapLocation | null>(null);
  const [mapTheme, setMapTheme] = useState<'dark' | 'light'>('dark');

  // Stato per il Calcolatore Percorsi Metro (supporta sia i 4 Alloggi sia tutte le Tappe in Corea come destinazioni)
  const accommodations = useMemo(
    () => MAP_LOCATIONS.filter((l) => l.category === 'alloggio'),
    []
  );
  // Luoghi aggiunti dal gruppo: anche questi possono essere partenza o destinazione
  const sharedPlaces = usePlaces();
  const sharedLocs = useMemo(() => sharedPlaces.places.map(placeToLocation), [sharedPlaces.places]);
  // Il posto non nostro aperto adesso (stazione, risultato di ricerca, punto toccato): può essere meta del percorso
  const [extraLoc, setExtraLoc] = useState<MapLocation | null>(null);
  const koreanDestinations = useMemo(
    () => [
      ...MAP_LOCATIONS.filter((l) => l.city === 'Seul' || l.city === 'Dintorni / Gite'),
      ...sharedLocs,
      ...(extraLoc ? [extraLoc] : [])
    ],
    [sharedLocs, extraLoc]
  );
  // Direzione del telefono (bussola), in gradi da nord; null se non disponibile
  const [heading, setHeading] = useState<number | null>(null);
  // Qualsiasi punto della Corea del Sud raggiungibile in metro può fare da partenza (oltre ad alloggi e GPS)
  const originCandidates = useMemo(
    () => [
      ...MAP_LOCATIONS.filter((l) => l.category !== 'alloggio' && (l.city === 'Seul' || l.city === 'Dintorni / Gite')),
      ...sharedLocs
    ],
    [sharedLocs]
  );
  // Quali luoghi mostrare sulla mappa: tappe e aggiunti, solo tappe, solo aggiunti, solo aggiunti da visitare
  const [placesFilter, setPlacesFilterState] = useState<PlacesFilter>(() => {
    try {
      const v = localStorage.getItem('seul2027:map:places-filter');
      return v === 'stops' || v === 'added' || v === 'todo' ? v : 'all';
    } catch {
      return 'all';
    }
  });
  const setPlacesFilter = useCallback((v: PlacesFilter) => {
    setPlacesFilterState(v);
    try {
      localStorage.setItem('seul2027:map:places-filter', v);
    } catch {
      // archiviazione bloccata: vale solo per questa sessione
    }
  }, []);
  // "Senza AREX": percorsi solo con le altre linee e a piedi (la scelta resta salvata sul dispositivo)
  const [avoidArex, setAvoidArex] = useState<boolean>(() => {
    try {
      return localStorage.getItem('seul2027:map:avoid-arex') === '1';
    } catch {
      return false;
    }
  });
  const toggleAvoidArex = useCallback(() => {
    setAvoidArex((prev) => {
      try {
        localStorage.setItem('seul2027:map:avoid-arex', prev ? '0' : '1');
      } catch {
        // archiviazione bloccata: la scelta vale solo per questa sessione
      }
      return !prev;
    });
  }, []);
  const routePref = useRoutePreference();
  const routeOptions = useMemo(() => ({ ...(avoidArex ? { excludeLineIds: [AREX_LINE_ID] } : {}), preference: routePref }), [avoidArex, routePref]);
  const [selectedOriginId, setSelectedOriginId] = useState<string>(() => accommodations[0]?.id ?? 'acc_a');
  const [selectedDestinationId, setSelectedDestinationId] = useState<string>(
    () => koreanDestinations.find((d) => d.id === 'gyeongbokgung')?.id ?? koreanDestinations[0]?.id ?? ''
  );

  // Stato Geolocalizzazione Dispositivo in Tempo Reale (watchPosition + aggiornamento ogni 5s)
  const [geoState, setGeoState] = useState<LiveGeoState>({
    enabled: false,
    status: 'idle',
    coords: null,
    accuracyMeters: null,
    lastUpdated: null,
    errorMessage: null,
    isSimulated: false,
    simulatedPreset: null
  });
  const watchIdRef = useRef<number | null>(null);
  const pollIntervalRef = useRef<number | null>(null);

  const saverRef=useRef(saver);
  saverRef.current=saver;
  const clearGpsWatchers = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  const handleActivateRealGps = useCallback((opts?: { route?: boolean; recenter?: boolean }) => {
    clearGpsWatchers();
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({
        enabled: false,
        status: 'error',
        coords: null,
        accuracyMeters: null,
        lastUpdated: null,
        errorMessage: 'Il tuo browser non supporta la geolocalizzazione.',
        isSimulated: false,
        simulatedPreset: null
      });
      return;
    }

    setGeoState((prev) => ({
      ...prev,
      enabled: true,
      status: 'requesting',
      errorMessage: null,
      isSimulated: false,
      simulatedPreset: null
    }));
    setSelectedOriginId('gps_origin');
    // Il pulsante "posizione" del telefono centra soltanto la mappa; gli altri aprono anche il percorso
    if (opts?.route !== false) setMapMode('route');
    let pendingRecenter = opts?.recenter === true;

    const onPosSuccess = (pos: GeolocationPosition) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = pos.coords.accuracy;
      if (pendingRecenter) {
        pendingRecenter = false;
        const km = L.latLng(lat, lng).distanceTo(L.latLng(37.5568, 126.9738)) / 1000;
        if (km < 120) {
          focusRef.current([lat, lng], 15);
        } else {
          showNotice(
            `Sei a circa ${Math.round(km).toLocaleString('it-IT')} km da Seul. Per provare il percorso apri "Percorso" e simula una posizione a Seul.`
          );
        }
      }
      setGeoState({
        enabled: true,
        status: 'active',
        coords: [lat, lng],
        accuracyMeters: acc,
        lastUpdated: Date.now(),
        errorMessage: null,
        isSimulated: false,
        simulatedPreset: null
      });
    };

    const onPosError = (err: GeolocationPositionError) => {
      let msg = 'Impossibile rilevare la posizione GPS.';
      if (err.code === err.PERMISSION_DENIED) {
        msg = 'Permesso di geolocalizzazione negato nel browser. Puoi comunque usare "Simula posizione a Seul".';
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        msg = 'Segnale GPS non disponibile su questo dispositivo.';
      } else if (err.code === err.TIMEOUT) {
        msg = 'Tempo scaduto per la richiesta GPS.';
      }
      setGeoState((prev) => ({
        ...prev,
        enabled: false,
        status: err.code === err.PERMISSION_DENIED ? 'denied' : 'error',
        errorMessage: msg,
        isSimulated: false,
        simulatedPreset: null
      }));
      showNotice(msg);
    };

    const geoOpts: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 4000,
      timeout: 10000
    };

    navigator.geolocation.getCurrentPosition(onPosSuccess, onPosError, geoOpts);
    watchIdRef.current = navigator.geolocation.watchPosition(onPosSuccess, onPosError, geoOpts);

    // Aggiornamento periodico ogni 5 secondi per garantire il refresh continuo del pallino sulla mappa
    pollIntervalRef.current = window.setInterval(() => {
      if (!saverRef.current && !document.hidden)
        navigator.geolocation.getCurrentPosition(onPosSuccess, () => {}, geoOpts);
    }, 5000);
  }, [clearGpsWatchers, setMapMode, showNotice]);

  const handleActivateSimulatedGps = useCallback(
    (preset: SeoulSimulationPreset) => {
      clearGpsWatchers();
      setGeoState({
        enabled: true,
        status: 'active',
        coords: [preset.lat, preset.lng],
        accuracyMeters: 12,
        lastUpdated: Date.now(),
        errorMessage: null,
        isSimulated: true,
        simulatedPreset: preset
      });
      setSelectedOriginId('gps_origin');
      setMapMode('route');

      // Rinnova il timestamp ogni 5 secondi mantenendo il pallino attivo
      pollIntervalRef.current = window.setInterval(() => {
        setGeoState((prev) =>
          prev.status === 'active' && prev.isSimulated
            ? { ...prev, lastUpdated: Date.now() }
            : prev
        );
      }, 5000);
    },
    [clearGpsWatchers, setMapMode]
  );

  const handleStopGps = useCallback(() => {
    clearGpsWatchers();
    setGeoState({
      enabled: false,
      status: 'idle',
      coords: null,
      accuracyMeters: null,
      lastUpdated: null,
      errorMessage: null,
      isSimulated: false,
      simulatedPreset: null
    });
    setSelectedOriginId((prev) => (prev === 'gps_origin' ? accommodations[0]?.id ?? 'acc_a' : prev));
  }, [clearGpsWatchers, accommodations]);

  useEffect(() => {
    return () => {
      clearGpsWatchers();
    };
  }, [clearGpsWatchers]);

  // Costruisce l'oggetto MapLocation virtuale quando il punto di partenza è la posizione GPS attuale
  const activeOriginLocation: MapLocation = useMemo(() => {
    if (selectedOriginId === 'gps_origin' && geoState.coords) {
      return {
        id: 'gps_origin',
        name: geoState.isSimulated && geoState.simulatedPreset
          ? geoState.simulatedPreset.labelIt
          : 'My Live GPS Position',
        italianName:
          geoState.isSimulated && geoState.simulatedPreset
            ? `Posizione GPS (${geoState.simulatedPreset.labelIt.split(' (')[0]})`
            : 'La mia posizione GPS attuale',
        koreanName: geoState.simulatedPreset?.koreanName ?? '현재 위치',
        category: 'logistica',
        city: 'Seul',
        district:
          geoState.isSimulated && geoState.simulatedPreset
            ? geoState.simulatedPreset.district
            : `GPS Live (±${Math.round(geoState.accuracyMeters ?? 15)}m)`,
        lat: geoState.coords[0],
        lng: geoState.coords[1],
        description: 'Posizione rilevata in tempo reale dal browser per il calcolo del percorso metro più vicino.',
        dayNumbers: []
      };
    }
    return (
      accommodations.find((a) => a.id === selectedOriginId) ??
      MAP_LOCATIONS.find((l) => l.id === selectedOriginId) ??
      sharedLocs.find((l) => l.id === selectedOriginId) ??
      accommodations[0]
    );
  }, [selectedOriginId, geoState, accommodations, sharedLocs]);

  // Letti dai listener dei segnaposto
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = currentSelectedLoc?.id ?? null;
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;
  const mapModeRef = useRef<MapInteractionMode>(mapMode);
  mapModeRef.current = mapMode;
  const selectedOriginIdRef = useRef<string>(selectedOriginId);
  selectedOriginIdRef.current = selectedOriginId;

  // ── Linee metro ──
  const initialPrefs = useMemo(readMetroPrefs, []);
  const [sidebarTab, setSidebarTab] = useState<'nearby' | 'places' | 'metro'>('places');
  const [metroNetwork, setMetroNetwork] = useState<MetroNetwork | null>(null);
  const [metroError, setMetroError] = useState<string | null>(null);
  const [metroAttempt, setMetroAttempt] = useState(0);
  const [metroVisible, setMetroVisible] = useState<Set<string>>(() => new Set(initialPrefs.visible ?? []));
  const [selectedLine, setSelectedLine] = useState<string | null>(null);
  const [showGoogleLines, setShowGoogleLines] = useState(initialPrefs.googleLines);
  const metroLayerRef = useRef<MetroLayer | null>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const hiddenMetroRef = useRef<string[] | null>(null);

  // Calcolo in tempo reale della tratta metro quando si è in modalità 'route'
  const [transitMode, setTransitMode] = useState<'metro' | 'bus'>('metro');
  const [busRouteSummary, setBusRouteSummary] = useState<BusRouteSummary | null>(null);
  const currentMetroRoute = useMemo(() => {
    if (transitMode !== 'metro' || mapMode !== 'route' || !metroNetwork) return null;
    if (nightView && selectedOriginId === 'gps_origin' && (geoState.status !== 'active' || !geoState.coords)) return null;
    const dest = koreanDestinations.find((d) => d.id === selectedDestinationId) ?? koreanDestinations[0];
    if (!activeOriginLocation || !dest) return null;
    return computeMetroRoute(metroNetwork, activeOriginLocation, dest, routeOptions);
  }, [transitMode, mapMode, nightView, selectedOriginId, geoState.status, geoState.coords, metroNetwork, activeOriginLocation, koreanDestinations, sharedLocs, selectedDestinationId, routeOptions]);

  /** Margini della mappa coperti da barra in alto e foglio (solo telefono) con il foglio nella posizione indicata */
  const insetsFor = (snap: SheetSnap) => {
    if (!isMobileRef.current) return { top: 0, bottom: 0 };
    const H = shellRef.current?.clientHeight ?? 0;
    const top = topInsetRef.current;
    return { top, bottom: Math.min(sheetHeight(snap, H, top), Math.round(H * 0.62)) };
  };

  /** Centra la mappa su un punto; sul telefono lo porta al centro della parte non coperta dal foglio */
  const focusLatLng = (latlng: LatLng, zoom: number, snap: SheetSnap = sheetSnapRef.current) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    userMovedMapRef.current = true;
    const { top, bottom } = insetsFor(snap);
    const dy = (bottom - top) / 2;
    const base = L.latLng(latlng[0], latlng[1]);
    const target = dy ? map.unproject(map.project(base, zoom).add([0, dy]), zoom) : base;
    map.setView(target, zoom, { animate: true });
  };
  focusRef.current = focusLatLng;

  /** Prima di spostare la mappa da un pannello: se il foglio è tutto aperto lo abbassa, così il punto resta visibile */
  const prepareMapView = () => {
    if (!isMobileRef.current) return;
    let snap = sheetSnapRef.current;
    if (snap === 'full') {
      snap = 'mid';
      setSheetSnap('mid');
    }
    if (metroLayerRef.current) metroLayerRef.current.insets = insetsFor(snap);
  };

  // Sync external selectedLocationId
  useEffect(() => {
    if (selectedLocationId) {
      const loc = MAP_LOCATIONS.find((l) => l.id === selectedLocationId);
      if (loc) {
        if (mapModeRef.current === 'route') {
          if (loc.category === 'alloggio' && selectedOriginIdRef.current !== 'gps_origin') {
            setSelectedOriginId(loc.id);
          } else {
            setSelectedDestinationId(loc.id);
          }
        } else {
          setCurrentSelectedLoc(loc);
          if (isMobileRef.current) setSheetSnap('mid');
          if (mapInstanceRef.current) {
            focusLatLng([loc.lat, loc.lng], 15, 'mid');
          } else {
            // la mappa si crea subito dopo: la vista viene impostata appena è pronta
            pendingFocusRef.current = { latlng: [loc.lat, loc.lng], zoom: 15 };
          }
        }
      }
    }
  }, [selectedLocationId]);

  // Telefono: la mappa occupa lo spazio tra l'intestazione dell'app e la barra in basso
  useLayoutEffect(() => {
    if (!isMobile || !visible) return;
    const sticky = document.querySelector('[data-app-sticky]') as HTMLElement | null;
    const bottomNav = document.querySelector('[data-app-bottomnav]') as HTMLElement | null;
    const update = () => {
      setShellTop(Math.round(sticky ? sticky.getBoundingClientRect().bottom : 64));
      // la mappa finisce dove inizia la barra di navigazione in basso
      if (bottomNav) setShellBottom(Math.max(0, Math.round(window.innerHeight - bottomNav.getBoundingClientRect().top)));
      setShellH(shellRef.current?.clientHeight ?? 0);
    };
    update();
    const ro = new ResizeObserver(update);
    if (sticky) ro.observe(sticky);
    if (bottomNav) ro.observe(bottomNav);
    if (shellRef.current) ro.observe(shellRef.current);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [isMobile, visible]);

  // Telefono: la pagina dietro la mappa non scorre (si muove solo la mappa)
  useEffect(() => {
    if (!isMobile || !visible) return;
    const html = document.documentElement;
    const prev = { overflow: html.style.overflow, over: html.style.overscrollBehavior };
    // la pagina riparte dall'alto, così l'intestazione fissa è al suo posto e la mappa le sta sotto
    window.scrollTo(0, 0);
    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    return () => {
      html.style.overflow = prev.overflow;
      html.style.overscrollBehavior = prev.over;
    };
  }, [isMobile, visible]);

  // Sync external day filter if changed
  useEffect(() => {
    if (initialDayFilter !== undefined && initialDayFilter !== null) {
      setActiveDay(initialDayFilter);
    }
  }, [initialDayFilter]);

  // Filtered locations (in modalità 'route' mostra sempre tutti gli alloggi e le tappe della Corea sulla mappa)
  const filteredLocations = useMemo(() => {
    if (mapMode === 'route') {
      return MAP_LOCATIONS.filter(
        (loc) => loc.city === 'Seul' || loc.city === 'Dintorni / Gite' || loc.id === selectedDestinationId
      );
    }
    if (placesFilter === 'added' || placesFilter === 'todo') return [];
    return MAP_LOCATIONS.filter((loc) => {
      if (activeCategory !== 'all' && loc.category !== activeCategory) return false;
      if (activeCity !== 'all' && loc.city !== activeCity) return false;
      if (activeDay !== 'all' && !loc.dayNumbers.includes(activeDay)) return false;
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const matchesName = loc.italianName.toLowerCase().includes(q) || loc.name.toLowerCase().includes(q);
        const matchesDistrict = loc.district.toLowerCase().includes(q);
        const matchesDesc = loc.description.toLowerCase().includes(q);
        if (!matchesName && !matchesDistrict && !matchesDesc) return false;
      }
      return true;
    });
  }, [mapMode, activeCategory, activeCity, activeDay, searchQuery, selectedDestinationId, placesFilter]);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [37.5568, 126.9738],
        zoom: 12,
        zoomControl: false,
        attributionControl: false
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      L.control.attribution({ position: 'bottomright', prefix: false })
        .addAttribution('Mappa © Google')
        .addTo(map);

      mapInstanceRef.current = map;

      map.on('dragstart', () => {
        userMovedMapRef.current = true;
      });

      // Telefono: tenendo premuto un punto si apre la sua scheda (Leaflet manda contextmenu al tocco lungo)
      map.on('contextmenu', (e: L.LeafletMouseEvent) => {
        if (!isMobileRef.current || mapModeRef.current === 'route') return;
        const loc = pinLocation(e.latlng.lat, e.latlng.lng);
        setExtraLoc(loc);
        handleSelectLocationRef.current(loc);
      });

      if (pendingFocusRef.current) {
        const { latlng, zoom } = pendingFocusRef.current;
        pendingFocusRef.current = null;
        focusRef.current(latlng, zoom, 'mid');
      }
    }
  }, []);

  // La mappa segue le dimensioni del contenitore (rotazione, tastiera, foglio che cambia layout).
  // Alla prima apertura su telefono il contenitore può partire con altezza ridotta durante la transizione di pagina:
  // finché l'utente non ha spostato la mappa, manteniamo il centro esatto su Seul (37.5568, 126.9738) allo stesso zoom.
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const map = mapInstanceRef.current;
      if (!map || !el.clientWidth || !el.clientHeight) return;
      map.invalidateSize({ pan: false, animate: false });
      if (!userMovedMapRef.current && !selectedIdRef.current && !pendingFocusRef.current && el.clientHeight > 100) {
        map.setView([37.5568, 126.9738], map.getZoom(), { animate: false });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Aggiorna in tempo reale il pallino GPS e il cerchio di precisione sulla mappa SENZA spostare la vista
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (geoState.status === 'active' && geoState.coords) {
      const [lat, lng] = geoState.coords;
      const radius = Math.max(15, Math.min(geoState.accuracyMeters ?? 25, 400));
      const color = geoState.isSimulated ? '#f59e0b' : '#06b6d4';

      if (!gpsAccuracyCircleRef.current) {
        gpsAccuracyCircleRef.current = L.circle([lat, lng], {
          radius,
          color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.14,
          interactive: false
        }).addTo(map);
      } else {
        gpsAccuracyCircleRef.current.setLatLng([lat, lng]);
        gpsAccuracyCircleRef.current.setRadius(radius);
        gpsAccuracyCircleRef.current.setStyle({ color, fillColor: color });
      }

      const tooltipText = geoState.isSimulated && geoState.simulatedPreset
        ? `Posizione GPS simulata: ${geoState.simulatedPreset.labelIt}`
        : `La tua posizione GPS attuale (±${Math.round(geoState.accuracyMeters ?? 15)}m)`;

      if (!gpsMarkerRef.current) {
        gpsMarkerRef.current = L.marker([lat, lng], {
          icon: makeGpsMarkerIcon(geoState.isSimulated, heading),
          zIndexOffset: 900
        })
          .bindTooltip(tooltipText, {
            direction: 'top',
            offset: [0, -14],
            className: 'poi-tooltip',
            opacity: 1
          })
          .addTo(map);
      } else {
        gpsMarkerRef.current.setLatLng([lat, lng]);
        gpsMarkerRef.current.setIcon(makeGpsMarkerIcon(geoState.isSimulated, heading));
        gpsMarkerRef.current.setTooltipContent(tooltipText);
      }
    } else {
      if (gpsMarkerRef.current) {
        gpsMarkerRef.current.remove();
        gpsMarkerRef.current = null;
      }
      if (gpsAccuracyCircleRef.current) {
        gpsAccuracyCircleRef.current.remove();
        gpsAccuracyCircleRef.current = null;
      }
    }
  }, [geoState, heading]);

  // Sfondo di riserva senza rete: riquadri OpenFreeMap salvati con il pulsante "Scarica lo sfondo della mappa"
  const [offlineBg, setOfflineBg] = useState(false);
  const checkOfflineBg = useCallback(async () => {
    const st = await getMapPackState();
    setOfflineBg(st.installed);
    return st.installed;
  }, []);
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) checkOfflineBg();
    const onOffline = () => { checkOfflineBg(); };
    const onOnline = () => setOfflineBg(false);
    const onPack = () => { if (!navigator.onLine) checkOfflineBg(); else setOfflineBg(false); };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener(MAP_PACK_EVENT, onPack);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(MAP_PACK_EVENT, onPack);
    };
  }, [checkOfflineBg]);

  // Truly switch between Dark and Light tiles (e con/senza le linee dei trasporti di Google)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (currentTileLayerRef.current) {
      map.removeLayer(currentTileLayerRef.current);
      currentTileLayerRef.current = null;
    }

    const setCredit = (text: string) => {
      map.attributionControl?.removeAttribution('Mappa © Google');
      map.attributionControl?.removeAttribution('Mappa © OpenFreeMap © OpenMapTiles, dati OpenStreetMap');
      map.attributionControl?.addAttribution(text);
    };

    if (offlineBg) {
      let cancelled = false;
      (async () => {
        try {
          const style = await loadOfflineStyle(mapTheme === 'dark' ? 'dark' : 'light');
          if (!style) throw new Error('no style');
          const { createOfflineVectorLayer } = await import('./map/offlineVectorLayer');
          const layer = await createOfflineVectorLayer(style);
          if (cancelled) return;
          layer.addTo(map);
          currentTileLayerRef.current = layer as unknown as L.TileLayer;
          setCredit('Mappa © OpenFreeMap © OpenMapTiles, dati OpenStreetMap');
        } catch {
          if (!cancelled) setOfflineBg(false);
        }
      })();
      return () => { cancelled = true; };
    }

    setCredit('Mappa © Google');
    const newLayer = L.tileLayer(showGoogleLines ? GOOGLE_EN_TILE_URL : GOOGLE_EN_NO_TRANSIT_TILE_URL, {
      ...TILE_OPTIONS,
      className: mapTheme === 'dark' ? 'osm-dark-tiles' : 'osm-light-tiles'
    }).addTo(map);

    // Senza rete i riquadri di Google non arrivano: se lo sfondo offline è scaricato lo uso, altrimenti restano linee, stazioni, luoghi e percorsi
    let tileErrors = 0;
    newLayer.on('tileerror', () => {
      tileErrors += 1;
      if (tileErrors === 6) {
        getMapPackState().then((st) => {
          if (st.installed) setOfflineBg(true);
          else showNotice('Sfondo della mappa non disponibile (sei offline?). Restano linee, stazioni, luoghi e percorsi. Puoi scaricare uno sfondo offline da Oggi › Uso offline.');
        });
      }
    });

    currentTileLayerRef.current = newLayer;
  }, [mapTheme, showGoogleLines, showNotice, offlineBg]);

  // Carica i tracciati delle linee (file separato, scaricato solo quando serve la mappa)
  useEffect(() => {
    let cancelled = false;
    setMetroError(null);
    loadSeoulMetro()
      .then((network) => {
        if (cancelled) return;
        setMetroVisible((prev) => {
          const known = new Set(network.lines.map((l) => l.id));
          if (initialPrefs.visible) return new Set([...prev].filter((id) => known.has(id)));
          return new Set(network.lines.filter((l) => l.defaultVisible).map((l) => l.id));
        });
        setMetroNetwork(network);
      })
      .catch((err: Error) => {
        if (!cancelled) setMetroError(err.message || 'errore di rete');
      });
    return () => {
      cancelled = true;
    };
  }, [metroAttempt, initialPrefs]);

  const selectLine = useCallback((id: string | null) => {
    setSelectedLine(id);
    if (id) setMetroVisible((prev) => (prev.has(id) ? prev : new Set([...prev, id])));
  }, []);

  // Amici che condividono la posizione e punti di ritrovo
  const groupLive = useGroupLive();
  const { user: authUser, travelers: authTravelers } = useAuth();
  const groupLayerRef = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!groupLayerRef.current) groupLayerRef.current = L.layerGroup().addTo(map);
    const layer = groupLayerRef.current;
    layer.clearLayers();
    const now = Date.now();
    const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    for (const d of groupLive.live) {
      const sh = activeShare(d, now);
      if (!sh || d.uid === authUser?.id) continue;
      const lost = isLost(d, now);
      const t = authTravelers.find((x) => x.id === d.slot);
      const name = t?.name ?? 'Amico';
      const color = t?.color ?? '#22d3ee';
      const icon = L.divIcon({
        className: '',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `<div style="width:34px;height:34px;border-radius:9999px;background:${lost ? '#e11d48' : color};border:3px solid #fff;box-shadow:0 0 0 ${lost ? 10 : 6}px ${lost ? '#e11d4888' : color + '55'},0 4px 12px #0008;display:flex;align-items:center;justify-content:center;color:#fff;font:700 12px system-ui">${lost ? '!' : esc(name.slice(0, 2))}</div>`
      });
      L.marker([sh.lat, sh.lng], { icon, zIndexOffset: 900 })
        .bindTooltip(`${lost ? 'HA PERSO IL GRUPPO · ' : ''}${esc(name)} · ${formatAgo(now - sh.at)}`, { direction: 'top', offset: [0, -16] })
        .addTo(layer);
    }
    for (const m of upcomingMeetups(groupLive.meetups, now).slice(0, 3)) {
      const icon = L.divIcon({
        className: '',
        iconSize: [40, 40],
        iconAnchor: [20, 38],
        html: `<div style="display:flex;flex-direction:column;align-items:center"><div style="background:#fbbf24;color:#0f172a;font:800 11px system-ui;padding:3px 7px;border-radius:9999px;box-shadow:0 4px 12px #0008;white-space:nowrap">${seoulClock(m.at)}</div><div style="width:3px;height:14px;background:#fbbf24"></div></div>`
      });
      L.marker([m.lat, m.lng], { icon, zIndexOffset: 950 })
        .bindTooltip(`Ritrovo: ${esc(m.label)}`, { direction: 'top', offset: [0, -36] })
        .addTo(layer);
    }
    const fx = fixedPoint(groupLive.meetups, now);
    if (fx) {
      const icon = L.divIcon({
        className: '',
        iconSize: [40, 40],
        iconAnchor: [20, 38],
        html: `<div style="display:flex;flex-direction:column;align-items:center"><div style="background:#22d3ee;color:#0f172a;font:800 11px system-ui;padding:3px 7px;border-radius:9999px;box-shadow:0 4px 12px #0008;white-space:nowrap">⚑ Punto fisso</div><div style="width:3px;height:14px;background:#22d3ee"></div></div>`
      });
      L.marker([fx.lat, fx.lng], { icon, zIndexOffset: 940 })
        .bindTooltip(`Se ci perdiamo: ${esc(fx.label)}`, { direction: 'top', offset: [0, -36] })
        .addTo(layer);
    }
  }, [groupLive.live, groupLive.meetups, authUser, authTravelers]);

  /* ────────────────────────────────────────────────────────────────────────
   * Telefono: ricerca unica, vicino a me, segnaposto dei posti non nostri, navigazione a piedi
   * ──────────────────────────────────────────────────────────────────────── */
  const [searchOpen, setSearchOpen] = useState(false);
  const searchItems = useMemo(
    () => buildSearchIndex(MAP_LOCATIONS.filter((l) => l.city === 'Seul' || l.city === 'Dintorni / Gite'), sharedPlaces.places, metroNetwork),
    [sharedPlaces.places, metroNetwork]
  );
  const here: LatLng | null = geoState.status === 'active' && geoState.coords ? geoState.coords : null;

  /** Apre un posto dalla ricerca o dalla lista vicino a me: i posti non nostri hanno un segnaposto temporaneo */
  const openLocation = (loc: MapLocation, zoom = 16) => {
    setExtraLoc(isSyntheticLoc(loc) ? loc : null);
    handleSelectLocationRef.current(loc);
    // Con la ricerca aperta il blocco in alto è altissimo e il foglio è nascosto: il primo centraggio usa margini sbagliati.
    // Quando la ricerca si è chiusa e il foglio ha finito di salire, si centra di nuovo con i margini giusti.
    window.setTimeout(() => {
      if (isMobileRef.current) focusRef.current([loc.lat, loc.lng], zoom, 'mid');
    }, 420);
  };

  // Segnaposto temporaneo del posto non nostro aperto
  const extraMarkerRef = useRef<L.Marker | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    extraMarkerRef.current?.remove();
    extraMarkerRef.current = null;
    if (!extraLoc) return;
    const m = L.marker([extraLoc.lat, extraLoc.lng], { icon: makeMarkerIcon(extraLoc, currentSelectedLoc?.id === extraLoc.id, null, isMobile), zIndexOffset: 800 })
      .on('click', () => handleSelectLocationRef.current(extraLoc))
      .addTo(map);
    extraMarkerRef.current = m;
    return () => {
      m.remove();
    };
  }, [extraLoc, currentSelectedLoc, isMobile]);

  // Vicino a me: tappe e luoghi salvati entro 5 km in ordine di distanza, e gli amici con posizione condivisa
  const nearbyEntries = useMemo<NearbyEntry[]>(() => {
    if (!here) return [];
    return koreanDestinations
      .filter((l) => !isSyntheticLoc(l))
      .map((loc) => ({ loc, meters: distanceMeters(here, [loc.lat, loc.lng]), saved: loc.id.startsWith(PLACE_ID_PREFIX) }))
      .filter((e) => e.meters <= 5000)
      .sort((a, b) => a.meters - b.meters)
      .slice(0, 40);
  }, [here, koreanDestinations]);
  const nearbyFriends = useMemo<NearbyFriend[]>(() => {
    if (!here) return [];
    const now = Date.now();
    return groupLive.live
      .map((d) => {
        const sh = activeShare(d, now);
        if (!sh || d.uid === authUser?.id) return null;
        const t = authTravelers.find((x) => x.id === d.slot);
        return { name: t?.name ?? 'Amico', color: t?.color ?? '#22d3ee', meters: distanceMeters(here, [sh.lat, sh.lng]), ago: formatAgo(now - sh.at), lost: isLost(d, now) };
      })
      .filter((x): x is NearbyFriend => x !== null)
      .sort((a, b) => a.meters - b.meters);
  }, [here, groupLive.live, authUser, authTravelers]);

  /** Salva tra i luoghi del gruppo un posto non nostro (stazione, risultato, punto toccato) */
  const savePlaceFromMap = async (loc: MapLocation) => {
    if (!authUser?.id || !authUser.travelerId) {
      showNotice('Per salvare un luogo serve il profilo viaggiatore.');
      return;
    }
    try {
      await savePlace(authUser.id, authUser.travelerId, {
        name: loc.italianName,
        category: 'other',
        priority: 'nice',
        lat: loc.lat,
        lng: loc.lng,
        address: loc.id.startsWith(PIN_ID_PREFIX) ? '' : loc.district,
        link: '',
        note: loc.koreanName ?? ''
      });
      showNotice(`“${loc.italianName}” salvato tra i luoghi del gruppo.`);
      setExtraLoc(null);
      selectLocation(null);
      setSheetSnap('peek');
    } catch {
      /* l'errore è già nello stato dei luoghi */
    }
  };

  // ── Navigazione a piedi ──
  const [walkTarget, setWalkTarget] = useState<MapLocation | null>(null);
  const [walkRoute, setWalkRoute] = useState<WalkRoute | null>(null);
  const [walkLoading, setWalkLoading] = useState(false);
  const [walkFollow, setWalkFollow] = useState(true);
  const walkLineRef = useRef<L.Polyline | null>(null);
  const walkFetchAtRef = useRef(0);
  const walkFromRef = useRef<LatLng | null>(null);
  const walkBusyRef = useRef(false);

  const startWalkTo = (loc: MapLocation) => {
    setExtraLoc(isSyntheticLoc(loc) ? loc : null);
    setWalkTarget(loc);
    setWalkRoute(null);
    setWalkFollow(true);
    setMapMode('walk');
    if (geoState.status !== 'active') handleActivateRealGps({ route: false, recenter: false });
    // iOS chiede il permesso per la bussola, e solo dentro un tocco dell'utente
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    DOE?.requestPermission?.().catch(() => undefined);
  };
  const exitWalk = () => {
    setWalkTarget(null);
    setWalkRoute(null);
    setMapMode('explore');
    if (walkTarget) setSheetSnap('mid');
  };

  // Percorso: calcolato appena c'è la posizione; ricalcolato se ci si allontana dal tracciato (al più ogni 30 s)
  const walkProgress = useMemo(() => {
    if (!walkTarget || !here) return null;
    const direct = distanceMeters(here, [walkTarget.lat, walkTarget.lng]);
    if (!walkRoute) return { meters: direct, nextStep: null, offRoute: false, arrived: direct < 25 };
    const p = progressAlong(walkRoute, here);
    return { ...p, arrived: direct < 25 };
  }, [walkTarget, walkRoute, here]);

  useEffect(() => {
    if (mapMode !== 'walk' || !walkTarget || !here) return;
    const stale = walkRoute && walkProgress?.offRoute && Date.now() - walkFetchAtRef.current > 30000;
    const fromFar = walkFromRef.current && distanceMeters(walkFromRef.current, here) > 150 && walkRoute?.estimated;
    if (walkRoute && !stale && !fromFar) return;
    if (walkBusyRef.current && !stale) return;
    walkBusyRef.current = true;
    const ctrl = new AbortController();
    walkFetchAtRef.current = Date.now();
    walkFromRef.current = here;
    setWalkLoading(true);
    fetchWalkRoute(here, [walkTarget.lat, walkTarget.lng], ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) setWalkRoute(r);
      })
      .catch(() => undefined)
      .finally(() => {
        walkBusyRef.current = false;
        if (!ctrl.signal.aborted) setWalkLoading(false);
      });
    return () => {
      if (!walkBusyRef.current) ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMode, walkTarget, here, walkProgress?.offRoute]);

  // Tracciato sulla mappa
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    walkLineRef.current?.remove();
    walkLineRef.current = null;
    if (mapMode !== 'walk' || !walkRoute) return;
    const line = L.polyline(walkRoute.coords, {
      color: '#52d9e6',
      weight: 6,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: walkRoute.estimated ? '2 12' : undefined,
      interactive: false
    }).addTo(map);
    walkLineRef.current = line;
    if (!walkFollow || !here) {
      map.fitBounds(line.getBounds(), { paddingTopLeft: [40, topInset + 40], paddingBottomRight: [40, sheetHeight('peek', shellH, topInset) + 40] });
    }
    return () => {
      line.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMode, walkRoute]);

  // La mappa segue la posizione; trascinandola si smette di seguire
  useEffect(() => {
    if (!visible || mapMode !== 'walk' || !walkFollow || !here) return;
    const map = mapInstanceRef.current;
    if (!map) return;
    focusRef.current(here, Math.max(map.getZoom(), 16), 'peek');
  }, [visible, mapMode, walkFollow, here]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || mapMode !== 'walk') return;
    const stop = () => setWalkFollow(false);
    map.on('dragstart', stop);
    return () => {
      map.off('dragstart', stop);
    };
  }, [mapMode]);

  // Bussola e schermo acceso, solo mentre si naviga
  useEffect(() => {
    if (mapMode !== 'walk') {
      setHeading(null);
      return;
    }
    const onOrient = (e: DeviceOrientationEvent) => {
      const webkit = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
      const h = typeof webkit === 'number' ? webkit : e.absolute && e.alpha !== null ? (360 - e.alpha) % 360 : null;
      if (h !== null) setHeading((prev) => (prev !== null && Math.abs(prev - h) < 3 ? prev : h));
    };
    window.addEventListener('deviceorientationabsolute', onOrient as EventListener);
    window.addEventListener('deviceorientation', onOrient as EventListener);
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    let lock: { release: () => Promise<void> } | null = null;
    const acquire = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient as EventListener);
      window.removeEventListener('deviceorientation', onOrient as EventListener);
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [mapMode]);

  const walkState = useMemo<WalkState | null>(() =>
    mapMode === 'walk' && walkTarget
      ? {
          target: walkTarget,
          route: walkRoute,
          loading: walkLoading && !walkRoute,
          remainingMeters: walkProgress?.meters ?? null,
          nextStep: walkProgress?.nextStep ?? null,
          offRoute: walkProgress?.offRoute ?? false,
          arrived: walkProgress?.arrived ?? false,
          follow: walkFollow,
          gpsActive: geoState.status === 'active' && !!geoState.coords
        }
      : null, [mapMode, walkTarget, walkRoute, walkLoading, walkProgress, walkFollow, geoState.status, geoState.coords]);

  useEffect(() => {
    onWalkStateChange?.(walkState);
  }, [walkState, onWalkStateChange]);

  // The same Leaflet instance survives page changes; refresh its size when revealed.
  useEffect(() => {
    if (!visible) return;
    const frame = requestAnimationFrame(() => {
      mapInstanceRef.current?.invalidateSize({ pan: false, animate: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [visible]);

  // Uscite della metro (OpenStreetMap, salvate nell'app): numeri sulla mappa da zoom 16, solo sul telefono
  const exitsLayerRef = useRef<L.LayerGroup | null>(null);
  const exitsDataRef = useRef<[number, number, string][] | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMobile) return;
    const layer = L.layerGroup().addTo(map);
    exitsLayerRef.current = layer;
    let alive = true;
    const draw = () => {
      layer.clearLayers();
      const data = exitsDataRef.current;
      if (!data || map.getZoom() < 16) return;
      const b = map.getBounds().pad(0.1);
      let n = 0;
      for (const [lat, lng, ref] of data) {
        if (!b.contains([lat, lng])) continue;
        if (++n > 250) break;
        L.marker([lat, lng], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: '',
            iconSize: [20, 20],
            iconAnchor: [10, 10],
            html: `<div style="width:20px;height:20px;border-radius:6px;background:#0d1824;border:1.5px solid #52d9e6;color:#eaf0f6;font:700 10px/17px system-ui;text-align:center">${ref}</div>`
          })
        }).addTo(layer);
      }
    };
    const load = async () => {
      if (!exitsDataRef.current && map.getZoom() >= 16) {
        exitsDataRef.current = (await import('../data/seoulMetroExits.json')).default as [number, number, string][];
      }
      if (alive) draw();
    };
    map.on('moveend zoomend', load);
    void load();
    return () => {
      alive = false;
      map.off('moveend zoomend', load);
      layer.remove();
    };
  }, [isMobile]);

  // Luoghi condivisi: in viola, diversi dalle tappe ufficiali. Toccandone uno si apre la scheda con Percorso e Partenza.
  const placesLayerRef = useRef<L.LayerGroup | null>(null);
  const placeMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!placesLayerRef.current) placesLayerRef.current = L.layerGroup().addTo(map);
    const layer = placesLayerRef.current;
    layer.clearLayers();
    placeMarkersRef.current.clear();
    const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    for (const p of sharedPlaces.places) {
      const locId = `${PLACE_ID_PREFIX}${p.id}`;
      const isRouteEnd = mapMode === 'route' && (locId === selectedOriginId || locId === selectedDestinationId);
      if (placesFilter === 'stops' && !isRouteEnd) continue;
      if (placesFilter === 'todo' && p.visited && !isRouteEnd) continue;
      const c = categoryOf(p.category);
      const role = mapMode === 'route' ? (locId === selectedOriginId ? 'origin' : locId === selectedDestinationId ? 'destination' : null) : null;
      // Stessa forma e lo stesso comportamento delle tappe dell'itinerario (cerchio scuro, icona, bordo colorato);
      // il viola resta il colore dei luoghi salvati, il grigio quelli già visitati.
      const border = role === 'origin' ? '#38bdf8' : role === 'destination' ? '#34d399' : p.visited ? '#475569' : CATEGORY_STYLE.luogo.badge;
      const glow = role === 'origin' || role === 'destination' ? border : CATEGORY_STYLE.luogo.ring;
      const d = role ? 38 : isMobile ? 24 : 30;
      const iconSize = role ? 18 : isMobile ? 14 : 16;
      const icon = isMobile
        ? L.divIcon({
            className: 'custom-map-marker',
            html: `<div style="width:${d}px;height:${d}px;border-radius:50%;background:#0d1824;border:${role ? 3 : 2}px solid ${border};color:#fff;display:flex;align-items:center;justify-content:center;opacity:${p.visited ? 0.55 : 1};cursor:pointer;box-sizing:border-box"><span style="display:flex;line-height:0">${categoryIconSvg(c.id, iconSize)}</span></div>`,
            iconSize: [44, 44],
            iconAnchor: [22, 22]
          })
        : L.divIcon({
            className: 'custom-map-marker',
            html: `<div style="display:flex;align-items:center;justify-content:center;width:${d}px;height:${d}px;background-color:#090d16;border:${role ? 3 : 2}px solid ${border};border-radius:50%;box-shadow:0 0 ${role ? 20 : 8}px ${glow};color:#fff;opacity:${p.visited ? 0.55 : 1};cursor:pointer"><span style="display:flex">${categoryIconSvg(c.id, iconSize)}</span></div>`,
            iconSize: [d, d],
            iconAnchor: [d / 2, d / 2]
          });
      const marker = L.marker([p.lat, p.lng], { icon, zIndexOffset: role ? 900 : 700 })
        .on('click', () => handleSelectLocationRef.current(placeToLocation(p)))
        .addTo(layer);
      // Come per le tappe: il passaggio del mouse esiste solo con il puntatore, mai sul telefono
      // Stesso riquadro delle tappe dell'itinerario (poiTooltipHtml), così il passaggio è identico
      if (!isMobile && !noHoverDevice()) {
        marker.bindTooltip(poiTooltipHtml(placeToLocation(p), mapMode, selectedOriginId === 'gps_origin'), {
          direction: 'top',
          offset: [0, -16],
          className: 'poi-tooltip',
          opacity: 1
        });
      }
      placeMarkersRef.current.set(p.id, marker);
    }
  }, [sharedPlaces.places, placesFilter, mapMode, selectedOriginId, selectedDestinationId, isMobile]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    const id = sharedPlaces.focusId;
    if (!map || !id) return;
    const place = sharedPlaces.places.find((p) => p.id === id);
    if (!place) return;
    // Il luogo scelto dalla scheda "Luoghi" deve vedersi anche se il filtro lo nascondeva
    if (placesFilter === 'stops' || (placesFilter === 'todo' && place.visited)) setPlacesFilter('all');
    handleSelectLocationRef.current(placeToLocation(place));
    map.setView([place.lat, place.lng], Math.max(map.getZoom(), 17));
    focusPlace(null);
  }, [sharedPlaces.focusId, sharedPlaces.places, placesFilter, setPlacesFilter]);

  // Crea il livello delle linee quando mappa e dati sono pronti
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !metroNetwork) return;
    const layer = new MetroLayer(map, metroNetwork, { onSelectLine: selectLine });
    metroLayerRef.current = layer;
    map.attributionControl?.addAttribution('Linee metro © OpenStreetMap');
    return () => {
      layer.destroy();
      metroLayerRef.current = null;
    };
  }, [metroNetwork, selectLine]);

  useEffect(() => {
    metroLayerRef.current?.setTheme(mapTheme);
  }, [mapTheme, metroNetwork]);

  useEffect(() => {
    metroLayerRef.current?.setVisible(transitMode === 'bus' && mapMode === 'route' ? [] : metroVisible);
  }, [metroVisible, metroNetwork, transitMode, mapMode]);

  useEffect(() => {
    metroLayerRef.current?.setSelected(selectedLine);
  }, [selectedLine, metroNetwork]);

  // Le inquadrature della metro evitano le parti coperte da barra e foglio (telefono)
  useEffect(() => {
    if (metroLayerRef.current) metroLayerRef.current.insets = insetsFor(sheetSnap);
  }, [isMobile, sheetSnap, shellH, topInset, metroNetwork]);

  // Traccia l'ultima coppia origine/destinazione inquadrata per non spostare la vista a ogni tick GPS di 5 secondi
  const lastFittedKeyRef = useRef<string>('');

  // Isola sulla mappa la tratta metro attiva quando si è in modalità 'route'
  useEffect(() => {
    if (!metroLayerRef.current) return;
    if (mapMode === 'route' && currentMetroRoute) {
      const routeKey = `${selectedOriginId}|${selectedDestinationId}|${avoidArex ? 'no-arex' : 'all'}|${routePref}|${
        geoState.isSimulated ? geoState.simulatedPreset?.id ?? 'sim' : 'real'
      }`;
      const shouldAutoFit = lastFittedKeyRef.current !== routeKey && currentMetroRoute.reachable;
      if (shouldAutoFit) {
        lastFittedKeyRef.current = routeKey;
      }
      metroLayerRef.current.setActiveRoute(currentMetroRoute, shouldAutoFit);
    } else {
      lastFittedKeyRef.current = '';
      metroLayerRef.current.setActiveRoute(null, false);
    }
  }, [
    mapMode,
    currentMetroRoute,
    metroNetwork,
    selectedOriginId,
    selectedDestinationId,
    geoState.isSimulated,
    geoState.simulatedPreset
  ]);

  // La linea selezionata non può essere nascosta
  useEffect(() => {
    if (selectedLine && !metroVisible.has(selectedLine)) setSelectedLine(null);
  }, [metroVisible, selectedLine]);

  // Ricorda le scelte su questo dispositivo
  useEffect(() => {
    if (!metroNetwork) return;
    writeMetroPrefs({ visible: [...metroVisible], googleLines: showGoogleLines });
  }, [metroVisible, showGoogleLines, metroNetwork]);

  const toggleMetroLine = (id: string) =>
    setMetroVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Su telefono mappa e pannello sono uno sopra l'altro: porta in vista quello che è cambiato. */
  const isStacked = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;
  const revealMap = () => {
    if (isStacked() && !isMobileRef.current) mapContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const revealPanel = () => {
    if (isStacked() && !isMobileRef.current) sidebarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectLineFromPanel = (id: string | null) => {
    selectLine(id);
    if (id) {
      prepareMapView();
      metroLayerRef.current?.fitLine(id);
      revealMap();
    }
  };

  const focusStation = (key: string, lineId?: string) => {
    prepareMapView();
    metroLayerRef.current?.focusStation(key, lineId);
    revealMap();
  };

  const handleFocusRoutePoint = (
    latLng: LatLng,
    zoom = 16,
    stationKey?: string,
    lineId?: string
  ) => {
    prepareMapView();
    if (stationKey && metroLayerRef.current) {
      metroLayerRef.current.focusStation(stationKey, lineId);
    } else {
      focusLatLng(latLng, zoom, sheetSnapRef.current === 'full' ? 'mid' : sheetSnapRef.current);
    }
    revealMap();
  };

  /** Pulsante sulla mappa: spegne tutte le linee e le riaccende come prima. */
  const toggleAllMetro = () => {
    if (metroVisible.size > 0) {
      hiddenMetroRef.current = [...metroVisible];
      setMetroVisible(new Set());
    } else {
      const restore =
        hiddenMetroRef.current ?? metroNetwork?.lines.filter((l) => l.defaultVisible).map((l) => l.id) ?? [];
      setMetroVisible(new Set(restore));
    }
  };

  const selectedLineDef = selectedLine ? metroNetwork?.lines.find((l) => l.id === selectedLine) : undefined;

  // Telefono: scegliendo una categoria o un giorno la mappa inquadra i risultati (come una ricerca su Google Maps)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMobileRef.current || mapMode !== 'explore') return;
    if (activeCategory === 'all' && activeDay === 'all') return;
    const inKorea = filteredLocations.filter((l) => l.city === 'Seul' || l.city === 'Dintorni / Gite');
    const pts = (inKorea.length > 0 ? inKorea : filteredLocations).map((l) => [l.lat, l.lng] as LatLng);
    if (pts.length === 0) return;
    const { top, bottom } = insetsFor(sheetSnapRef.current === 'full' ? 'mid' : sheetSnapRef.current);
    map.fitBounds(L.latLngBounds(pts), {
      paddingTopLeft: [28, top + 16],
      paddingBottomRight: [28, bottom + 16],
      maxZoom: 14,
      animate: true
    });
    // solo quando cambiano i filtri scelti dall'utente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, activeDay]);

  // Segnaposto delle tappe: si ricreano quando cambiano i filtri o la modalità
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    Object.values(markersRef.current).forEach((m) => m.remove());
    markersRef.current = {};

    const isGpsOriginActive = selectedOriginId === 'gps_origin';

    filteredLocations.forEach((loc) => {
      const routeRole =
        mapMode === 'route'
          ? loc.id === selectedOriginId
            ? 'origin'
            : loc.id === selectedDestinationId
            ? 'destination'
            : 'dimmed'
          : null;

      const marker = L.marker([loc.lat, loc.lng], {
        icon: makeMarkerIcon(loc, selectedIdRef.current === loc.id, routeRole, isMobile),
        zIndexOffset: routeRole === 'origin' || routeRole === 'destination' ? 500 : 0
      });

      // Sul telefono non c'è il passaggio del mouse: i dettagli stanno nel foglio in basso
      if (!isMobile && !noHoverDevice()) {
        marker.bindTooltip(poiTooltipHtml(loc, mapMode, isGpsOriginActive), {
          direction: 'top',
          offset: [0, -16],
          className: 'poi-tooltip',
          opacity: 1
        });
      }

      marker.on('click', () => {
        if (mapModeRef.current === 'route') {
          // Se è attiva la posizione GPS come partenza, cliccare qualsiasi pin (inclusi i 4 alloggi) lo imposta come destinazione!
          if (selectedOriginIdRef.current === 'gps_origin') {
            setSelectedDestinationId(loc.id);
          } else if (loc.category === 'alloggio' && loc.id !== selectedOriginIdRef.current) {
            // Permette di scegliere un altro alloggio o impostarlo come partenza
            setSelectedOriginId(loc.id);
          } else {
            setSelectedDestinationId(loc.id);
          }
        } else if (isMobileRef.current) {
          handleSelectLocationRef.current(loc);
        } else {
          selectLocation(loc);
        }
      });

      marker.addTo(map);
      markersRef.current[loc.id] = marker;
    });
  }, [filteredLocations, mapMode, selectedOriginId, selectedDestinationId, isMobile]);

  // Evidenzia il segnaposto selezionato senza ricrearlo (in modalità explore)
  useEffect(() => {
    if (mapMode === 'route') return;
    Object.entries(markersRef.current).forEach(([id, marker]) => {
      const loc = MAP_LOCATIONS.find((l) => l.id === id);
      if (loc) marker.setIcon(makeMarkerIcon(loc, id === currentSelectedLoc?.id, null, isMobile));
    });
  }, [currentSelectedLoc, mapMode, isMobile]);

  /** Seleziona una tappa (o toglie la selezione con null): aggiorna il riquadro e il segnaposto. */
  const selectLocation = (loc: MapLocation | null) => {
    setCurrentSelectedLoc(loc);
    onSelectRef.current?.(loc);
  };

  const handleSelectLocation = (loc: MapLocation) => {
    selectLocation(loc);
    if (isMobileRef.current) {
      // Telefono: il foglio sale a metà con i dettagli e la tappa resta visibile sopra di esso
      setSheetSnap('mid');
      focusLatLng([loc.lat, loc.lng], 15, 'mid');
    } else {
      mapInstanceRef.current?.setView([loc.lat, loc.lng], 15, { animate: true });
    }
  };
  const handleSelectLocationRef = useRef(handleSelectLocation);
  handleSelectLocationRef.current = handleSelectLocation;

  useEffect(() => {
    if (!searchPin || !visible) return;
    if (mapMode === 'route') { setMapMode('explore'); return; }
    const frame = requestAnimationFrame(() => {
      openLocation(searchPin);
      onPinHandled?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [searchPin, visible, mapMode, onPinHandled, setMapMode]);

  const closePlace = () => {
    selectLocation(null);
    setSheetSnap('peek');
  };

  const resetFilters = () => {
    setSearchQuery('');
    setActiveCategory('all');
    setActiveCity('all');
    setActiveDay('all');
  };

  /** Pulsante "Percorso" del telefono: se c'è una tappa aperta diventa la destinazione */
  const startRouteFromUi = () => {
    if (
      currentSelectedLoc &&
      (currentSelectedLoc.city === 'Seul' || currentSelectedLoc.city === 'Dintorni / Gite')
    ) {
      setSelectedDestinationId(currentSelectedLoc.id);
    }
    setMapMode('route');
  };

  // Richiesta dalla scheda "Oggi": destinazione scelta, partenza dalla posizione GPS
  const handledRouteNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!routeRequest || handledRouteNonceRef.current === routeRequest.nonce) return;
    const dest = koreanDestinations.find((d) => d.id === routeRequest.destinationId);
    if (!dest) return;
    handledRouteNonceRef.current = routeRequest.nonce;
    setSelectedDestinationId(dest.id);
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      handleActivateRealGps({ route: true, recenter: true });
    } else {
      // Senza GPS si parte dall'alloggio (o da un altro alloggio se la meta è l'alloggio stesso)
      const start = accommodations.find((a) => a.id !== dest.id);
      if (start) setSelectedOriginId(start.id);
      setMapMode('route');
    }
  }, [routeRequest, koreanDestinations, accommodations, handleActivateRealGps, setMapMode]);

  const handleOriginChange = (id: string) => {
    if (id !== 'gps_origin') {
      setSelectedOriginId(id);
    } else if (geoState.status === 'active') {
      setSelectedOriginId('gps_origin');
    } else {
      handleActivateRealGps({ route: false });
    }
  };

  // ── Casa e prossima tappa (telefono) ──
  const [homeId, setHomeId] = useState<string | null>(() => loadHomeId() ?? defaultHomeId());
  const homeChosenRef = useRef<boolean>(loadHomeId() !== null);
  const homeLoc = useMemo(() => accommodations.find((a) => a.id === homeId) ?? null, [accommodations, homeId]);
  useEffect(() => {
    if (nightView && (mapMode !== 'route' || !homeLoc || selectedDestinationId !== homeLoc.id)) setNightView(null);
  }, [nightView, mapMode, homeLoc, selectedDestinationId]);
  const nightReturnActive = !!nightView && !!homeLoc && selectedDestinationId === homeLoc.id;
  const nightGpsReady = geoState.status === 'active' && !!geoState.coords &&
    !!geoState.lastUpdated && Date.now() - geoState.lastUpdated < 120_000 &&
    geoState.accuracyMeters != null && geoState.accuracyMeters <= 200 &&
    L.latLng(geoState.coords).distanceTo(L.latLng(37.5568, 126.9738)) < 120_000;
  const nightLocationState = geoState.status === 'requesting' ? 'requesting' : nightGpsReady ? 'ready' : 'unavailable';
  const nightLocationError = geoState.status === 'active' && !nightGpsReady
    ? 'Posizione imprecisa, non aggiornata o fuori Seul. Riprova il GPS.'
    : geoState.errorMessage;
  const nightNow = nowOrSim();
  const nightMetro = nightGpsReady && nightReturnActive ? nightMetroDecision(currentMetroRoute, nightNow) : null;
  const nightTaxi = nightGpsReady && geoState.coords && homeLoc && nightReturnActive
    ? nightTaxiEstimate(geoState.coords, [homeLoc.lat, homeLoc.lng], nightNow) : null;
  const nightPeople = presentSlots(presenceDateIso(nightNow)).length;
  const setHome = (loc: MapLocation) => {
    saveHomeId(loc.id);
    homeChosenRef.current = true;
    setHomeId(loc.id);
    showNotice(`Casa: ${loc.italianName}`);
  };
  const goHome = () => {
    if (!homeLoc) return;
    if (!homeChosenRef.current) showNotice(`Casa: ${homeLoc.italianName}. Per cambiarla apri un alloggio e tocca "Usa come casa".`);
    setSelectedDestinationId(homeLoc.id);
    setTransitMode('metro');
    setNightView('overview');
    if (geoState.status === 'active') {
      setSelectedOriginId('gps_origin');
      setMapMode('route');
    } else {
      handleActivateRealGps({ route: true, recenter: false });
    }
    setSheetSnap('full');
  };

  useQuickIntent('night', goHome);

  // Con un giorno scelto nei filtri vale quello (anche per provare), altrimenti il giorno del viaggio in corso
  const stopsDay = useMemo(
    () => (activeDay !== 'all' ? ITINERARY_DAYS.find((d) => d.id === activeDay) ?? null : tripDayAt()),
    [activeDay]
  );
  const todayStops = useMemo(() => stopsOfDay(stopsDay), [stopsDay]);
  const [doneStops, setDoneStops] = useState<string[]>([]);
  useEffect(() => {
    setDoneStops(stopsDay ? loadDone(stopsDay.id) : []);
  }, [stopsDay]);
  const markStopDone = useCallback(
    (id: string) => {
      if (!stopsDay) return;
      setDoneStops((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        saveDone(stopsDay.id, next);
        return next;
      });
    },
    [stopsDay]
  );
  const nextStopLoc = useMemo(() => todayStops.find((l) => !doneStops.includes(l.id)) ?? null, [todayStops, doneStops]);
  const nextStop: NextStop | null = nextStopLoc
    ? {
        loc: nextStopLoc,
        index: todayStops.indexOf(nextStopLoc) + 1,
        total: todayStops.length,
        meters: here ? distanceMeters(here, [nextStopLoc.lat, nextStopLoc.lng]) : null
      }
    : null;
  // Arrivato vicino alla tappa: segnata da sola (solo nel giorno vero del viaggio)
  useEffect(() => {
    if (!nextStopLoc || !here || stopsDay !== tripDayAt()) return;
    if (distanceMeters(here, [nextStopLoc.lat, nextStopLoc.lng]) < ARRIVED_METERS) markStopDone(nextStopLoc.id);
  }, [here, nextStopLoc, stopsDay, markStopDone]);

  // A piedi lo schermo resta acceso (dove il telefono lo permette), anche dopo un cambio di app
  const walking = mapMode === 'walk';
  useEffect(() => {
    if (!walking || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) void next.release().catch(() => undefined);
        else lock = next;
      } catch {
        /* non concesso (risparmio energetico): resta il comportamento normale */
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible' && (!lock || lock.released)) void acquire(); };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [walking]);

  const conditions = useMapConditions(isMobile);

  // Uscita consigliata all'arrivo: i dati delle uscite si scaricano solo quando serve un percorso
  const [exitAdvice, setExitAdvice] = useState<ExitAdvice | null>(null);
  useEffect(() => {
    if (!isMobile || mapMode !== 'route' || !currentMetroRoute?.reachable) {
      setExitAdvice(null);
      return;
    }
    let alive = true;
    void import('../data/seoulMetroExits.json').then((m) => {
      if (alive) setExitAdvice(exitForRoute(m.default as [number, number, string][], currentMetroRoute));
    });
    return () => { alive = false; };
  }, [isMobile, mapMode, currentMetroRoute]);

  // L'ultima corsa dipende dall'ora: si aggiorna ogni 30 secondi mentre il percorso è aperto
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => {
    if (mapMode !== 'route') return;
    const t = window.setInterval(() => setClockTick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, [mapMode]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lastMetro = useMemo(() => lastMetroForRoute(mapMode === 'route' ? currentMetroRoute : null), [currentMetroRoute, mapMode, clockTick]);

  const handleLocate = () => {
    if (geoState.status === 'active' && geoState.coords) {
      focusLatLng(geoState.coords, 15);
    } else {
      handleActivateRealGps({ route: false, recenter: true });
    }
  };

  const toggleDayChip = (d: number | 'all') => setActiveDay(d);

  /** Passa direttamente alla modalità Calcola Percorso Metro verso una specifica tappa o alloggio */
  const startRouteToLocation = (loc: MapLocation) => {
    if (loc.category === 'alloggio' && selectedOriginId !== 'gps_origin') {
      setSelectedOriginId(loc.id);
    } else {
      setSelectedDestinationId(loc.id);
    }
    setMapMode('route');
  };

  const jumpToView = (viewName: 'seoul' | 'alloggi' | 'hongdae' | 'gite' | 'pechino' | 'tiananmen') => {
    if (!mapInstanceRef.current) return;
    switch (viewName) {
      case 'seoul':
        mapInstanceRef.current.setView([37.5568, 126.9738], 12, { animate: true });
        break;
      case 'alloggi':
        mapInstanceRef.current.setView([37.555, 126.98], 13, { animate: true });
        setActiveCategory('alloggio');
        break;
      case 'hongdae':
        mapInstanceRef.current.setView([37.5568, 126.9238], 15, { animate: true });
        break;
      case 'gite':
        mapInstanceRef.current.setView([37.5, 126.85], 10, { animate: true });
        break;
      case 'pechino':
      case 'tiananmen':
        mapInstanceRef.current.setView([39.9055, 116.3976], 15, { animate: true });
        setActiveCity('all');
        const tiananmen = MAP_LOCATIONS.find((l) => l.id === 'beijing_tiananmen');
        if (tiananmen) selectLocation(tiananmen);
        break;
    }
  };

  const activeDestObj = koreanDestinations.find((d) => d.id === selectedDestinationId) ?? koreanDestinations[0];

  const routePanelEl = (<>
    {!isMobile && <div className="flex gap-4 px-4 shrink-0" aria-label="Mezzo di trasporto">
      {(['metro','bus'] as const).map(mode => <button type="button" key={mode} aria-pressed={mode === transitMode}
        className="min-h-11 text-sm aria-pressed:text-cyan-300" onClick={() => setTransitMode(mode)}>{mode === 'metro' ? 'Metro' : 'Bus'}</button>)}
    </div>}
    {transitMode === 'bus' ? <>
      {!isMobile && <div className="grid gap-2 px-4">{(['Da','A'] as const).map(label => <label key={label}>{label}
        <select className="w-full bg-slate-900 p-2" value={label === 'Da' ? selectedOriginId : selectedDestinationId}
          onChange={e => label === 'Da' ? setSelectedOriginId(e.target.value) : setSelectedDestinationId(e.target.value)}>
          {label === 'Da' && here && <option value="gps_origin">Posizione attuale</option>}
          {(label === 'Da' ? [...accommodations,...originCandidates] : koreanDestinations).map(loc => <option key={loc.id} value={loc.id}>{loc.italianName}</option>)}
        </select></label>)}</div>}
      <BusRoutes origin={activeOriginLocation} dest={activeDestObj} map={mapInstanceRef.current} focus={handleFocusRoutePoint}
        compact={isMobile} nightOnly={nightReturnActive && nightView === 'bus'} onSummary={setBusRouteSummary}
        here={geoState.isSimulated ? null : here} onEnableGps={() => handleActivateRealGps({ route: false, recenter: false })}
        fitRoute={(bounds) => {
          const {bottom} = insetsFor(sheetSnapRef.current);
          mapInstanceRef.current?.fitBounds(bounds, {
            paddingTopLeft: [32, 24], paddingBottomRight: [32, bottom + 24], maxZoom: 15,
            animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          });
        }}/>
    </> : (
    <MetroRoutePanel
    compact={isMobile}
    avoidArex={avoidArex}
    onToggleAvoidArex={toggleAvoidArex}
    network={metroNetwork}
    loading={!metroNetwork && !metroError}
    error={metroError}
    onRetry={() => setMetroAttempt((n) => n + 1)}
    accommodations={accommodations}
    destinations={koreanDestinations}
    activeOriginLocation={activeOriginLocation}
    selectedOriginId={selectedOriginId}
    onSelectOrigin={setSelectedOriginId}
    selectedDestinationId={selectedDestinationId}
    onSelectDestination={setSelectedDestinationId}
    currentRoute={currentMetroRoute}
    onFitRoute={() => {
      metroLayerRef.current?.fitActiveRoute();
      metroLayerRef.current?.replayRouteAnimation();
      revealMap();
    }}
    onReplayAnimation={() => {
      metroLayerRef.current?.fitActiveRoute();
      metroLayerRef.current?.replayRouteAnimation();
      revealMap();
    }}
    onFocusPoint={handleFocusRoutePoint}
    geoState={geoState}
    onActivateRealGps={handleActivateRealGps}
    onStopGps={handleStopGps}
    onActivateSimulatedGps={handleActivateSimulatedGps}
  />)}
  </>);

  const metroPanelEl = (
    <MetroPanel
    network={metroNetwork}
    loading={!metroNetwork && !metroError}
    error={metroError}
    onRetry={() => setMetroAttempt((n) => n + 1)}
    visible={metroVisible}
    onToggleLine={toggleMetroLine}
    onSetVisible={(ids) => setMetroVisible(new Set(ids))}
    selected={selectedLine}
    onSelectLine={selectLineFromPanel}
    onFitLine={(id) => metroLayerRef.current?.fitLine(id)}
    onFocusStation={focusStation}
    showGoogleLines={showGoogleLines}
    onToggleGoogleLines={() => setShowGoogleLines((v) => !v)}
  />
  );

  const realDataDrawer = (
    <RealMetroDataDrawer
    isOpen={isRealDataOpen}
    onClose={() => setIsRealDataOpen(false)}
    network={metroNetwork}
    onSelectLineOnMap={(lineId) => {
      setMapMode('explore');
      setSidebarTab('metro');
      selectLineFromPanel(lineId);
    }}
  />
  );

  const sourcesSection = (
  <section
    id="fonti-ufficiali-metro"
    className="p-4 rounded-2xl border border-slate-800/90 bg-slate-900/70 space-y-3"
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div>
        <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
          Fonti Ufficiali e Riferimenti Verificati · Rete Metropolitana di Seul
        </h3>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Tutti i dati su linee, numero stazioni, orari prima/ultima corsa, frequenze medie, tariffe T-money / Climate Card e tracciati ferroviari sono reali e verificati presso gli enti gestori ufficiali:
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          setIsRealDataOpen(true);
          if (isMobile) document.getElementById('map-data-overlay')?.scrollTo({ top: 0, behavior: 'smooth' });
          else window.scrollTo({ top: 320, behavior: 'smooth' });
        }}
        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold shrink-0 whitespace-nowrap"
      >
        Apri tabella dati reali ↑
      </button>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
      {OFFICIAL_METRO_SOURCES.map((source) => (
        <a
          key={source.id}
          href={source.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/90 hover:border-cyan-500/40 transition-colors flex flex-col justify-between gap-1.5 group"
        >
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-100 group-hover:text-cyan-300 transition-colors truncate">
                {source.organizationIt}
              </span>
              <ExternalLink className="w-3 h-3 text-slate-500 group-hover:text-cyan-400 shrink-0" />
            </div>
            <div className="text-[10px] font-mono text-slate-400">
              {source.organizationKo} · {source.organizationEn}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug pt-0.5">{source.roleIt}</p>
          </div>
          <div className="text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-900 flex items-center justify-between">
            <span className="truncate">{source.officialUrl.replace(/^https?:\/\//, '')}</span>
            <span className="shrink-0 text-emerald-400">Verificato {source.verifiedDate}</span>
          </div>
        </a>
      ))}
    </div>
  </section>
  );

  return (
    <div className={isMobile ? undefined : 'space-y-3 desk-map'}>
      {/* BARRA ESTERNA SOPRA LA MAPPA: MENU DATI REALI A TENDINA A SINISTRA + SWITCH MODALITÀ */}
      {!isMobile && (
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-2xl border border-slate-800 bg-slate-900/95">
        <div className="flex flex-wrap items-center gap-2">
          {/* Pulsante a sinistra per aprire il menu a tendina con i Dati Reali verificati della Metro di Seul */}
          <button
            type="button"
            onClick={() => setIsRealDataOpen((v) => !v)}
            aria-expanded={isRealDataOpen}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-colors whitespace-nowrap shrink-0 ${
              isRealDataOpen
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm'
                : 'bg-slate-950 text-emerald-300 border-emerald-500/40 hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Dati Reali Metro Seul</span>
            {isRealDataOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {/* Segmented control Esplora vs Calcola Percorso Metro */}
          <div className="grid grid-cols-2 sm:flex w-full sm:w-auto items-center gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setMapMode('explore')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'explore'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span className="sm:hidden">Esplora mappa</span>
              <span className="hidden sm:inline">Esplora Mappa & Legenda</span>
            </button>
            <button
              type="button"
              onClick={() => setMapMode('route')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'route'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Route className="w-4 h-4" />
              <span className="sm:hidden">Percorso metro</span>
              <span className="hidden sm:inline">Calcola Percorso Metro</span>
            </button>
          </div>

          {/* Pulsante rapido Attiva Posizione GPS nella barra superiore */}
          <button
            type="button"
            onClick={() => {
              if (geoState.status === 'active' && selectedOriginId === 'gps_origin') {
                if (geoState.coords) handleFocusRoutePoint(geoState.coords, 15);
              } else {
                handleActivateRealGps();
              }
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
              geoState.status === 'active'
                ? 'bg-cyan-950/60 border-cyan-400 text-cyan-200 hover:bg-cyan-900/60'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5 text-cyan-400" />
            <span>
              {geoState.status === 'active'
                ? geoState.isSimulated
                  ? 'GPS Simulato Attivo'
                  : 'GPS Live Attivo'
                : 'Usa Mia Posizione GPS'}
            </span>
          </button>
        </div>

        {/* Stato sintetico contestuale nella barra superiore */}
        <div className="text-xs text-slate-400 flex items-center gap-2 truncate px-1">
          {mapMode === 'route' && activeOriginLocation && activeDestObj ? (
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-slate-300 font-semibold whitespace-nowrap">
                {originLabel(activeOriginLocation)}
              </span>
              <span aria-hidden="true">→</span>
              <span className="text-cyan-300 font-semibold truncate">{activeDestObj.italianName}</span>
            </div>
          ) : (
            <span className="truncate">
              Attiva &ldquo;Calcola Percorso Metro&rdquo; o &ldquo;Usa Mia Posizione GPS&rdquo; per trovare la metro più vicina
            </span>
          )}
        </div>
      </div>
      )}

      {/* MENU A TENDINA SULLA SINISTRA CON I DATI REALI DELLA METRO DI SEUL */}
      {!isMobile && realDataDrawer}

      {/* CONTENITORE PRINCIPALE MAPPA + SIDEBAR */}
      <div
        ref={shellRef}
        className={
          isMobile
            ? 'map-shell-mobile fixed inset-x-0 z-40 isolate overflow-hidden bg-slate-950 overscroll-contain'
            : 'flex flex-col lg:flex-row lg:h-[860px] w-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl relative'
        }
        style={
          isMobile
            ? { top: shellTop, bottom: shellBottom ?? 'calc(4rem + env(safe-area-inset-bottom))' }
            : undefined
        }
      >
        {/* Sidebar Controls & Location Directory / Route Planner */}
        {!isMobile && (
        <div
          ref={sidebarRef}
          className="order-2 lg:order-none w-full lg:w-[430px] h-[640px] lg:h-auto flex flex-col bg-slate-900/95 border-t lg:border-t-0 lg:border-r border-slate-800 backdrop-blur-md z-10 shrink-0"
        >
          {/* Intestazione Pannello & Switcher Tema Mappa */}
          <div className="p-4 border-b border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                {mapMode === 'route' ? (
                  <>
                    <Route className="w-4 h-4 text-cyan-400" />
                    <span>Navigatore Metro Seul (GPS / Alloggio → Tappa)</span>
                  </>
                ) : (
                  <>
                    <Compass className="w-4 h-4 text-cyan-400" />
                    <span>Mappa Seul (Nomi in Inglese · Google Maps)</span>
                  </>
                )}
              </div>

              {/* REAL Working Map Theme Toggle */}
              <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0">
                <button
                  onClick={() => setMapTheme('dark')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    mapTheme === 'dark'
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Mappa notturna ad alto contrasto"
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Notte</span>
                </button>
                <button
                  onClick={() => setMapTheme('light')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    mapTheme === 'light'
                      ? 'bg-amber-400 text-slate-950 shadow-sm font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Mappa chiara completa"
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Chiara</span>
                </button>
              </div>
            </div>

            {mapMode === 'explore' && sidebarTab === 'places' && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cerca in italiano: alloggio, mercato, palazzo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
                />
              </div>
            )}

            {mapMode === 'explore' && (
              /* Quick preset jumps */
              <div className="flex flex-wrap gap-1.5 text-xs pt-0.5">
                <button
                  onClick={() => jumpToView('alloggi')}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 border border-blue-500/40 font-bold transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>4 Alloggi Enko</span>
                </button>
                <button
                  onClick={() => jumpToView('seoul')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors font-medium whitespace-nowrap"
                >
                  Panoramica Seul
                </button>
                <button
                  onClick={() => jumpToView('hongdae')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 transition-colors font-medium whitespace-nowrap"
                >
                  Hongdae
                </button>
                <button
                  onClick={() => jumpToView('gite')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 transition-colors font-medium whitespace-nowrap"
                >
                  Gite Esterne
                </button>
                <button
                  onClick={() => jumpToView('pechino')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 transition-colors font-medium whitespace-nowrap"
                >
                  Scalo Pechino
                </button>
                <button
                  onClick={() => jumpToView('tiananmen')}
                  className="px-2.5 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 text-red-300 border border-red-500/30 transition-colors font-bold flex items-center gap-1 shadow-sm whitespace-nowrap"
                  title="Vola direttamente alla Piazza Tiananmen"
                >
                  <span>Piazza Tiananmen</span>
                </button>
              </div>
            )}
          </div>

          {mapMode === 'route' ? (
            /* MODALITÀ CALCOLO PERCORSO METRO */
            routePanelEl
          ) : (
            /* MODALITÀ ESPLORA MAPPA & LEGENDA */
            <>
              {/* Tappe / Metro */}
              <div className="px-4 pt-3 pb-2 border-b border-slate-800" role="tablist" aria-label="Contenuto del pannello">
                <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    role="tab"
                    aria-selected={sidebarTab === 'places'}
                    onClick={() => setSidebarTab('places')}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      sidebarTab === 'places' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" /> Tappe
                  </button>
                  <button
                    role="tab"
                    aria-selected={sidebarTab === 'metro'}
                    onClick={() => setSidebarTab('metro')}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      sidebarTab === 'metro' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <TrainFront className="w-3.5 h-3.5" /> Metro & AREX
                    {metroNetwork && (
                      <span className="text-[10px] font-mono tabular-nums text-slate-500">
                        {metroVisible.size}/{metroNetwork.lines.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {sidebarTab === 'metro' ? (
                metroPanelEl
              ) : (
                <>
                  {/* Luoghi aggiunti dal gruppo */}
                  {sharedPlaces.places.length > 0 && (
                    <div className="p-3.5 border-b border-slate-800 space-y-2" data-testid="map-places-filter">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Cosa mostrare ({sharedPlaces.places.length} luoghi aggiunti):</div>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cosa mostrare sulla mappa">
                        {([['all', 'Tappe e aggiunti'], ['stops', 'Solo tappe'], ['added', 'Solo aggiunti'], ['todo', 'Da visitare']] as const).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setPlacesFilter(id)}
                            aria-pressed={placesFilter === id}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${placesFilter === id ? 'bg-violet-500 text-white shadow-md' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'}`}
                            data-testid={`map-places-${id}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Filter Categories */}
                  <div className="p-3.5 border-b border-slate-800 space-y-2.5">
                    <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Filtra Categoria Tappe:</span>
                      {activeCategory !== 'all' && (
                        <button
                          onClick={() => setActiveCategory('all')}
                          className="text-cyan-400 hover:underline lowercase font-normal"
                        >
                          mostra tutte
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setActiveCategory('all')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                          activeCategory === 'all'
                            ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20'
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        Tutte ({MAP_LOCATIONS.length})
                      </button>

                      {/* Alloggio Category (4 options Enko Stay) */}
                      <button
                        onClick={() => setActiveCategory('alloggio')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                          activeCategory === 'alloggio'
                            ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 ring-1 ring-blue-400'
                            : 'bg-blue-950/40 text-blue-300 border border-blue-500/30 hover:bg-blue-900/50'
                        }`}
                      >
                        Alloggi ({MAP_LOCATIONS.filter((l) => l.category === 'alloggio').length})
                      </button>

                      <button
                        onClick={() => setActiveCategory('cultura')}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                          activeCategory === 'cultura'
                            ? 'bg-purple-600 text-white shadow-md'
                            : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Cultura
                      </button>
                      <button
                        onClick={() => setActiveCategory('nightlife')}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                          activeCategory === 'nightlife'
                            ? 'bg-pink-600 text-white shadow-md'
                            : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Nightlife
                      </button>
                      <button
                        onClick={() => setActiveCategory('food')}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                          activeCategory === 'food'
                            ? 'bg-amber-600 text-white shadow-md'
                            : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Food & Mercati
                      </button>
                      <button
                        onClick={() => setActiveCategory('natura')}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                          activeCategory === 'natura'
                            ? 'bg-emerald-600 text-white shadow-md'
                            : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Parchi & Hike
                      </button>
                      <button
                        onClick={() => setActiveCategory('gita')}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                          activeCategory === 'gita'
                            ? 'bg-sky-600 text-white shadow-md'
                            : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        Gite Esterne
                      </button>
                    </div>

                    {/* Day selection dropdown */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/60">
                      <span className="text-slate-400 text-xs flex items-center gap-1 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                        Giorno Viaggio:
                      </span>
                      <select
                        value={activeDay}
                        onChange={(e) => setActiveDay(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-500 max-w-[220px]"
                      >
                        <option value="all">Tutti i giorni (1 - 20 Mar)</option>
                        {ITINERARY_DAYS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.dateStr.split(' ')[0]} Mar · {d.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Scrollable Location List */}
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-2.5 space-y-1">
                    {filteredLocations.map((loc) => {
                      const isSelected = currentSelectedLoc?.id === loc.id;
                      const isAccommodation = loc.category === 'alloggio';
                      const isValorant = loc.id === 'valorant_masters_arena';

                      return (
                        <button
                          key={loc.id}
                          onClick={() => handleSelectLocation(loc)}
                          className={`w-full text-left p-3 rounded-xl transition-all overflow-hidden ${
                            isSelected
                              ? 'bg-slate-800 text-white shadow-lg border border-cyan-500/50 ring-1 ring-cyan-500/20'
                              : isAccommodation
                              ? 'bg-blue-950/20 border border-blue-500/30 hover:bg-blue-900/40 text-slate-200'
                              : isValorant
                              ? 'bg-red-950/20 border border-red-500/30 hover:bg-red-900/40 text-slate-200'
                              : 'hover:bg-slate-800/50 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5 min-w-0">
                            <div className="font-semibold text-xs text-slate-100 flex items-center gap-2 min-w-0 flex-1">
                              <span className="shrink-0 text-sm">
                                {loc.category === 'alloggio' && ''}
                                {loc.category === 'cultura' && (isValorant ? '' : '')}
                                {loc.category === 'nightlife' && ''}
                                {loc.category === 'food' && ''}
                                {loc.category === 'natura' && ''}
                                {loc.category === 'gita' && ''}
                                {loc.category === 'logistica' && ''}
                              </span>
                              <span className="truncate">{loc.italianName}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 shrink-0 font-mono max-w-[125px] truncate text-right">
                              {loc.district}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-400 line-clamp-2 mt-1.5 pl-6">
                            {loc.description}
                          </p>

                          {isValorant && (
                            <div className="mt-1 pl-6 text-[10px] text-red-400 font-bold flex items-center gap-1">
                              <span>Sede TBD: Riot Games deve ancora annunciare l&apos;arena</span>
                            </div>
                          )}

                          {loc.mustTry && (
                            <div className="mt-1 pl-6 text-[10px] text-amber-400 font-semibold">
                              Da provare: {loc.mustTry}
                            </div>
                          )}
                        </button>
                      );
                    })}

                    {filteredLocations.length === 0 && (
                      <div className="p-8 text-center text-slate-500 text-xs">
                        Nessuna tappa corrisponde ai filtri selezionati.
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
        )}

        {/* Map Canvas */}
        <div
          className={
            isMobile
              ? 'absolute inset-0 isolate'
              : 'isolate order-1 lg:order-none lg:flex-1 h-[62vh] min-h-[360px] max-h-[560px] lg:h-full lg:max-h-none relative'
          }
        >
          <div ref={mapContainerRef} className="w-full h-full" />

          {!isMobile && (
          <>

          {/* Interruttore rapido delle linee metro (solo in modalità Esplora) */}
          {metroNetwork && mapMode === 'explore' && (
            <button
              onClick={toggleAllMetro}
              aria-pressed={metroVisible.size > 0}
              className={`absolute top-4 right-4 z-[400] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border backdrop-blur-md shadow-xl transition-colors whitespace-nowrap ${
                metroVisible.size > 0
                  ? 'bg-slate-900/95 border-cyan-500/50 text-cyan-300 hover:bg-slate-800'
                  : 'bg-slate-900/95 border-slate-700 text-slate-400 hover:text-white'
              }`}
              title={metroVisible.size > 0 ? 'Nascondi tutte le linee metro' : 'Mostra le linee metro'}
            >
              <TrainFront className="w-3.5 h-3.5" />
              {metroVisible.size > 0 ? 'Metro visibile' : 'Metro nascosta'}
            </button>
          )}

          {/* Badge informativo in alto sulla mappa in modalità Calcola Percorso Metro */}
          {mapMode === 'route' && currentMetroRoute && (
            <div className="absolute top-4 left-4 right-4 z-[400] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              <div className="bg-slate-900/95 border border-slate-700 rounded-xl px-3.5 py-2 backdrop-blur-md text-xs shadow-xl flex items-center gap-2.5 pointer-events-auto">
                <Route className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">
                    {originLabel(currentMetroRoute.origin)}{' '}
                    → {currentMetroRoute.destination.italianName}
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                    {currentMetroRoute.reachable
                      ? `~${currentMetroRoute.estimatedTotalMinutes} min · ${currentMetroRoute.totalStops} fermate · ${
                          currentMetroRoute.totalTransfers === 0
                            ? 'Diretto senza cambi'
                            : `${currentMetroRoute.totalTransfers} ${
                                currentMetroRoute.totalTransfers === 1 ? 'cambio' : 'cambi'
                              }`
                        }`
                      : currentMetroRoute.originOutOfMetroCoverage
                      ? 'Posizione GPS fuori dalla copertura della metro di Seul'
                      : 'Nessuna tratta metro disponibile'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Floating Day / Selected Line badge (in modalità Esplora) */}
          {mapMode === 'explore' && (
            <div className="absolute top-4 left-4 z-[400] flex flex-wrap gap-2 max-w-[calc(100%-11rem)]">
              {selectedLineDef && (
                <div
                  className="bg-slate-900/95 border rounded-xl pl-2 pr-1 py-1 backdrop-blur-md text-xs shadow-xl flex items-center gap-2"
                  style={{ borderColor: `${selectedLineDef.color}aa` }}
                >
                  <LineBadge line={selectedLineDef} size="sm" />
                  <span className="font-semibold text-white">{selectedLineDef.it}</span>
                  <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                    {lineStationKeys(selectedLineDef).length} staz.
                  </span>
                  {sidebarTab !== 'metro' && (
                    <button
                      onClick={() => {
                        setSidebarTab('metro');
                        revealPanel();
                      }}
                      className="px-1.5 py-0.5 rounded text-cyan-300 hover:bg-slate-800 inline-flex items-center gap-1"
                      title="Mostra le stazioni nel pannello"
                    >
                      <Info className="w-3 h-3" /> Stazioni
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedLine(null)}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                    aria-label="Deseleziona linea"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {activeDay !== 'all' && (
                <div className="bg-slate-900/95 border border-cyan-500/50 rounded-xl px-3 py-1.5 backdrop-blur-md text-xs shadow-xl flex items-center gap-2">
                  <div className="flex items-center gap-1.5 text-cyan-300 font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    <span>
                      {activeDay === 0 ? '1 Mar (Malpensa)' : `${activeDay + 1} Mar`}
                      {(() => {
                        const matchedDay = ITINERARY_DAYS.find((d) => d.id === activeDay);
                        return matchedDay ? ` · ${matchedDay.title}` : '';
                      })()}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                      · {filteredLocations.length} tappe
                    </span>
                  </div>
                  <button
                    onClick={() => setActiveDay('all')}
                    className="ml-1 p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                    title="Rimuovi filtro giorno"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Selected location detail banner on bottom overlay (in modalità Esplora) */}
          {mapMode === 'explore' && currentSelectedLoc && (
            <div className="absolute bottom-4 left-4 right-16 z-[400] bg-slate-900/95 border border-slate-700 rounded-2xl p-4 pr-10 shadow-2xl backdrop-blur-md max-w-lg animate-in fade-in duration-150">
              <button
                onClick={() => selectLocation(null)}
                className="absolute top-2 right-2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                aria-label="Chiudi dettagli tappa"
                title="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-cyan-400 uppercase tracking-wide">
                    {currentSelectedLoc.district} · {currentSelectedLoc.city}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {currentSelectedLoc.italianName}
                    {currentSelectedLoc.koreanName ? (
                      <span className="text-xs font-normal text-slate-400 ml-1.5">
                        ({currentSelectedLoc.koreanName})
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-300 mt-1 line-clamp-2">
                    {currentSelectedLoc.description}
                  </p>
                  {currentSelectedLoc.mustTry && (
                    <div className="text-xs text-amber-300 mt-1.5 font-medium">
                      Specialità: {currentSelectedLoc.mustTry}
                    </div>
                  )}
                  {(currentSelectedLoc.city === 'Seul' ||
                    currentSelectedLoc.city === 'Dintorni / Gite') && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDestinationId(currentSelectedLoc.id);
                          setMapMode('route');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Calcola Percorso Metro fin qui</span>
                      </button>
                      {(currentSelectedLoc.category === 'alloggio' || currentSelectedLoc.category === 'luogo') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOriginId(currentSelectedLoc.id);
                            setMapMode('route');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Home className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Imposta come partenza</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2 shrink-0">
                  <a
                    href={getNaverMapSearchUrl(currentSelectedLoc)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-bold bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 border border-emerald-500/40 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    title={currentSelectedLoc.koreanName ? `Cerca "${currentSelectedLoc.koreanName}" su Naver Map` : 'Cerca su Naver Map'}
                  >
                    <span>Naver Map</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${currentSelectedLoc.lat},${currentSelectedLoc.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          )}
          </>
          )}
        </div>

        {/* VERSIONE PER TELEFONO: ricerca, chip, pulsanti e foglio trascinabile sopra la mappa a tutto schermo */}
        {isMobile && (
          <>
            <MobileMapOverlay
              shellH={shellH}
              topInset={topInset}
              onTopInset={handleTopInset}
              snap={sheetSnap}
              onSnap={setSheetSnap}
              transitMode={transitMode}
              mapMode={mapMode}
              onExitRoute={() => setMapMode('explore')}
              onStartRoute={startRouteFromUi}
              searchSlot={
                <MapSearch
                  items={searchItems}
                  here={here}
                  open={searchOpen}
                  onOpen={() => setSearchOpen(true)}
                  onClose={() => setSearchOpen(false)}
                  onPick={openLocation}
                  panelHeight={Math.max(200, shellH - 140)}
                />
              }
              searchOpen={searchOpen}
              here={here}
              onWalkTo={startWalkTo}
              onSavePlace={currentSelectedLoc && isSyntheticLoc(currentSelectedLoc) ? savePlaceFromMap : undefined}
              nearbyPanel={<NearbyList gpsActive={!!here} here={here} onLocate={handleLocate} entries={nearbyEntries} friends={nearbyFriends} onPick={openLocation} />}
              walk={walkState}
              onExitWalk={exitWalk}
              onEnableGps={() => handleActivateRealGps({ route: false, recenter: false })}
              onToggleFollow={() => setWalkFollow((v) => !v)}
              searchQuery={searchQuery}
              onSearchQuery={setSearchQuery}
              activeCategory={activeCategory}
              onCategory={(c) => setActiveCategory((prev) => (prev === c ? 'all' : c))}
              activeDay={activeDay}
              onDay={toggleDayChip}
              onResetFilters={resetFilters}
              placesFilter={placesFilter}
              onPlacesFilter={setPlacesFilter}
              addedCount={sharedPlaces.places.length}
              places={filteredLocations}
              selected={currentSelectedLoc}
              onPickPlace={handleSelectLocation}
              onClosePlace={closePlace}
              onRouteTo={(loc) => {
                setSelectedDestinationId(loc.id);
                setMapMode('route');
              }}
              onRouteFrom={(loc) => {
                setSelectedOriginId(loc.id);
                setMapMode('route');
              }}
              sheetTab={sidebarTab}
              onSheetTab={setSidebarTab}
              metroReady={Boolean(metroNetwork)}
              offlineBg={offlineBg}
              metroVisibleCount={metroVisible.size}
              metroLineCount={metroNetwork?.lines.length ?? 0}
              onToggleAllMetro={toggleAllMetro}
              selectedLine={selectedLineDef}
              selectedLineStations={selectedLineDef ? lineStationKeys(selectedLineDef).length : 0}
              onClearLine={() => setSelectedLine(null)}
              onShowLineStations={() => {
                setSidebarTab('metro');
                setSheetSnap('mid');
              }}
              mapTheme={mapTheme}
              onMapTheme={setMapTheme}
              showGoogleLines={showGoogleLines}
              onToggleGoogleLines={() => setShowGoogleLines((v) => !v)}
              onOpenRealData={() => setIsRealDataOpen(true)}
              geoState={geoState}
              onLocate={handleLocate}
              notice={mapNotice}
              accommodations={accommodations}
              origins={originCandidates}
              destinations={koreanDestinations}
              avoidArex={avoidArex}
              onToggleAvoidArex={toggleAvoidArex}
              originId={activeOriginLocation.id}
              destinationId={selectedDestinationId}
              onOrigin={handleOriginChange}
              onDestination={setSelectedDestinationId}
              route={currentMetroRoute}
              busRouteSummary={busRouteSummary}
              onTransitMode={setTransitMode}
              routeOriginName={activeOriginLocation.italianName}
              routeDestinationName={activeDestObj.italianName}
              onFitRoute={() => {
                prepareMapView();
                metroLayerRef.current?.fitActiveRoute();
                metroLayerRef.current?.replayRouteAnimation();
              }}
              metroPanel={metroPanelEl}
              routePanel={routePanelEl}
              homeId={homeLoc?.id ?? null}
              onGoHome={goHome}
              homeLocation={homeLoc}
              nightView={nightReturnActive ? nightLocationState === 'ready' ? nightView : 'overview' : null}
              nightLocationState={nightLocationState}
              nightLocationError={nightLocationError}
              nightMetro={nightMetro}
              nightDuration={nightGpsReady && currentMetroRoute?.reachable ? currentMetroRoute.estimatedTotalMinutes : null}
              nightTaxi={nightTaxi}
              nightPeople={nightPeople}
              onNightDetail={(mode) => {
                setTransitMode(mode);
                setNightView(mode);
                setSheetSnap('mid');
              }}
              onNightOverview={() => {
                setNightView('overview');
                setSheetSnap('full');
              }}
              onCloseNightReturn={() => {
                setNightView(null);
                setMapMode('explore');
              }}
              onRetryNightLocation={() => handleActivateRealGps({ route: true, recenter: false })}
              onSetHome={setHome}
              nextStop={nextStop}
              onNextStopOpen={() => nextStopLoc && openLocation(nextStopLoc)}
              onNextStopDone={() => nextStopLoc && markStopDone(nextStopLoc.id)}
              lastMetro={lastMetro}
              conditions={conditions}
              exitAdvice={exitAdvice}
              routeToHome={!!homeLoc && selectedDestinationId === homeLoc.id}
            />

            {isRealDataOpen && (
              <div id="map-data-overlay" className="absolute inset-0 z-[600] overflow-y-auto overscroll-contain bg-slate-950 p-3 space-y-3">
                {realDataDrawer}
                {sourcesSection}
              </div>
            )}
          </>
        )}
      </div>

      {/* SEZIONE FONTI UFFICIALI E VERIFICATE A FONDO MAPPA */}
      {!isMobile && sourcesSection}
    </div>
  );
};
