import React, { useEffect, useState } from 'react';
import { Maximize2, Volume2, Square } from 'lucide-react';
import type { ShowLine } from '../data/showLanguage';
import { FALLBACK_RATES, getLiveExchangeRates } from '../services/currencyService';
import { ITEM_COUNTS, KRW_PRESETS, PEOPLE_COUNTS, QUICK_COUNTER_PHRASES, krwToKorean } from '../utils/koreanNumbers';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';

interface KoreanPriceGuideProps {
  speechSupported: boolean;
  speakingId: string | null;
  onSpeak: (text: string, id: string) => void;
  onShow: (kicker: string, line: ShowLine, spoken?: string) => void;
}

/**
 * Micro-scheda per leggere e pronunciare al volo cifre in won (sino-coreano),
 * quantità per persone/pezzi (coreano nativo) e frasi lampo da cassa o tavolo.
 */
export const KoreanPriceGuide: React.FC<KoreanPriceGuideProps> = ({ speechSupported, speakingId, onSpeak, onShow }) => {
  const [krwText, setKrwText] = useState('15000');
  const [krwRate, setKrwRate] = useState(FALLBACK_RATES.KRW);
  const [countMode, setCountMode] = useState<'people' | 'items'>('people');
  const [countN, setCountN] = useState(4);

  useEffect(() => {
    let active = true;
    getLiveExchangeRates()
      .then((r) => {
        if (active && r.KRW > 0) setKrwRate(r.KRW);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const numericKrw = Number(krwText.replace(/[^\d]/g, ''));
  const parsedPrice = krwToKorean(numericKrw);
  const approxEur = numericKrw > 0 ? numericKrw / krwRate : 0;

  const counts = countMode === 'people' ? PEOPLE_COUNTS : ITEM_COUNTS;
  const activeCount = counts.find((c) => c.n === countN) ?? counts[0];
  const priceLine: ShowLine | null = parsedPrice
    ? {
        text: `${numericKrw.toLocaleString('ko-KR')}원 (${parsedPrice.hangul})`,
        rom: parsedPrice.rom,
        it: `${numericKrw.toLocaleString('it-IT')} ₩ · ≈ ${approxEur.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`
      }
    : null;

  return (
    <section
      className="max-lg:border-t max-lg:border-[rgba(234,240,246,0.11)] max-lg:pt-5 lg:rounded-xl lg:bg-[#101c29] lg:p-5 space-y-5"
      data-keep-style
      data-testid="korean-price-guide"
    >
      <div>
        <h3 className="font-display text-[19px] lg:text-base font-medium lg:font-semibold text-[#eaf0f6]">Prezzi e quantità al volo</h3>
        <p className="mt-0.5 text-[13.5px] text-[#97a5b9]">
          I prezzi usano i numeri sino-coreani, persone e pezzi quelli nativi.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Cifre e prezzi */}
        <div className="space-y-3">
          <label htmlFor="krw-guide-input" className="block text-[13px] font-medium text-[#97a5b9]">
            Importo in won (KRW)
          </label>
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#97a5b9]">₩</span>
              <input
                id="krw-guide-input"
                type="text"
                inputMode="numeric"
                value={krwText}
                onChange={(e) => setKrwText(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
                placeholder="15000"
                data-keep-style
                style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                className="w-full min-h-11 pl-8 pr-3 text-base font-semibold tabular-nums text-[#eaf0f6] placeholder:text-[#97a5b9] focus:outline-none focus:ring-1 focus:ring-[#52d9e6]"
                data-testid="price-guide-input"
              />
            </div>
            {approxEur > 0 && (
              <span className="shrink-0 text-[15px] font-semibold tabular-nums text-[#52d9e6]">
                ≈ {approxEur.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {KRW_PRESETS.map((v) => {
              const active = numericKrw === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setKrwText(String(v))}
                  aria-pressed={active}
                  data-keep-style
                  style={{
                    borderRadius: 10,
                    background: active ? '#52d9e6' : 'var(--ms-fill)',
                    color: active ? '#04242a' : '#eaf0f6'
                  }}
                  className={`min-h-9 px-2.5 text-[13px] font-medium tabular-nums transition-colors ${FOCUS_RING} ${
                    active ? 'font-semibold' : ''
                  }`}
                >
                  {v.toLocaleString('it-IT')}
                </button>
              );
            })}
          </div>

          {parsedPrice && priceLine && (
            <div
              className="border-t border-[rgba(234,240,246,0.11)] pt-3 lg:border-0 lg:rounded-xl lg:bg-[#0a1119] lg:px-3.5 lg:py-3 flex items-center gap-3"
              data-keep-style
              data-testid="price-guide-output"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[19px] font-semibold text-[#eaf0f6] break-keep" lang="ko">{parsedPrice.hangul}</div>
                <div className="text-[13px] italic text-[#97a5b9]">{parsedPrice.rom}</div>
              </div>
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => onSpeak(parsedPrice.hangul, 'price-guide')}
                  aria-label="Ascolta importo in coreano"
                  aria-pressed={speakingId === 'price-guide'}
                  data-keep-style
                  style={{
                    borderRadius: 12,
                    background: speakingId === 'price-guide' ? '#52d9e6' : 'var(--ms-fill)',
                    color: speakingId === 'price-guide' ? '#04242a' : '#eaf0f6'
                  }}
                  className={`min-h-11 min-w-11 flex items-center justify-center transition-colors ${FOCUS_RING}`}
                >
                  {speakingId === 'price-guide' ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => onShow('Importo', priceLine, parsedPrice.hangul)}
                aria-label="Mostra importo a schermo intero"
                data-keep-style
                style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                className={`min-h-11 min-w-11 text-[#eaf0f6] flex items-center justify-center transition-colors ${FOCUS_RING}`}
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Persone / Pezzi + frasi lampo */}
        <div className="space-y-4 max-lg:border-t max-lg:border-[rgba(234,240,246,0.11)] max-lg:pt-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#97a5b9]">Quantità</span>
              <div
                className="inline-flex p-0.5"
                style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
                role="group"
                aria-label="Tipo di quantità"
                data-keep-style
              >
                {(
                  [
                    ['people', 'Persone'],
                    ['items', 'Pezzi']
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCountMode(id)}
                    aria-pressed={countMode === id}
                    data-keep-style
                    style={{
                      borderRadius: 8,
                      background: countMode === id ? '#52d9e6' : 'transparent',
                      color: countMode === id ? '#04242a' : '#eaf0f6'
                    }}
                    className={`min-h-8 px-3 text-[13px] font-medium transition-colors ${FOCUS_RING} ${
                      countMode === id ? 'font-semibold' : ''
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {counts.map((c) => {
                const active = c.n === countN;
                return (
                  <button
                    key={c.n}
                    type="button"
                    onClick={() => setCountN(c.n)}
                    aria-pressed={active}
                    data-keep-style
                    style={{
                      borderRadius: 12,
                      background: active ? '#52d9e6' : 'var(--ms-fill)',
                      color: active ? '#04242a' : '#eaf0f6'
                    }}
                    className={`min-h-11 text-[14.5px] font-semibold tabular-nums transition-colors ${FOCUS_RING}`}
                  >
                    {c.n}
                  </button>
                );
              })}
            </div>

            <div
              className="border-t border-[rgba(234,240,246,0.11)] pt-3 lg:border-0 lg:rounded-xl lg:bg-[#0a1119] lg:px-3.5 lg:py-3 flex items-center gap-3"
              data-keep-style
              data-testid="count-guide-output"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[19px] font-semibold text-[#eaf0f6] break-keep" lang="ko">{activeCount.phrase.text}</div>
                <div className="text-[13px] italic text-[#97a5b9]">{activeCount.phrase.rom}</div>
                <div className="text-[13px] text-[#c3cfdd] mt-0.5">{activeCount.phrase.it}</div>
              </div>
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => onSpeak(activeCount.phrase.text, `count-${countMode}-${countN}`)}
                  aria-label={`Ascolta: ${activeCount.phrase.it}`}
                  aria-pressed={speakingId === `count-${countMode}-${countN}`}
                  data-keep-style
                  style={{
                    borderRadius: 12,
                    background: speakingId === `count-${countMode}-${countN}` ? '#52d9e6' : 'var(--ms-fill)',
                    color: speakingId === `count-${countMode}-${countN}` ? '#04242a' : '#eaf0f6'
                  }}
                  className={`min-h-11 min-w-11 flex items-center justify-center transition-colors ${FOCUS_RING}`}
                >
                  {speakingId === `count-${countMode}-${countN}` ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => onShow(countMode === 'people' ? 'Persone' : 'Quantità', activeCount.phrase)}
                aria-label={`Mostra: ${activeCount.phrase.it}`}
                data-keep-style
                style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                className={`min-h-11 min-w-11 text-[#eaf0f6] flex items-center justify-center transition-colors ${FOCUS_RING}`}
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Frasi lampo di cassa/tavolo */}
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Frasi lampo</div>
            <div className="divide-y divide-white/[0.08] border-t border-white/[0.08]">
              {QUICK_COUNTER_PHRASES.map((phrase, idx) => {
                const id = `quick-ko-${idx}`;
                const active = speakingId === id;
                return (
                  <div key={phrase.text} className="py-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onShow('Al volo', phrase)}
                      className={`min-w-0 flex-1 text-left py-1 ${FOCUS_RING}`}
                    >
                      <span className="block text-sm font-semibold text-white">{phrase.it}</span>
                      <span className="block text-xs text-slate-400">
                        <span lang="ko" className="text-slate-200">{phrase.text}</span> · <span className="italic">{phrase.rom}</span>
                      </span>
                    </button>
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={() => onSpeak(phrase.text, id)}
                        aria-label={`Ascolta: ${phrase.it}`}
                        aria-pressed={active}
                        data-keep-style
                        className={`min-h-10 min-w-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${FOCUS_RING} ${
                          active ? 'bg-[#52d9e6] text-[#04242a]' : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                        }`}
                      >
                        {active ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
