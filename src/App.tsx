import { isNativeApp } from './native/platform';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { pageFromUrl, rememberPage, takeRememberedPage, writePageToUrl } from './pageAddress';
import { useHeroAnimation } from './components/HeroVideo';
import { DesktopPageHero } from './components/desktop/DesktopPageHero';
import { BrandIcon } from './components/BrandIcon';
import { TRIP_META } from './data/tripData';
import { OFFICIAL_METRO_SOURCES } from './data/seoulMetroOfficialData';
import { ItineraryView } from './components/ItineraryView';
import { DesktopItinerary } from './components/desktop/DesktopItinerary';
import { InteractiveMap } from './components/InteractiveMap';
import { WalkMiniPanel } from './map/WalkMiniPanel';
import { feedback, useWalkNotice } from './native/tripActions';
import type { WalkState } from './map/WalkPanel';
import { AccommodationsView } from './components/AccommodationsView';
import { FlightsAndLayoverView } from './components/FlightsAndLayoverView';
import { BudgetTrackerView } from './components/BudgetTrackerView';
import { ExpensesView } from './components/ExpensesView';
import { PracticalGuideView } from './components/PracticalGuideView';
import { PdfViewerModal } from './components/PdfViewerModal';
import { useItineraryPdf } from './components/useItineraryPdf';
import { useItineraryOverrideSync } from './components/useItineraryOverrideSync';
import { useItineraryVersion } from './utils/itineraryOverride';
import { hasResumeFlag } from './services/pendingCamera';
import { hasDraftFlag } from './wallet/walletStore';
import { GroupView } from './components/GroupView';
import { WeatherView } from './components/WeatherView';
import { TodayView } from './components/TodayView';
import { DesktopCover } from './components/desktop/DesktopCover';
import { DesktopSidebar } from './components/desktop/DesktopSidebar';
import { WalletView } from './components/WalletView';
import { GroupLiveEngine } from './components/group/GroupLive';
import { ShowKoreanView } from './components/ShowKoreanView';
import { PlacesView } from './components/PlacesView';
import { SosView } from './components/SosView';
import { NavEditor } from './components/NavEditor';
import { NotificationBell, TripNotifierEngine } from './components/NotificationCenter';
import { useNavPrefs } from './utils/navPrefs';
import { ChangelogView } from './components/ChangelogView';
import { APP_VERSION } from './data/changelog';
import { SharedGalleryView } from './components/SharedGalleryView';
import { PackingListView } from './components/PackingListView';
import { GoogleAuthModal } from './components/GoogleAuthModal';
import { LoginScreen } from './components/auth/LoginScreen';
import { OnboardingScreen } from './components/auth/OnboardingScreen';
import { useAuth } from './auth/AuthContext';
import { useInstallPrompt, useMediaQuery, useUpdateAvailable, BUILD_ID } from './pwa';
import { useSyncPushRegistration } from './notifications';
import { PushToggle } from './components/PushToggle';
import { MobileBottomNav, MoreSheet, QuickActionsSheet, useBackToClose, type QuickAction } from './components/mobile/MobileShell';
import { SECTIONS, sectionById } from './components/mobile/sections';
import { TripCardView } from './components/TripCardView';
import { CapsuleView } from './components/CapsuleView';
import { TripRecapView } from './components/TripRecapView';
import { BookingsPanel } from './components/group/BookingsPanel';
import { FeedbackView } from './components/FeedbackView';
import { useFeedback } from './services/feedbackService';
import { isSlot } from './types/expenses';
import { requestIntent } from './utils/quickIntent';
import { 
  Sparkles, Download, Home, Users, ChevronDown, CheckCircle, LogOut, Loader2, UserCog, CloudSun, Camera,
  CalendarDays, Map, Plane, Coins, BookOpen, FileText, Luggage, X, Smartphone, Share, SquarePlus, Wallet, History, Compass, Languages, WalletCards, Bookmark, ShieldAlert
} from 'lucide-react';

/**
 * Il sito è accessibile solo dopo l'accesso con Google (Firebase) e il completamento del profilo.
 */
