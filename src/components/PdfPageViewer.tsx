import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from 'lucide-react';

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  cssWidth: number;
  /** Altezza prevista della pagina, riservata subito: il layout non si sposta mentre le pagine si disegnano */
  minHeight?: number;
  registerRef: (index: number, el: HTMLDivElement | null) => void;
  index: number;
}

const PdfPage: React.FC<PdfPageProps> = ({ pdf, pageNumber, cssWidth, minHeight, registerRef, index }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cssWidth <= 0) return;
    let cancelled = false;
    let task: RenderTask | null = null;

    (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: cssWidth / base.width });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        task = page.render({
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        await task.promise;
      } catch (err) {
        if (!(err instanceof Error && err.name === 'RenderingCancelledException')) {
          console.error('[PdfPageViewer] render failed', pageNumber, err);
        }
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, pageNumber, cssWidth]);

  return (
    <div
      ref={(el) => registerRef(index, el)}
      className="bg-white rounded-md shadow-lg shadow-black/40 overflow-hidden"
      style={{ width: cssWidth, minHeight }}
    >
      <canvas ref={canvasRef} role="img" className="block" aria-label={`Pagina ${pageNumber}`} />
    </div>
  );
};

interface PdfPageViewerProps {
  url: string;
  /** Pagina da mostrare quando cambia (es. dal selettore degli argomenti). */
  targetPage?: number;
  /** Cambiandolo si torna alla pagina scelta anche se è la stessa di prima. */
  targetKey?: number;
  /** Chiamata quando scorrendo cambia la pagina in vista. */
  onPageChange?: (page: number) => void;
  /** Chiamata quando il documento è stato aperto (per leggerne i titoli). */
  onDocument?: (doc: PDFDocumentProxy) => void;
  /** Pulsanti extra a destra della barra (solo variante desktop). */
  actions?: React.ReactNode;
  /** 'desk': barra e sfondo nello stile delle pagine desktop. 'phone': nessuna barra, lo zoom è un controllo sopra le pagine. */
  variant?: 'default' | 'desk' | 'phone';
  /** Solo 'phone': l'altezza del lettore è quella di una pagina intera adattata alla larghezza. */
  fitPage?: boolean;
  className?: string;
}

