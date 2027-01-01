import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { CakeSlice, Flame, PartyPopper, RotateCcw, Sparkles } from 'lucide-react';
import { useMediaQuery } from '../pwa';
import { nextSeasonalBoundary, seasonalSurpriseAt, type SeasonalSurprise as Occasion } from '../utils/seasonalSurprises';
import './SeasonalSurprise.css';

const seenThisSession = new Set<string>();
const storageKey = (id: string) => `seul:surprise:${id}`;

function wasSeen(id: string): boolean {
  if (seenThisSession.has(id)) return true;
  try { return localStorage.getItem(storageKey(id)) === '1'; }
  catch { return false; }
}

function remember(id: string) {
  seenThisSession.add(id);
  try { localStorage.setItem(storageKey(id), '1'); }
  catch { /* Still remember it for this session when site storage is unavailable. */ }
}

function useOccasion() {
  const [occasion, setOccasion] = useState(() => seasonalSurpriseAt(Date.now()));
  useEffect(() => {
    let timer: number | undefined;
    const sync = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = Date.now();
      setOccasion(seasonalSurpriseAt(now));
      const next = nextSeasonalBoundary(now);
      if (next !== null) timer = window.setTimeout(sync, Math.min(next - now, 2_147_483_647));
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);
  return occasion;
}

function OccasionGreeting({ occasion, animationsEnabled }: { occasion: Occasion; animationsEnabled: boolean }) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const animate = animationsEnabled && !reducedMotion;
  const [celebrated, setCelebrated] = useState(false);
  const [burst, setBurst] = useState(0);
  const [playing, setPlaying] = useState(false);
  const birthday = occasion.kind === 'birthday';

  const celebrate = useCallback(() => {
    remember(occasion.id);
    setCelebrated(true);
    if (animate && !document.hidden) {
      setBurst((value) => value + 1);
      setPlaying(true);
    }
  }, [animate, occasion.id]);

  // Welcome the new year once per device; the birthday candle waits for a tap.
  // No modal, audio, network request or notification is involved.
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!birthday && animate && !document.hidden && !wasSeen(occasion.id)) {
        timer = window.setTimeout(celebrate, 650);
      }
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [animate, birthday, celebrate, occasion.id]);

  useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    if (!animate) { stop(); return; }
    const timer = window.setTimeout(stop, 2600);
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [animate, burst, playing]);

  const message = celebrated
    ? birthday ? 'Un desiderio. Poi si parte insieme.' : 'Ci vediamo a Seul!'
    : occasion.message;
  const action = celebrated ? 'Ancora' : birthday ? 'Spegni' : 'Festeggiamo';

  return (
    <aside className="seasonal-surprise" data-testid="seasonal-surprise" data-occasion={occasion.kind} aria-label={birthday ? 'Compleanno di Niccolò' : 'Capodanno 2027'}>
      <button
        type="button"
        className="seasonal-surprise__button"
        onClick={celebrate}
        aria-label={celebrated ? `Festeggia ancora: ${occasion.title}` : birthday ? 'Spegni la candelina per Niccolò' : 'Festeggia il nuovo anno'}
        data-celebrated={celebrated}
        data-playing={playing}
        data-motion={animate}
      >
        <span className="seasonal-surprise__emblem" aria-hidden="true">
          {birthday ? (
            <>
              <CakeSlice size={31} strokeWidth={1.6} />
              <Flame className="seasonal-surprise__flame" size={14} fill="currentColor" data-lit={!celebrated} />
            </>
          ) : <PartyPopper size={32} strokeWidth={1.6} />}
        </span>
        <span className="seasonal-surprise__copy">
          <span className="seasonal-surprise__title">{occasion.title}</span>
          <span className="seasonal-surprise__message" role="status">{message}</span>
        </span>
        <span className="seasonal-surprise__action" aria-hidden="true">
          {celebrated ? <RotateCcw size={17} /> : <Sparkles size={17} />}
          <span>{action}</span>
        </span>
        {playing && (
          <span key={burst} className="seasonal-surprise__burst" aria-hidden="true" data-testid="surprise-burst">
            {Array.from({ length: 18 }, (_, i) => {
              const angle = i * Math.PI * 2 / 18;
              const distance = 48 + (i % 4) * 18;
              return <i key={i} style={{
                '--dx': `${Math.cos(angle) * distance}px`,
                '--dy': `${Math.sin(angle) * distance}px`,
                '--spin': `${i % 2 ? 150 : -130}deg`,
                '--delay': `${(i % 3) * 65}ms`,
              } as CSSProperties} />;
            })}
          </span>
        )}
      </button>
    </aside>
  );
}

/** Uses the real calendar, independently of Oggi's itinerary preview clock. */
export function SeasonalSurprise({ animationsEnabled }: { animationsEnabled: boolean }) {
  const occasion = useOccasion();
  return occasion ? <OccasionGreeting key={occasion.id} occasion={occasion} animationsEnabled={animationsEnabled} /> : null;
}
