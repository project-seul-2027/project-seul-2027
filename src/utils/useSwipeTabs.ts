import { useRef, useState } from 'react';
import type React from 'react';

export interface UseSwipeTabsOptions {
  /** Disabilita lo swipe (es. quando è aperto un modale o un dettaglio a tutto schermo) */
  disabled?: boolean;
  /** Distanza minima orizzontale in px (default 52) */
  thresholdPx?: number;
}

export interface SwipeTabsResult<T> {
  /** Prop da passare al contenitore della sottopagina per rilevare lo swipe orizzontale */
  swipeProps: {
    onTouchStart: (e: React.TouchEvent) => void;
    onTouchMove: (e: React.TouchEvent) => void;
    onTouchEnd: (e: React.TouchEvent) => void;
    onTouchCancel: () => void;
  };
  /** Classe CSS direzionale ('subpage-anim-next' | 'subpage-anim-prev' | '') */
  animClass: string;
  /** Chiave da passare al pannello contenuto per riavviare l'animazione al cambio scheda */
  animKey: string;
  /** Direzione dell'ultimo cambio scheda */
  direction: 'next' | 'prev' | null;
  /** Cambia scheda manualmente (opzionale, mantiene sempre la direzione corretta) */
  goTo: (next: T) => void;
}

function hasHorizontalScroller(target: EventTarget | null, boundary: EventTarget | null): boolean {
  let node = target instanceof HTMLElement ? target : null;
  const stop = boundary instanceof HTMLElement ? boundary : null;
  while (node && node !== stop) {
    if (node.dataset.noSwipe !== undefined) return true;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return true;
    if (node.scrollWidth > node.clientWidth + 4) {
      const style = window.getComputedStyle(node);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Gestisce la navigazione tramite swipe orizzontale (sinistra/destra) tra sottopagine/tab
 * e fornisce la classe di animazione direzionale corrispondente anche quando si clicca un tab.
 */
export function useSwipeTabs<T>(
  items: readonly T[],
  value: T,
  onChange: (next: T) => void,
  options: UseSwipeTabsOptions = {}
): SwipeTabsResult<T> {
  const { disabled = false, thresholdPx = 52 } = options;

  const prevValueRef = useRef<T>(value);
  const seqRef = useRef(0);
  const dirRef = useRef<'next' | 'prev' | null>(null);

  if (prevValueRef.current !== value) {
    const prevIdx = items.indexOf(prevValueRef.current);
    const nextIdx = items.indexOf(value);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      dirRef.current = nextIdx > prevIdx ? 'next' : 'prev';
    } else {
      dirRef.current = 'next';
    }
    prevValueRef.current = value;
    seqRef.current += 1;
  }

  const [, setTick] = useState(0);
  const touchRef = useRef<{ x: number; y: number; t: number; cancelled: boolean } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    if (disabled || e.touches.length !== 1 || items.length < 2) {
      touchRef.current = null;
      return;
    }
    if (hasHorizontalScroller(e.target, e.currentTarget)) {
      touchRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchRef.current = { x: t.clientX, y: t.clientY, t: Date.now(), cancelled: false };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const state = touchRef.current;
    if (!state || state.cancelled || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.x;
    const dy = t.clientY - state.y;
    // Se il gesto è chiaramente verticale, abbandona subito per non interferire con lo scroll
    if (Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      state.cancelled = true;
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const state = touchRef.current;
    touchRef.current = null;
    if (disabled || !state || state.cancelled || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - state.x;
    const dy = t.clientY - state.y;
    const elapsed = Date.now() - state.t;

    if (elapsed > 750) return;
    if (Math.abs(dx) < thresholdPx) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const idx = items.indexOf(value);
    if (idx === -1) return;
    if (dx < 0 && idx < items.length - 1) {
      onChange(items[idx + 1]);
      setTick((n) => n + 1);
    } else if (dx > 0 && idx > 0) {
      onChange(items[idx - 1]);
      setTick((n) => n + 1);
    }
  };

  const onTouchCancel = () => {
    touchRef.current = null;
  };

  const animClass =
    dirRef.current === 'next'
      ? 'subpage-anim-next'
      : dirRef.current === 'prev'
        ? 'subpage-anim-prev'
        : '';

  return {
    swipeProps: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
    animClass,
    animKey: `${String(value)}-${seqRef.current}`,
    direction: dirRef.current,
    goTo: onChange
  };
}