export default function App() {
  const { status } = useAuth();
  useEffect(() => {
    if (status === 'loading') return;
    const frame = requestAnimationFrame(() => {
      (window as Window & { __hideSplash?: (authReady: boolean) => void }).__hideSplash?.(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [status]);
  // Login richiesto: ricorda la pagina del link, così si riapre dopo l'accesso
  useEffect(() => {
    if (status === 'signedOut') {
      const requested = pageFromUrl(window.location.search);
      if (requested) rememberPage(requested);
    }
  }, [status]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[#090d16] flex items-center justify-center text-slate-400 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
        Caricamento del viaggio…
      </div>
    );
  }
  if (status === 'signedOut') return <LoginScreen />;
  if (status === 'needsProfile') return <OnboardingScreen />;
  return <TripPortal />;
}

type Tab = 'cover' | 'today' | 'scheda' | 'capsula' | 'recap' | 'wallet' | 'show' | 'places' | 'sos' | 'itinerary' | 'accommodations' | 'map' | 'weather' | 'gallery' | 'packing' | 'bookings' | 'expenses' | 'flights' | 'budget' | 'guide' | 'pdf' | 'group' | 'feedback' | 'changelog';

/** Tipo di animazione d'ingresso della pagina (vedi index.css, classi page-anim-*). */
type PageAnimKind = 'none' | 'rise' | 'slide-left' | 'slide-right' | 'fade';
const PAGE_ANIM_CLASS: Record<PageAnimKind, string> = {
  none: '',
  rise: 'page-anim-rise',
  'slide-left': 'page-anim-slide-left',
  'slide-right': 'page-anim-slide-right',
  fade: 'page-anim-fade',
};

/**
 * Sceglie l'animazione in base a come si passa da una pagina all'altra:
 * dalla copertina (o da Oggi sul telefono) la pagina sale; tra sezioni dello stesso gruppo scorre
 * nella direzione della barra; altrove sfuma.
 */
function pageTransition(from: Tab, to: Tab, desktop: boolean): PageAnimKind {
  const isHome = (t: Tab) => t === 'cover' || (t === 'today' && !desktop);
  if (isHome(from) && !isHome(to)) return 'rise';
  const a = sectionById(from);
  const b = sectionById(to);
  if (a && b && a.group && a.group === b.group) {
    return SECTIONS.indexOf(b) > SECTIONS.indexOf(a) ? 'slide-right' : 'slide-left';
  }
  return 'fade';
}

const ALL_TABS: Tab[] = ['today', 'scheda', 'capsula', 'recap', 'wallet', 'show', 'places', 'sos', 'itinerary', 'accommodations', 'map', 'weather', 'gallery', 'packing', 'bookings', 'expenses', 'flights', 'budget', 'guide', 'pdf', 'group', 'feedback', 'changelog'];

/** Desktop may open a page from its URL. Mobile cold launches always start at Oggi. */
function initialTab(): Tab {
  if (typeof window === 'undefined') return 'itinerary';
  const isPhone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023.98px)').matches;
  const urlPage = pageFromUrl(window.location.search);
  const widgetPage = new URLSearchParams(window.location.search).get('widget');
  if (widgetPage === 'home') {
    sessionStorage.setItem('ready-widget-home', '1');
    return 'today';
  }
  if (widgetPage && ['today', 'itinerary', 'recap', 'map', 'wallet', 'group', 'weather', 'sos', 'places', 'show', 'flights'].includes(widgetPage)) return widgetPage as Tab;
  // Sul telefono si parte da Oggi, tranne toccando una notifica della capsula o dei feedback: apre subito quella pagina
  const fromUrl = isPhone ? (urlPage === 'capsula' || urlPage === 'feedback' ? urlPage : null) : urlPage;
  if (fromUrl && (ALL_TABS as string[]).includes(fromUrl)) return fromUrl as Tab;
  // La condivisione dal telefono deve aprire Luoghi anche se era stata ricordata un'altra pagina
  const sp = new URLSearchParams(window.location.search);
  if (isPhone && (sp.has('url') || sp.has('text') || sp.has('title'))) return 'places';
  // Ritorno dal login senza indirizzo: riapri la pagina richiesta prima dell'accesso
  const remembered = takeRememberedPage();
  if (!fromUrl && remembered && (ALL_TABS as string[]).includes(remembered)) return remembered as Tab;
  // Condivisione dal telefono (Android): un link o un testo diventa un nuovo luogo
  if (!fromUrl && (sp.has('url') || sp.has('text') || sp.has('title'))) return 'places';
  // Ritorno dall'app Fotocamera: riapri la galleria con la foto da confermare
  if (hasResumeFlag()) return 'gallery';
  // Ritorno dalla galleria o dalla fotocamera mentre si compilava una scheda del Wallet
  if (hasDraftFlag()) return 'wallet';
  // Durante il viaggio (o con ?sim=) si apre direttamente "Oggi"
  const params = new URLSearchParams(window.location.search);
  const t = Date.now();
  const inTripWindow = t >= Date.parse('2027-02-28T00:00:00+01:00') && t <= Date.parse('2027-03-21T00:00:00+01:00');
  // Telefono: "Oggi" è la schermata di partenza anche prima del viaggio (conto alla rovescia)
  // Desktop: si apre la copertina; telefono: Oggi
  return params.has('sim') || inTripWindow || isPhone ? 'today' : 'cover';
}

/** Durante il viaggio l'invito a installare non compare: non è mai prioritario. */
function inTripWindow(): boolean {
  const t = Date.now();
  return t >= Date.parse('2027-02-28T00:00:00+01:00') && t <= Date.parse('2027-03-21T00:00:00+01:00');
}

function FeedbackLiveWatcher({ travelerId, uid }: { travelerId?: string; uid: string }) {
  useFeedback(isSlot(travelerId) ? travelerId : null, uid);
  return null;
}

function TripPortal() {
  const { url: pdfUrl } = useItineraryPdf();
  useItineraryOverrideSync();
  const itineraryVersion = useItineraryVersion();
  const { user, group, signOut } = useAuth();
  const currentUser = user!;
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const heroAnim = useHeroAnimation();
  const [saver,setSaver]=useState(()=>{try{return localStorage.getItem('seul:saver')==='1'}catch{return false}});
  const tabScroll=useRef(new globalThis.Map<Tab,number>());
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [mapVisited, setMapVisited] = useState(activeTab === 'map');
  const [activeWalk, setActiveWalk] = useState<WalkState | null>(null);
  useWalkNotice(activeWalk);
  if (activeTab === 'map' && !mapVisited) setMapVisited(true);
  // Indirizzo statico: la URL segue la pagina aperta (solo desktop nel browser)
  useEffect(() => { writePageToUrl(activeTab); }, [activeTab]);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  // Animazione della pagina: si ricalcola quando cambia la scheda (stato derivato, senza effetti)
  const [pageAnim, setPageAnim] = useState<{ tab: Tab; kind: PageAnimKind }>({ tab: activeTab, kind: 'none' });
  if (pageAnim.tab !== activeTab) {
    setPageAnim({ tab: activeTab, kind: pageTransition(pageAnim.tab, activeTab, isDesktop) });
  }
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isNavEditorOpen, setIsNavEditorOpen] = useState(false);
  const nav = useNavPrefs(SECTIONS.map((t) => t.id));
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  // Un solo foglio alla volta; il tasto "indietro" lo chiude
  useBackToClose(isMoreOpen || isActionsOpen, () => {
    setIsMoreOpen(false);
    setIsActionsOpen(false);
  });
  const [isInstallHelpOpen, setIsInstallHelpOpen] = useState(false);
  const install = useInstallPrompt();
  const { updateAvailable, newVersion, applyUpdate } = useUpdateAvailable();
  useSyncPushRegistration(currentUser.id);
  // Notifica toccata con l'app già aperta (messaggio del service worker) o avviso toccato nell'elenco: apre la pagina giusta
  const openPageRef = useRef<(id: string | null) => void>(() => {});
  openPageRef.current = (id: string | null) => {
    if (id && (ALL_TABS as string[]).includes(id)) {
      setIsMoreOpen(false);
      setIsActionsOpen(false);
      if(id==='map' && isNativeApp()){
        const destination=sessionStorage.getItem('widget-route');
        if(destination){sessionStorage.removeItem('widget-route');handleRouteFromToday(destination);return;}
      }
      setActiveTab(id as Tab);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };
  useEffect(() => {
    const onSw = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type !== 'open-page' || !d.url) return;
      try {
        openPageRef.current(pageFromUrl(new URL(d.url).search));
      } catch {
        /* indirizzo non valido: si ignora */
      }
    };
    const onApp = (e: Event) => {
      if (isNativeApp()) takeRememberedPage();
      openPageRef.current((e as CustomEvent<string>).detail);
    };
    navigator.serviceWorker?.addEventListener('message', onSw);
    window.addEventListener('seul:open-page', onApp);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onSw);
      window.removeEventListener('seul:open-page', onApp);
    };
  }, []);
  const [installBannerHidden, setInstallBannerHidden] = useState(() => {
    try {
      return localStorage.getItem('seoul2027_install_banner_hidden') === '1';
    } catch {
      return false;
    }
  });
  const stickyRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  // Porta in vista l'inizio del contenuto della scheda (sotto l'intestazione fissa)
  const scrollToContent = () => {
    const main = mainRef.current;
    if (!main) return;
    const offset = (stickyRef.current?.offsetHeight ?? 0) + 8;
    const top = main.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  // Navigazione da telefono: cambia scheda e riparte dall'alto, come in un'app
  const goToTab = (tab: Tab, restore=false) => {
    if(!isDesktop && activeTab!==tab) tabScroll.current.set(activeTab, window.scrollY);
    if(restore && activeTab!==tab){
      const offset=tabScroll.current.get(tab);
      if(offset) requestAnimationFrame(()=>window.scrollTo({top:offset,behavior:'instant'}));
    }
    if (tab !== activeTab) feedback('select');
    setIsMoreOpen(false);
    setIsActionsOpen(false);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleInstall = async () => {
    if (install.canPrompt) await install.promptInstall();
    else setIsInstallHelpOpen(true);
  };

  // Pulsante + (telefono): ogni azione porta alla sezione giusta e apre subito il punto utile
  const handleQuickAction = (a: QuickAction) => {
    const target: Record<QuickAction, Tab> = {
      expense: 'expenses', photo: 'gallery', place: 'places', meetup: 'group', translate: 'show', wallet: 'wallet', lost: 'group', sos: 'sos'
    };
    goToTab(target[a]);
    if (a !== 'wallet' && a !== 'sos') requestIntent(a);
  };

  const hideInstallBanner = () => {
    setInstallBannerHidden(true);
    try {
      localStorage.setItem('seoul2027_install_banner_hidden', '1');
    } catch {
      // archiviazione non disponibile: il banner tornerà al prossimo avvio
    }
  };

  // Chiude il menu "Altro" con Esc
  useEffect(() => {
    if (!isMoreOpen && !isInstallHelpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMoreOpen(false);
        setIsInstallHelpOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMoreOpen, isInstallHelpOpen]);
  const [bookingFocus,setBookingFocus]=useState<string | null>(null);
  const [searchPin, setSearchPin] = useState<import('./data/tripData').MapLocation | null>(null);
  const [targetLocationId, setTargetLocationId] = useState<string | null>(null);
  const [targetDayFilter, setTargetDayFilter] = useState<number | null>(null);
  // Richiesta di percorso dalla scheda "Oggi": la mappa si apre già in modalità percorso
  const [routeRequest, setRouteRequest] = useState<{ destinationId: string; nonce: number } | null>(() => {
    if (!isNativeApp()) return null;
    const destinationId=sessionStorage.getItem('widget-route');
    if (!destinationId) return null;
    sessionStorage.removeItem('widget-route');
    return {destinationId,nonce:Date.now()};
  });
  // Giorno dell'itinerario da aprire (es. dal pulsante "Itinerario" della galleria)
  const [focusItineraryDay, setFocusItineraryDay] = useState<{ id: number; nonce: number } | null>(null);

  const handleRouteFromToday = (destinationId: string) => {
    setRouteRequest({ destinationId, nonce: Date.now() });
    setTargetLocationId(destinationId);
    setTargetDayFilter(null);
    setIsMoreOpen(false);
    setActiveTab('map');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Handler to jump from itinerary/accommodations to map
  const handleViewOnMap = (locationId: string, dayNumber?: number) => {
    setTargetLocationId(locationId);
    if (dayNumber !== undefined) {
      setTargetDayFilter(dayNumber);
    }
    setActiveTab('map');
    requestAnimationFrame(scrollToContent);
  };

  return (
    <div className="ms-page min-h-screen bg-[#090d16] lg:bg-[#080D18] lg:pl-[232px] text-slate-100 flex flex-col font-sans pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0">
      {/* Desktop: barra laterale al posto di quella in alto */}
      <DesktopSidebar
        activeTab={activeTab}
        onGo={(tab) => { setActiveTab(tab as Tab); window.scrollTo({ top: 0, behavior: 'auto' }); }}
        onHome={() => { setActiveTab('cover'); window.scrollTo({ top: 0, behavior: 'auto' }); }}
        user={currentUser}
        groupCount={group.length}
        pdfPath={pdfUrl}
        showInstall={!install.standalone}
        onInstall={handleInstall}
        onProfile={() => setIsProfileOpen(true)}
        onSignOut={signOut}
      />
      {/* Sticky Global Top Container con Header e Orologio Mondiale Live */}
      <div
        ref={stickyRef}
        data-app-sticky
        className={`sticky top-0 z-50 lg:hidden ms-sticky pt-[env(safe-area-inset-top)] ${activeTab === 'today' || activeTab === 'weather' ? 'ms-over' : ''} ${
          // Mappa su telefono: via la barra in alto (resta solo l'area sicura sotto l'orologio) per dare spazio alla mappa
          activeTab === 'map' ? 'max-lg:shadow-none max-lg:[&>*]:hidden ms-hide' : ''
        }`}
      >
        {/* Top Bar */}
        <header className="ms-top gap-4">
          {/* Zone 1: Brand Wordmark */}
          <button
          onClick={() => { setActiveTab(isDesktop ? 'cover' : 'today'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          className="flex items-center gap-2.5 text-left group shrink-0"
          aria-label={isDesktop ? undefined : `${sectionById(activeTab)?.title ?? 'Seul 2027'}: torna a Oggi`}
        >
          <BrandIcon className="hidden" />
          <div className="whitespace-nowrap">
            <span className="hidden lg:inline font-display font-extrabold text-base tracking-tight text-white group-hover:text-cyan-400 transition-colors">
              SEUL 2027
            </span>
            {/* Telefono: titolo della sezione aperta */}
            <span className="lg:hidden block" data-testid="mobile-title">
              <span key={activeTab} className="ms-title motion-mobile-title">{sectionById(activeTab)?.title ?? 'Seul 2027'}</span>
            </span>
          </div>
        </button>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden min-[1536px]:flex items-center gap-3 min-[1700px]:gap-3.5 text-xs font-semibold text-slate-300">
          <button
            onClick={() => setActiveTab('today')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'today' ? 'text-cyan-400 border-b-2 border-cyan-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>Oggi</span>
          </button>
          <button
            onClick={() => setActiveTab('itinerary')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'itinerary' ? 'text-cyan-400 border-b-2 border-cyan-400 pb-0.5' : ''
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Itinerario</span>
          </button>
          <button
            onClick={() => setActiveTab('accommodations')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'accommodations' ? 'text-blue-400 border-b-2 border-blue-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Home className="w-3.5 h-3.5 text-blue-400" />
            <span>4 Alloggi</span>
          </button>
          <button
            onClick={() => setActiveTab('map')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'map' ? 'text-cyan-400 border-b-2 border-cyan-400 pb-0.5' : ''
            }`}
          >
            <Map className="w-3.5 h-3.5" />
            <span>Mappa</span>
          </button>
          <button
            onClick={() => setActiveTab('weather')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'weather' ? 'text-amber-400 border-b-2 border-amber-400 pb-0.5 font-bold' : ''
            }`}
          >
            <CloudSun className="w-3.5 h-3.5 text-amber-400" />
            <span>Meteo</span>
          </button>
          <button
            onClick={() => setActiveTab('gallery')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'gallery' ? 'text-pink-400 border-b-2 border-pink-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Camera className="w-3.5 h-3.5 text-pink-400" />
            <span>Galleria</span>
          </button>
          <button
            onClick={() => setActiveTab('packing')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'packing' ? 'text-teal-400 border-b-2 border-teal-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Luggage className="w-3.5 h-3.5 text-teal-400" />
            <span>Valigia</span>
          </button>
          <button
            onClick={() => setActiveTab('expenses')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'expenses' ? 'text-emerald-400 border-b-2 border-emerald-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Spese</span>
          </button>
          <button
            onClick={() => setActiveTab('flights')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'flights' ? 'text-sky-400 border-b-2 border-sky-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Plane className="w-3.5 h-3.5 text-sky-400" />
            <span>Voli & Scalo</span>
          </button>
          <button
            onClick={() => setActiveTab('budget')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'budget' ? 'text-emerald-400 border-b-2 border-emerald-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-emerald-400" />
            <span>Preventivo</span>
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'guide' ? 'text-indigo-400 border-b-2 border-indigo-400 pb-0.5 font-bold' : ''
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
            <span>Guida</span>
          </button>
          <button
            onClick={() => setActiveTab('wallet')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'wallet' ? 'text-cyan-400 border-b-2 border-cyan-400 pb-0.5 font-bold' : ''
            }`}
          >
            <WalletCards className="w-3.5 h-3.5 text-cyan-400" />
            <span>Wallet</span>
          </button>
          <button
            onClick={() => setActiveTab('places')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'places' ? 'text-violet-400 border-b-2 border-violet-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 text-violet-400" />
            <span>Luoghi</span>
          </button>
          <button
            onClick={() => setActiveTab('sos')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'sos' ? 'text-rose-400 border-b-2 border-rose-400 pb-0.5 font-bold' : ''
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            <span>SOS</span>
          </button>
          <button
            onClick={() => setActiveTab('show')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'show' ? 'text-rose-400 border-b-2 border-rose-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Languages className="w-3.5 h-3.5 text-rose-400" />
            <span>In coreano</span>
          </button>
          <button
            onClick={() => setActiveTab('pdf')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'pdf' ? 'text-rose-400 border-b-2 border-rose-400 pb-0.5 font-bold' : ''
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-rose-400" />
            <span>PDF</span>
          </button>
          <button
            onClick={() => setActiveTab('group')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'group' ? 'text-purple-400 border-b-2 border-purple-400 pb-0.5 font-bold' : ''
            }`}
          >
            <Users className="w-3.5 h-3.5 text-purple-400" />
            <span>Partecipanti</span>
          </button>
          <button
            onClick={() => setActiveTab('changelog')}
            className={`whitespace-nowrap transition-colors hover:text-white flex items-center gap-1.5 ${
              activeTab === 'changelog' ? 'text-cyan-400 border-b-2 border-cyan-400 pb-0.5 font-bold' : ''
            }`}
          >
            <History className="w-3.5 h-3.5 text-cyan-400" />
            <span>Novità</span>
          </button>
        </nav>

        {/* Zone 3: Group Status & Actions (No login/accounts) */}
        <div className="ms-tools shrink-0">
          <div className="ms-bell"><NotificationBell heroEnabled={heroAnim.enabled} onToggleHero={heroAnim.toggle} /></div>
          <div className="relative">
            <button
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              aria-haspopup="menu"
              aria-expanded={isUserMenuOpen}
              className="ms-avbtn" aria-label={`Profilo: ${currentUser.firstName}`}
            >
              <div className="ms-av">
                {currentUser.avatarUrl ? (
                  <img src={currentUser.avatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <>
                    {currentUser.firstName.slice(0, 1)}
                    {currentUser.lastName.slice(0, 1)}
                  </>
                )}
              </div>
              <span className="hidden">
                {currentUser.displayName}
              </span>
            </button>

            {isUserMenuOpen && (
              <div
                role="menu"
                className="motion-popover-top absolute right-0 mt-2 w-72 bg-[#0a1119] border border-[#1b2a3b] rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.55)] p-3 space-y-0.5 z-50 text-sm lg:w-64 lg:bg-slate-900 lg:border-slate-700 lg:shadow-2xl lg:space-y-1 lg:text-xs"
              >
                <div className="border-b border-slate-800 pb-2 mb-1">
                  <div className="font-bold text-white">
                    {currentUser.firstName} {currentUser.lastName}
                  </div>
                  <div className="text-slate-400 font-sans lg:font-mono text-[13px] lg:text-[11px] truncate">{currentUser.email}</div>
                  <div className="text-[10px] text-cyan-400 mt-1 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" />
                    Account Google · Posto {currentUser.travelerId.slice(1)}
                  </div>
                </div>
                <button
                  role="menuitem"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setIsProfileOpen(true);
                  }}
                  className="w-full text-left p-2 min-h-[44px] lg:min-h-0 rounded-lg hover:bg-slate-800 text-slate-200 lg:text-slate-300 flex items-center gap-2.5 lg:gap-1.5"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  Il mio profilo viaggiatore
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setActiveTab('group');
                  }}
                  className="w-full text-left p-2 min-h-[44px] lg:min-h-0 rounded-lg hover:bg-slate-800 text-slate-200 lg:text-slate-300 flex items-center gap-2.5 lg:gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  Partecipanti ({group.length}/4)
                </button>
                <PushToggle variant="menu" />
                {!install.standalone && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      handleInstall();
                    }}
                    className="w-full text-left p-2 min-h-[44px] lg:min-h-0 rounded-lg hover:bg-slate-800 text-slate-200 lg:text-slate-300 flex items-center gap-2.5 lg:gap-1.5"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    Installa l'app sul telefono
                  </button>
                )}
                <button
                  role="menuitem"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    signOut();
                  }}
                  className="w-full text-left p-2 min-h-[44px] lg:min-h-0 rounded-lg hover:bg-red-500/10 text-red-400 flex items-center gap-2.5 lg:gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Esci
                </button>
              </div>
            )}
          </div>
          <a
            href={pdfUrl}
            download="Itinerario_Seul_2027.pdf"
            className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Scarica PDF Ufficiale Aggiornato"
          >
            <Download className="w-4 h-4" />
          </a>
        </div>
      </header>

    </div>

    {/* Su telefono gli orologi sono una riga dentro "Oggi" (toccandola si aprono i tre fusi) */}

      {/* Fascia video di ogni pagina (solo desktop): sfuma nello sfondo, titolo sempre nella stessa posizione */}
      {isDesktop && activeTab !== 'today' && activeTab !== 'cover' && (
        <DesktopPageHero
          tab={activeTab}
          heroEnabled={heroAnim.enabled}
          onToggleHero={heroAnim.toggle}
          actions={activeTab === 'sos' ? (
            <a href="tel:112" className="inline-flex items-center gap-2 rounded-full bg-[#F87171] px-5 py-3 text-sm font-bold text-[#080D18]" data-testid="sos-hero-call">Chiama 112</a>
          ) : undefined}
        />
      )}

      {/* Avviso di nuova versione: l'app installata non si ricarica da sola */}
      {updateAvailable && (
        <div
          role="status"
          className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[90] mx-auto max-w-md flex items-center gap-3 rounded-2xl border border-emerald-400/50 bg-emerald-950/95 px-4 py-3 shadow-2xl backdrop-blur"
        >
          <div className="flex-1 min-w-0 text-xs text-emerald-100 leading-snug">
            <div className="font-bold text-white">Nuova versione disponibile{newVersion ? ` · v${newVersion}` : ''}</div>
            Aggiorna per vedere le ultime novità.
          </div>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="shrink-0 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950"
          >
            Aggiorna
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main ref={mainRef} className={`flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-5 sm:py-8 ${activeTab === 'today' ? 'lg:max-w-none lg:mx-0 lg:p-0' : 'page-skin lg:max-w-none lg:mx-0 lg:px-10 lg:pt-4 lg:pb-12'} ${['today','itinerary','map'].includes(activeTab) ? '' : 'ms-skin'} ${['group','feedback','expenses','gallery','places','wallet','sos','show','guide','pdf','budget','changelog','packing','bookings','scheda','capsula','recap'].includes(activeTab) ? 'desk-flat' : ''}`}>
        {/* Invito a installare l'app (solo telefono, finché non è installata o chiusa) */}
        {!isDesktop && !install.standalone && !installBannerHidden && !updateAvailable && !inTripWindow() && (install.canPrompt || install.needsIosInstructions) && (
          <div className="mb-5 flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-cyan-950/70 to-slate-900 border border-cyan-500/30 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(96px+env(safe-area-inset-bottom))] max-lg:z-[60] max-lg:mb-0 max-lg:rounded-2xl max-lg:border-0 max-lg:bg-[#0f1c2b] max-lg:[background-image:none] max-lg:shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
            <img src="./icons/icon-192.png" alt="" className="w-11 h-11 rounded-xl shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-white">Installa Seul 2027</div>
              <div className="text-[11px] text-slate-400 leading-snug">Icona sulla home, schermo intero e consultabile anche offline.</div>
            </div>
            <button
              type="button"
              onClick={handleInstall}
              className="px-3 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold shrink-0"
            >
              Installa
            </button>
            <button
              type="button"
              onClick={hideInstallBanner}
              aria-label="Chiudi"
              className="p-1.5 -mr-1 rounded-lg text-slate-500 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Motori senza schermo: restano fuori dal contenitore animato, così non si rimontano al cambio pagina */}
        <GroupLiveEngine />
        <TripNotifierEngine />
        {mapVisited && (
          <div hidden={activeTab !== 'map'} className="space-y-4" data-testid="persistent-map">
            {/* Su telefono la mappa occupa tutto lo schermo e il titolo non serve */}
            <div className="hidden lg:flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="hidden text-xl font-bold font-display text-white">
                  Mappa Interattiva (Tappe e Alloggi in Italiano)
                </h2>
                <p className="text-xs text-slate-400">
                  Tutti i 4 alloggi a confronto, quartieri di Seul e gite fuori porta. Puoi passare liberamente tra Mappa Dark e Mappa Chiara.
                </p>
              </div>
            </div>

            <InteractiveMap saver={!isDesktop && saver}
              searchPin={searchPin} onPinHandled={() => setSearchPin(null)}
              visible={activeTab === 'map'}
              onWalkStateChange={setActiveWalk}
              selectedLocationId={targetLocationId}
              selectedDayFilter={targetDayFilter}
              routeRequest={routeRequest}
              onSelectLocation={(loc) => {
                if (loc) setTargetLocationId(loc.id);
              }}
            />
          </div>
        )}
        <div key={`${activeTab}-${activeTab === 'pdf' ? 'pdf' : itineraryVersion}`} className={PAGE_ANIM_CLASS[pageAnim.kind]}>
        {(activeTab === 'today' || (activeTab === 'cover' && !isDesktop)) && (
          <TodayView
            onRoute={handleRouteFromToday}
            onGoTo={(tab) => goToTab(tab)}
            heroEnabled={heroAnim.enabled && (isDesktop || !saver)}
            onToggleHero={heroAnim.toggle}
          />
        )}
        {activeTab === 'cover' && isDesktop && (
          <DesktopCover
            heroEnabled={heroAnim.enabled}
            onGoTo={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'scheda' && <TripCardView />}
        {activeTab === 'capsula' && <CapsuleView onOpenRecap={() => goToTab('recap')} />}
        {activeTab === 'recap' && <TripRecapView onGoTo={(tab) => goToTab(tab)} />}
        {activeTab === 'wallet' && <WalletView />}
        {activeTab === 'bookings' && (
          <BookingsPanel focusId={bookingFocus} onFocused={()=>setBookingFocus(null)}
            onOpenDay={(dayId) => {
              setFocusItineraryDay({ id: dayId, nonce: Date.now() });
              goToTab('itinerary');
            }}
          />
        )}
        {activeTab === 'show' && <ShowKoreanView />}
        {activeTab === 'places' && <PlacesView onShowMap={() => goToTab('map')} onRoute={handleRouteFromToday} />}
        {activeTab === 'sos' && <SosView />}

        {activeTab === 'itinerary' && (isDesktop ? (
          <DesktopItinerary
            onViewOnMap={handleViewOnMap}
            focusDay={focusItineraryDay}
            onFocusHandled={() => setFocusItineraryDay(null)}
          />
        ) : (
          <ItineraryView
            onViewOnMap={handleViewOnMap}
            focusDay={focusItineraryDay}
            onFocusHandled={() => setFocusItineraryDay(null)}
          />
        ))}

        {activeTab === 'accommodations' && (
          <AccommodationsView onViewOnMap={handleViewOnMap} />
        )}



        {activeTab === 'weather' && (
          <WeatherView
            onNavigateToItinerary={() => {
              setActiveTab('itinerary');
              requestAnimationFrame(scrollToContent);
            }}
          />
        )}

        {activeTab === 'gallery' && (
          <SharedGalleryView
            onNavigateToMap={handleViewOnMap}
            onNavigateToDay={(dayNumber) => {
              setFocusItineraryDay({ id: dayNumber, nonce: Date.now() });
              setActiveTab('itinerary');
            }}
          />
        )}

        {activeTab === 'packing' && (
          <PackingListView />
        )}

        {activeTab === 'expenses' && <ExpensesView />}

        {activeTab === 'flights' && (
          <FlightsAndLayoverView />
        )}

        {activeTab === 'budget' && (
          <BudgetTrackerView />
        )}

        {activeTab === 'guide' && (
          <PracticalGuideView />
        )}

        {activeTab === 'pdf' && (
          <PdfViewerModal />
        )}

        {activeTab === 'group' && <GroupView onRoute={handleRouteFromToday} onShowMap={() => goToTab('map')} />}

        {activeTab === 'feedback' && <FeedbackView />}

        {activeTab === 'changelog' && <ChangelogView />}
        </div>
        {!isDesktop && activeWalk && activeTab !== 'map' && <div aria-hidden="true" className="h-24" />}
      </main>

      <FeedbackLiveWatcher travelerId={currentUser.travelerId} uid={currentUser.id} />
      <GoogleAuthModal isOpen={isProfileOpen} onClose={() => setIsProfileOpen(false)} />
      {isNavEditorOpen && <NavEditor tabs={SECTIONS.map((t) => ({ id: t.id, label: t.label, icon: t.icon, active: t.fg }))} current={nav.primaryIds} onSave={nav.save} onClose={() => setIsNavEditorOpen(false)} />}

      {/* Editorial Footer + Fonti Ufficiali Rete Metropolitana */}
      <footer className="max-lg:hidden mt-auto border-t border-slate-800/80 bg-slate-950 py-8 px-4 sm:px-8 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto space-y-5">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-300">Seul 2027</span>
              <span>·</span>
              <span>Viaggio in Corea del Sud per 4 amici (2 - 19 marzo 2027)</span>
              <span>·</span>
              <button
                type="button"
                onClick={() => goToTab('changelog')}
                className="font-mono text-slate-500 hover:text-cyan-300 transition-colors"
                title={`Apri il changelog · build ${BUILD_ID}`}
              >
                {APP_VERSION ? `v${APP_VERSION}` : `v. ${BUILD_ID}`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={() => setActiveTab('accommodations')}
                className="hover:text-blue-400 transition-colors"
              >
                4 Alloggi a Confronto
              </button>
              <span>·</span>
              <button
                onClick={() => setActiveTab('map')}
                className="hover:text-cyan-400 transition-colors"
              >
                Mappa & Calcolo Metro GPS
              </button>
              <span>·</span>
              <button
                onClick={() => { setActiveTab('weather'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className="hover:text-amber-400 transition-colors flex items-center gap-1"
              >
                <CloudSun className="w-3.5 h-3.5 text-amber-400" />
                <span>Meteo Seul</span>
              </button>
              <span>·</span>
              <button
                onClick={() => { setActiveTab('gallery'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className="hover:text-pink-400 transition-colors flex items-center gap-1"
              >
                <Camera className="w-3.5 h-3.5 text-pink-400" />
                <span>Galleria Condivisa</span>
              </button>
              <span>·</span>
              <button
                onClick={() => setActiveTab('pdf')}
                className="hover:text-cyan-400 transition-colors"
              >
                PDF Aggiornato
              </button>
              <span>·</span>
              <button
                onClick={() => { setActiveTab('guide'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className="hover:text-cyan-400 transition-colors"
              >
                Checklist
              </button>
              <span>·</span>
              <button
                onClick={() => { setActiveTab('budget'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                className="hover:text-cyan-400 transition-colors"
              >
                Preventivo (PDF)
              </button>
            </div>
          </div>

          <details className="group pt-4 border-t border-slate-900 text-[11px] text-slate-500">
            <summary className="cursor-pointer list-none flex items-center justify-between gap-2 hover:text-slate-300 transition-colors">
              <span>
                Fonti ufficiali dati trasporti e metropolitana di Seul (orari, frequenze, tariffe T-money/Climate Card e tracciati):
              </span>
              <span aria-hidden="true" className="shrink-0 group-open:rotate-180 transition-transform">▾</span>
            </summary>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {OFFICIAL_METRO_SOURCES.map((src, idx) => (
                <React.Fragment key={src.id}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <a
                    href={src.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 hover:text-cyan-400 underline transition-colors"
                    title={`${src.organizationIt} (${src.organizationKo}) — ${src.roleIt}`}
                  >
                    {src.organizationEn} ({src.organizationKo})
                  </a>
                </React.Fragment>
              ))}
            </div>
          </details>
        </div>
      </footer>

      {/* ============================================================ */}
      {/* Telefono e tablet piccoli: barra in basso con +, fogli Altro e Azioni */}
      {/* ============================================================ */}
      {!isDesktop && (
        <>
          {activeWalk && activeTab !== 'map' && !isMoreOpen && !isActionsOpen && !isProfileOpen && !isNavEditorOpen && !isInstallHelpOpen && (
            <WalkMiniPanel walk={activeWalk} onOpen={() => goToTab('map')} />
          )}
          <MobileBottomNav
            activeTab={activeTab === 'cover' ? 'today' : activeTab}
            primary={nav.primaryIds as Exclude<Tab, 'cover'>[]}
            sheet={isActionsOpen ? 'actions' : isMoreOpen ? 'more' : 'none'}
            onGo={(id) => goToTab(id,true)}
            onToggleMore={() => {
              setIsActionsOpen(false);
              setIsMoreOpen((v) => !v);
            }}
            onToggleActions={() => {
              setIsMoreOpen(false);
              setIsActionsOpen((v) => !v);
            }}
          />
          <QuickActionsSheet onGo={id=>{
            if(id==='night'){goToTab('map'); requestIntent('night');}
            else goToTab(id);
          }} open={isActionsOpen} onClose={() => setIsActionsOpen(false)} onAction={handleQuickAction} />
          <MoreSheet
            saver={saver} onSaver={()=>{
              try{localStorage.setItem('seul:saver',saver?'0':'1')}catch{}
              setSaver(!saver);
            }}
            onDay={id => { setFocusItineraryDay({ id, nonce: Date.now() }); goToTab('itinerary'); }}
            onBooking={id=>{setBookingFocus(id);goToTab('bookings')}}
            onLocate={loc => { setSearchPin(loc); setTargetDayFilter(null); goToTab('map'); }}
            open={isMoreOpen}
            activeTab={activeTab === 'cover' ? 'today' : activeTab}
            onClose={() => setIsMoreOpen(false)}
            onGo={(id) => goToTab(id)}
            onEditBar={() => {
              setIsMoreOpen(false);
              setIsNavEditorOpen(true);
            }}
            onProfile={() => {
              setIsMoreOpen(false);
              setIsProfileOpen(true);
            }}
            canInstall={!install.standalone}
            onInstall={() => {
              setIsMoreOpen(false);
              handleInstall();
            }}
            onSignOut={() => {
              setIsMoreOpen(false);
              signOut();
            }}
            extra={<PushToggle variant="sheet" />}
          />
        </>
      )}

      {/* Istruzioni di installazione (iPhone/iPad, o browser senza installazione automatica) */}
      {isInstallHelpOpen && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Installa l'app">
          <button
            type="button"
            aria-label="Chiudi"
            onClick={() => setIsInstallHelpOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <div className="relative w-full sm:max-w-md bg-slate-900 border border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <img src="./icons/icon-192.png" alt="" className="w-12 h-12 rounded-xl" />
              <div className="flex-1">
                <div className="font-bold text-white">Installa Seul 2027</div>
                <div className="text-xs text-slate-400">Si apre a schermo intero come un'app, anche senza rete.</div>
              </div>
              <button type="button" onClick={() => setIsInstallHelpOpen(false)} aria-label="Chiudi" className="p-1.5 rounded-lg text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            {install.needsIosInstructions ? (
              <ol className="space-y-3 text-sm text-slate-200">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">1</span>
                  <span>
                    Apri il sito in <strong>Safari</strong> (da Chrome su iPhone non si può installare).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">2</span>
                  <span className="flex flex-wrap items-center gap-1">
                    Tocca <Share className="w-4 h-4 text-sky-400 inline" /> <strong>Condividi</strong> nella barra in basso.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">3</span>
                  <span className="flex flex-wrap items-center gap-1">
                    Scegli <SquarePlus className="w-4 h-4 text-sky-400 inline" /> <strong>Aggiungi alla schermata Home</strong>, poi <strong>Aggiungi</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-200">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">1</span>
                  <span>
                    Su Android apri il sito con <strong>Chrome</strong>, tocca il menu <strong>⋮</strong> in alto a destra.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">2</span>
                  <span>
                    Scegli <strong>Installa app</strong> (o <strong>Aggiungi a schermata Home</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold flex items-center justify-center shrink-0">3</span>
                  <span>Al primo avvio accedi di nuovo con Google: l'app installata ha un accesso suo.</span>
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setIsInstallHelpOpen(false)}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-slate-200"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