export const PdfPageViewer: React.FC<PdfPageViewerProps> = ({ url, targetPage, targetKey, onPageChange, onDocument, actions, variant = 'default', fitPage = false, className = '' }) => {
  const desk = variant === 'desk';
  const phone = variant === 'phone';
  const btn = desk ? 'pdfv-btn' : 'w-10 h-10 rounded-lg flex items-center justify-center hover:bg-slate-800 disabled:opacity-30 transition-colors';
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  /** Larghezza della colonna in cui sta il lettore, calcolata dalla finestra e non dal contenuto: non cambia se compare una barra di scorrimento */
  const [columnWidth, setColumnWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [current, setCurrent] = useState(1);
  /** Altezza diviso larghezza della prima pagina */
  const [aspect, setAspect] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Caricamento del documento (pdfjs-dist caricato dinamicamente per non appesantire il bundle iniziale)
  useEffect(() => {
    setError(null);
    setPdf(null);
    let cancelled = false;
    let task: { promise: Promise<PDFDocumentProxy>; destroy: () => void } | null = null;
    (async () => {
      try {
        const [pdfjsLib, { default: workerUrl }] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        ]);
        if (cancelled) return;
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
        task = pdfjsLib.getDocument({ url });
        const doc = await task.promise;
        if (cancelled) return;
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        setAspect(first.height / first.width);
        setNumPages(doc.numPages);
        setPdf(doc);
      } catch {
        if (!cancelled) setError('Impossibile mostrare il PDF. Puoi scaricarlo con il pulsante qui sopra.');
      }
    })();
    return () => {
      cancelled = true;
      task?.destroy();
    };
  }, [url]);

  // Larghezza disponibile, aggiornata al ridimensionamento (rotazione del telefono compresa)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setContainerWidth(el.clientWidth);
      setColumnWidth(Math.round(window.innerWidth - 2 * el.getBoundingClientRect().left));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pageWidth = Math.max(0, containerWidth - 16) * zoom;
  // Con "fitPage" il lettore è alto quanto una pagina adattata alla larghezza (più 8 px sopra e sotto), qualunque sia lo zoom
  // L'altezza usa la larghezza della colonna, non quella misurata dentro il lettore: altrimenti, quando la barra di scorrimento
  // della pagina compare o sparisce, cambia la larghezza, quindi l'altezza, quindi di nuovo la barra, all'infinito.
  const fit = phone && fitPage && aspect > 0 && columnWidth > 0;
  const fitHeight = Math.round(Math.max(0, columnWidth - 16) * aspect) + 16;

  const registerRef = useCallback((index: number, el: HTMLDivElement | null) => {
    pageRefs.current[index] = el;
  }, []);

  const goToPage = useCallback((n: number, smooth = true) => {
    const scroller = scrollRef.current;
    const target = pageRefs.current[n - 1];
    if (!scroller || !target) return;
    scroller.scrollTo({ top: target.offsetTop - 8, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // Segue la pagina scelta dall'esterno
  useEffect(() => {
    if (!targetPage || !pdf) return;
    const id = window.setTimeout(() => goToPage(Math.min(targetPage, numPages), false), 50);
    return () => window.clearTimeout(id);
  }, [targetPage, targetKey, pdf, numPages, goToPage]);

  // Aggiorna il contatore "pagina X di N" mentre si scorre
  const onScroll = () => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const line = scroller.scrollTop + scroller.clientHeight * 0.3;
    let idx = 0;
    pageRefs.current.forEach((p, i) => {
      if (p && p.offsetTop <= line) idx = i;
    });
    setCurrent(idx + 1);
  };

  useEffect(() => {
    if (pdf) onDocument?.(pdf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf]);

  useEffect(() => {
    if (numPages) onPageChange?.(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, numPages]);

  const pages = Array.from({ length: numPages }, (_, i) => i + 1);

  return (
    <div className={`relative flex flex-col h-full min-h-0 ${className}`}>
      {!phone && <div className={desk ? 'pdfv-bar' : 'flex items-center justify-between gap-2 px-3 py-2 bg-slate-950 border-b border-slate-800 text-slate-300 shrink-0'}>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => goToPage(Math.max(1, current - 1))} disabled={current <= 1} aria-label="Pagina precedente" className={btn}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className={desk ? 'pdfv-count' : 'text-xs font-mono min-w-[4.5rem] text-center tabular-nums'}>
            {numPages ? `${current} / ${numPages}` : '…'}
          </span>
          <button type="button" onClick={() => goToPage(Math.min(numPages, current + 1))} disabled={!numPages || current >= numPages} aria-label="Pagina successiva" className={btn}>
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= MIN_ZOOM} aria-label="Riduci zoom" className={btn}>
            <ZoomOut className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Adatta alla larghezza"
            className={desk ? 'pdfv-zoom' : 'px-2 h-10 rounded-lg text-xs font-mono tabular-nums hover:bg-slate-800 transition-colors'}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))} disabled={zoom >= MAX_ZOOM} aria-label="Aumenta zoom" className={btn}>
            <ZoomIn className="w-5 h-5" />
          </button>
          {desk && actions}
        </div>
      </div>}

      <div
        ref={scrollRef}
        onScroll={onScroll}
        style={fit ? { height: fitHeight, minHeight: 320, maxHeight: 'calc(100svh - 300px - env(safe-area-inset-bottom))' } : undefined}
        className={`relative overflow-auto overscroll-contain [scrollbar-gutter:stable] ${fit ? 'flex-none [overflow-anchor:none]' : 'flex-1 min-h-0'} ${desk ? 'pdfv-well' : phone ? 'bg-transparent' : 'bg-slate-800/60'}`}
      >
        {!pdf && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Caricamento PDF…
          </div>
        )}
        {error && (
          <div className="p-6 text-center text-sm text-slate-300">{error}</div>
        )}
        {pdf && (
          <div className={fit ? 'py-2' : 'py-3'} style={{ width: Math.max(containerWidth, pageWidth + 16) }}>
            <div className="flex flex-col items-center gap-3 px-2" style={{ width: pageWidth + 16, margin: '0 auto' }}>
              {pages.map((n, i) => (
                <PdfPage
                  key={`${url}-${n}`}
                  index={i}
                  pdf={pdf}
                  pageNumber={n}
                  cssWidth={pageWidth}
                  minHeight={aspect > 0 ? Math.round(pageWidth * aspect) : undefined}
                  registerRef={registerRef}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {phone && pdf && (
        <div role="group" aria-label="Zoom" className="absolute bottom-3 right-3 flex items-center rounded-xl bg-[#0a1119] shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
          <button type="button" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= MIN_ZOOM} aria-label="Riduci zoom" className="flex h-11 w-11 items-center justify-center rounded-xl text-[#eaf0f6] disabled:opacity-30">
            <ZoomOut className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setZoom(1)} aria-label="Adatta alla larghezza" className="h-11 min-w-12 rounded-xl px-1 text-[13px] font-medium tabular-nums text-[#97a5b9]">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))} disabled={zoom >= MAX_ZOOM} aria-label="Aumenta zoom" className="flex h-11 w-11 items-center justify-center rounded-xl text-[#eaf0f6] disabled:opacity-30">
            <ZoomIn className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
