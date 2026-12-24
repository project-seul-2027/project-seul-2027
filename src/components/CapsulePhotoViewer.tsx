import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { loadCapsuleImage } from '../services/capsuleService';

const MIN_SCALE = 1;
/** La foto salvata è di 1600 px: oltre ~4 volte uno schermo da telefono non c'è più dettaglio, e un livello più grande appesantisce la memoria */
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;
const BUTTON_STEP = 0.75;
const SWIPE_PX = 48;

export interface CapsuleViewerSlide {
  id: string;
  thumb: string;
  alt: string;
  author?: string;
  avatar?: string;
  timeLabel?: string;
  caption?: string;
}

interface CapsulePhotoViewerProps {
  id?: string;
  thumb?: string;
  alt?: string;
  slides?: CapsuleViewerSlide[];
  initialIndex?: number;
  onClose: () => void;
}

interface View {
  scale: number;
  x: number;
  y: number;
}
interface Point {
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Foto della capsula a schermo intero.
 * - Scorrimento orizzontale (swipe, frecce o miniature in basso) per passare tra le foto dei partecipanti quando non si è in zoom.
 * - Pizzico a due dita, doppio tocco, rotella o pulsanti per lo zoom.
 */
export const CapsulePhotoViewer: React.FC<CapsulePhotoViewerProps> = ({
  id,
  thumb,
  alt,
  slides,
  initialIndex = 0,
  onClose
}) => {
  const list: CapsuleViewerSlide[] = slides && slides.length > 0
    ? slides
    : [{ id: id ?? '', thumb: thumb ?? '', alt: alt ?? 'Foto della capsula' }];

  const [index, setIndex] = useState(() => clamp(initialIndex, 0, Math.max(0, list.length - 1)));
  const current = list[clamp(index, 0, list.length - 1)];

  const [src, setSrc] = useState(current.thumb);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [dragX, setDragX] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [gesturing, setGesturing] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeNow = useRef(onClose);
  closeNow.current = onClose;
  const pointers = useRef(new Map<number, Point>());
  const swipeStart = useRef<Point | null>(null);
  const pinch = useRef<{ dist: number; mid: Point; view: View } | null>(null);
  const lastTap = useRef(0);
  const moved = useRef(false);
  const settle = useRef<number | undefined>(undefined);

  const goTo = useCallback(
    (nextIdx: number) => {
      const clamped = clamp(nextIdx, 0, list.length - 1);
      if (clamped === index) {
        setAnimate(true);
        setDragX(0);
        return;
      }
      setAnimate(false);
      setDragX(0);
      setView({ scale: 1, x: 0, y: 0 });
      setIndex(clamped);
    },
    [index, list.length]
  );

  useEffect(() => {
    let alive = true;
    setSrc(current.thumb);
    setLoading(true);
    loadCapsuleImage(current.id)
      .then((full) => alive && full && setSrc(full))
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [current.id, current.thumb]);

  useEffect(() => {
    closeRef.current?.focus();
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    history.pushState({ capsuleViewer: true }, '');
    const onPop = () => closeNow.current();
    window.addEventListener('popstate', onPop);

    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = overflow;
      opener?.focus?.();
      if (history.state?.capsuleViewer) history.back();
      window.clearTimeout(settle.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNow.current();
      else if (e.key === 'ArrowLeft' && list.length > 1) goTo(index - 1);
      else if (e.key === 'ArrowRight' && list.length > 1) goTo(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index, list.length]);

  const fit = useCallback((next: View): View => {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return next;
    const limitX = ((next.scale - 1) * box.width) / 2;
    const limitY = ((next.scale - 1) * box.height) / 2;
    return { scale: next.scale, x: clamp(next.x, -limitX, limitX), y: clamp(next.y, -limitY, limitY) };
  }, []);

  const zoomAround = useCallback(
    (base: View, scale: number, focus: Point | null): View => {
      const box = stage.current?.getBoundingClientRect();
      const next = clamp(scale, MIN_SCALE, MAX_SCALE);
      if (next <= MIN_SCALE) return { scale: 1, x: 0, y: 0 };
      if (!box || !focus) return fit({ ...base, scale: next });
      const px = focus.x - (box.left + box.width / 2);
      const py = focus.y - (box.top + box.height / 2);
      const ratio = next / base.scale;
      return fit({ scale: next, x: px - (px - base.x) * ratio, y: py - (py - base.y) * ratio });
    },
    [fit]
  );

  const touch = () => {
    setGesturing(true);
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => setGesturing(false), 160);
  };

  const zoomButton = (scale: number) => {
    setAnimate(true);
    setView((v) => zoomAround(v, scale, null));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* puntatore non più attivo */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = false;
    setAnimate(false);
    if (pointers.current.size === 1) {
      swipeStart.current = { x: e.clientX, y: e.clientY };
    } else if (pointers.current.size === 2) {
      swipeStart.current = null;
      setDragX(0);
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: distance(a, b), mid: midpoint(a, b), view };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const start = pinch.current;
      const scale = clamp((start.view.scale * distance(a, b)) / start.dist, MIN_SCALE, MAX_SCALE);
      const zoomed = zoomAround(start.view, scale, start.mid);
      const mid = midpoint(a, b);
      moved.current = true;
      touch();
      setView(scale > 1 ? fit({ ...zoomed, x: zoomed.x + (mid.x - start.mid.x), y: zoomed.y + (mid.y - start.mid.y) }) : zoomed);
    } else if (pointers.current.size === 1 && view.scale > 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) {
        moved.current = true;
        touch();
        setView((v) => fit({ ...v, x: v.x + dx, y: v.y + dy }));
      }
    } else if (pointers.current.size === 1 && view.scale <= 1 && list.length > 1 && swipeStart.current) {
      const dx = e.clientX - swipeStart.current.x;
      const dy = e.clientY - swipeStart.current.y;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        moved.current = true;
        touch();
        const atEdge = (index === 0 && dx > 0) || (index === list.length - 1 && dx < 0);
        setDragX(atEdge ? dx * 0.28 : dx);
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;

    if (pointers.current.size === 0) {
      if (view.scale <= 1 && list.length > 1 && swipeStart.current && Math.abs(dragX) > 0) {
        const finalDx = e.clientX - swipeStart.current.x;
        swipeStart.current = null;
        if (finalDx <= -SWIPE_PX && index < list.length - 1) {
          goTo(index + 1);
          return;
        }
        if (finalDx >= SWIPE_PX && index > 0) {
          goTo(index - 1);
          return;
        }
        setAnimate(true);
        setDragX(0);
        return;
      }
      swipeStart.current = null;

      if (!moved.current) {
        const now = Date.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          setAnimate(true);
          setView((v) => (v.scale > 1 ? zoomAround(v, 1, null) : zoomAround(v, DOUBLE_TAP_SCALE, { x: e.clientX, y: e.clientY })));
          lastTap.current = 0;
        } else {
          lastTap.current = now;
        }
      }
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    setAnimate(false);
    touch();
    setView((v) => zoomAround(v, v.scale * Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY }));
  };

  return createPortal(
    <div className="fixed inset-0 z-[300] flex flex-col bg-[#060b11]" role="dialog" aria-modal="true" aria-label={current.alt} data-testid="capsule-viewer">
      {/* Barra superiore con barra storie + autore */}
      <div className="shrink-0 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] space-y-2.5">
        {list.length > 1 && (
          <div className="flex gap-1.5 px-0.5" aria-hidden="true">
            {list.map((s, i) => (
              <span
                key={s.id}
                className="h-[3px] flex-1 rounded-full transition-colors duration-200"
                style={{ backgroundColor: i === index ? '#52d9e6' : 'rgba(234,240,246,0.2)' }}
              />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {current.author ? (
              <>
                {current.avatar ? (
                  <img src={current.avatar} alt="" referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover ring-1 ring-white/20 shrink-0" />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-[#152231] text-xs font-semibold text-[#eaf0f6] inline-flex items-center justify-center shrink-0">
                    {current.author.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-[14.5px] font-semibold text-[#eaf0f6] leading-tight">{current.author}</p>
                  {current.timeLabel && <p className="truncate text-[12px] text-[#97a5b9]">{current.timeLabel}</p>}
                </div>
              </>
            ) : (
              <p className="min-w-0 truncate text-sm text-slate-300">{current.alt}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {list.length > 1 && (
              <span className="text-[12.5px] font-medium text-[#97a5b9] tabular-nums">
                {index + 1}/{list.length}
              </span>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={() => closeNow.current()}
              aria-label="Chiudi la foto"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#52d9e6]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Palco foto con swipe e frecce laterali */}
      <div
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
      >
        <img
          key={current.id}
          src={src}
          alt={current.alt}
          draggable={false}
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain"
          style={{
            transform: `translate(${view.x + dragX}px, ${view.y}px) scale(${view.scale})`,
            transition: animate ? 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
            willChange: gesturing ? 'transform' : 'auto',
            cursor: view.scale > 1 ? 'grab' : 'zoom-in'
          }}
        />
        {loading && (
          <span className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-black/70 px-3 py-1.5 text-xs text-slate-200" role="status">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Foto nitida…
          </span>
        )}

        {list.length > 1 && view.scale <= 1 && index > 0 && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goTo(index - 1);
            }}
            aria-label="Foto precedente"
            className="absolute left-2.5 top-1/2 z-10 -translate-y-1/2 h-11 w-11 rounded-full bg-black/50 backdrop-blur-xs border border-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {list.length > 1 && view.scale <= 1 && index < list.length - 1 && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goTo(index + 1);
            }}
            aria-label="Foto successiva"
            className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 h-11 w-11 rounded-full bg-black/50 backdrop-blur-xs border border-white/15 text-white flex items-center justify-center active:scale-95 transition-transform"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Didascalia + miniature partecipanti + controlli zoom */}
      <div className="shrink-0 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2.5 space-y-2.5">
        {current.caption && (
          <p className="text-center text-[14.5px] text-[#eaf0f6] leading-snug max-w-lg mx-auto">
            {current.caption}
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          {list.length > 1 ? (
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
              {list.map((s, i) => {
                const active = i === index;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => goTo(i)}
                    aria-label={`Vai a ${s.author ?? `foto ${i + 1}`}`}
                    aria-current={active ? 'true' : undefined}
                    className={`relative h-11 w-11 rounded-xl overflow-hidden shrink-0 transition-transform ${
                      active ? 'ring-2 ring-[#52d9e6] scale-105' : 'opacity-55 hover:opacity-85'
                    }`}
                  >
                    <img src={s.thumb} alt="" className="h-full w-full object-cover" />
                  </button>
                );
              })}
            </div>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <button type="button" onClick={() => zoomButton(view.scale - BUTTON_STEP)} disabled={view.scale <= MIN_SCALE} aria-label="Riduci" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white disabled:opacity-30">
              <ZoomOut className="h-4 h-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => zoomButton(1)} aria-label="Foto intera" className="h-10 min-w-14 rounded-xl bg-white/10 px-2.5 text-xs tabular-nums text-white">
              {Math.round(view.scale * 100)}%
            </button>
            <button type="button" onClick={() => zoomButton(view.scale + BUTTON_STEP)} disabled={view.scale >= MAX_SCALE} aria-label="Ingrandisci" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white disabled:opacity-30">
              <ZoomIn className="h-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CapsulePhotoViewer;
