import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MARCH_1_TRANSFERS } from '../../data/tripData';
import { SEED_TRAIN_STATS, summarizeTrainStats } from '../../shared/trainStats';
import { useTrainStats } from '../../services/trainStatsService';
import { TrainReliability } from '../TrainReliability';
import './mobile.css';

type MalpensaSubView = 'schedule' | 'delays';

const HEADING_FONT: React.CSSProperties = { fontFamily: 'Outfit, system-ui, sans-serif' };
const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';

const eur = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;

const GOLDEN_RULES = [
  {
    id: 't1',
    title: 'Arrivo al T1 entro le 10:00',
    summary: 'Davanti ai banchi Air China',
    detail: 'Massima puntualità davanti ai banchi Air China per iniziare insieme check-in e consegna bagagli.'
  },
  {
    id: 'delay',
    title: 'Avvisare subito in caso di ritardo',
    summary: 'Tenere il telefono raggiungibile',
    detail: 'Se un treno o il bus da Centrale ritarda, avvisare subito sul gruppo WhatsApp con il nuovo orario.'
  },
  {
    id: 'checkin',
    title: 'Chiusura banchi Air China',
    summary: 'Circa 60 min prima del volo (11:30)',
    detail: 'Il banco chiude intorno alle 11:30, ma conviene aver completato le procedure prima delle 10:30.'
  },
  {
    id: 'terminal',
    title: 'Verifica Terminal',
    summary: 'Controllare T1 o eventuale T2',
    detail: 'Se la prenotazione definitiva indica Terminal 2 (T2), il ritrovo di gruppo si sposta al T2.'
  }
];

/**
 * Sottopagina "Ritrovo 1 marzo" per telefono, allineata alla specifica mobile piatta:
 * fondo #0a1119, separatori a filetto 1px (--ms-line), nessuna card scura, rivelazioni progressive inline.
 */
export const MobileMalpensa: React.FC = () => {
  const [subView, setSubView] = useState<MalpensaSubView>('schedule');
  const [openTrainId, setOpenTrainId] = useState<string | null>(null);
  const [openRuleId, setOpenRuleId] = useState<string | null>(null);
  const trainStats = useTrainStats();

  const delayBadgeOf = (trainCode: string) => {
    const id = trainCode.replace(/\s+/g, '') as 'RE25201' | 'FR9700';
    const remote = trainStats[id];
    const seed = SEED_TRAIN_STATS[id];
    const doc = remote && remote.n >= seed.n ? remote : seed;
    const s = summarizeTrainStats(doc);
    if (!s) return null;
    const label =
      s.n >= 5
        ? `tipico +${Math.round(s.median)}m · ${Math.round((1 - s.over15) * 100)}% ≤15m`
        : `2 dic +${Math.round(s.median)}m`;
    const toneColor = s.n >= 5 ? '#52d9e6' : '#97a5b9';
    return { label, toneColor };
  };

  return (
    <div className="pb-6 selection:bg-[#52d9e6]/25 selection:text-white" data-testid="mobile-malpensa">
      {/* Testata immediata: ora chiave + avviso con filetto sinistro 2px */}
      <div className="pt-1 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[21px] font-medium text-[#eaf0f6] tracking-[-0.01em]" style={HEADING_FONT}>
            Ritrovo a Malpensa T1
          </h2>
          <span className="text-[26px] font-medium text-[#52d9e6] tabular-nums leading-none" style={HEADING_FONT}>
            10:00
          </span>
        </div>
        <p className="mt-1 text-[14px] text-[#97a5b9] leading-snug">
          1 marzo 2027 · Solo andata · banchi Air China.
        </p>

        {/* Selettore a segmenti (2 vie): porta i grafici e ritardi subito in cima senza scorrere */}
        <div
          style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
          className="relative mt-3.5 grid grid-cols-2 p-1"
          role="tablist"
          aria-label="Vista ritrovo 1 marzo"
        >
          <span
            aria-hidden="true"
            style={{
              borderRadius: 9,
              background: '#52d9e6',
              width: 'calc(50% - 4px)',
              transform: subView === 'delays' ? 'translateX(100%)' : 'translateX(0%)'
            }}
            className="pointer-events-none absolute top-1 bottom-1 left-1 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          />
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'schedule'}
            onClick={() => setSubView('schedule')}
            className={`relative z-10 min-h-11 px-3 text-[13.5px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              subView === 'schedule' ? 'text-[#04242a]' : 'text-[#eaf0f6]/80'
            }`}
          >
            Orari e costi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'delays'}
            onClick={() => setSubView('delays')}
            className={`relative z-10 min-h-11 px-3 text-[13.5px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              subView === 'delays' ? 'text-[#04242a]' : 'text-[#eaf0f6]/80'
            }`}
          >
            Ritardi e margini
          </button>
        </div>
      </div>

      {subView === 'delays' ? (
        <div key="malpensa-delays" className="subpage-anim-next">
          <TrainReliability phone hideHeading />
        </div>
      ) : (
        <div key="malpensa-schedule" className="subpage-anim-prev">
          {/* Sezione 1: Treni per Milano Centrale */}
          <section className="ms-sec" style={{ marginTop: 4 }}>
            <div className="flex items-baseline justify-between gap-2 pb-2">
              <h3 className="text-[20px] font-medium text-[#eaf0f6] tracking-[-0.01em]" style={HEADING_FONT}>
                Treni per Milano Centrale
              </h3>
              <button
                type="button"
                onClick={() => setSubView('delays')}
                className={`ms-link text-[13.5px] whitespace-nowrap ${FOCUS_RING}`}
              >
                Vedi grafici →
              </button>
            </div>

            <div className="divide-y divide-[rgba(234,240,246,0.11)]">
              {MARCH_1_TRANSFERS.trains.map((t) => {
                const isOpen = openTrainId === t.id;
                const total = t.trainEur + t.busEur;
                const delayBadge = delayBadgeOf(t.trainCode);
                return (
                  <div key={t.id}>
                    <button
                      type="button"
                      onClick={() => setOpenTrainId(isOpen ? null : t.id)}
                      aria-expanded={isOpen}
                      className={`w-full min-h-[60px] py-3.5 flex items-start justify-between gap-3 text-left ${FOCUS_RING}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--ms-violet)' }}
                            aria-hidden="true"
                          />
                          <span className="text-[17px] font-medium text-[#eaf0f6] leading-snug shrink-0" style={HEADING_FONT}>
                            {t.person}
                          </span>
                          <span className="text-[12.5px] text-[#97a5b9] tabular-nums whitespace-nowrap shrink-0">{t.trainCode}</span>
                          {delayBadge && (
                            <span
                              className="text-[12.5px] font-semibold tabular-nums whitespace-nowrap truncate"
                              style={{ color: delayBadge.toneColor }}
                            >
                              · {delayBadge.label}
                            </span>
                          )}
                        </span>
                        <span className="block text-[13px] text-[#97a5b9] mt-0.5 tabular-nums whitespace-nowrap truncate">
                          {t.departureTime} {t.from} → {t.arrivalTime} · {t.duration}
                        </span>
                      </span>

                  <span className="flex items-center gap-2 shrink-0 pt-0.5">
                    <span className="text-[16px] font-semibold text-[#eaf0f6] tabular-nums whitespace-nowrap" style={HEADING_FONT}>
                      {eur(total)}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#97a5b9] transition-transform duration-200 motion-reduce:transition-none ${
                        isOpen ? 'rotate-180 text-[#52d9e6]' : ''
                      }`}
                    />
                  </span>
                </button>

                <div
                  className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pb-4 pl-4 space-y-1.5 text-[14px] text-[#c3cfdd] leading-relaxed">
                      <p className="tabular-nums">
                        {t.trainType} · Biglietto treno <strong className="text-[#eaf0f6] font-semibold">{eur(t.trainEur)}</strong> + Bus Centrale–Malpensa <strong className="text-[#eaf0f6] font-semibold">{eur(t.busEur)}</strong>
                      </p>
                      {t.note && <p className="text-[#97a5b9]">{t.note}</p>}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Sezione 2: Bus Milano Centrale -> Malpensa */}
      <section className="ms-sec">
        <div className="flex items-baseline justify-between gap-2 pb-2">
          <h3 className="text-[20px] font-medium text-[#eaf0f6] tracking-[-0.01em]" style={HEADING_FONT}>
            Bus Centrale → Malpensa
          </h3>
          <span className="text-[13px] text-[#97a5b9] tabular-nums">50 min · 10,00 €</span>
        </div>

        <div className="divide-y divide-[rgba(234,240,246,0.11)]">
          {MARCH_1_TRANSFERS.busOptions.map((b) => (
            <div key={b.id} className="py-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[18px] font-medium tabular-nums ${b.recommended ? 'text-[#52d9e6]' : 'text-[#eaf0f6]'}`}
                    style={HEADING_FONT}
                  >
                    {b.departureTime} → {b.arrivalTime}
                  </span>
                  {b.recommended && (
                    <span className="text-[12.5px] font-semibold text-[#52d9e6]">
                      · Consigliata
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[13.5px] text-[#97a5b9] leading-snug">{b.note}</p>
                {b.promoSeatsNote && (
                  <p className="mt-0.5 text-[13px] text-[#fbbf24] tabular-nums">{b.promoSeatsNote}</p>
                )}
              </div>
              <span className="text-[15px] font-semibold text-[#eaf0f6] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                {eur(b.priceEur)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Sezione 3: Chi arriva in aereo */}
      <section className="ms-sec">
        <h3 className="text-[20px] font-medium text-[#eaf0f6] tracking-[-0.01em]" style={HEADING_FONT}>
          Chi arriva in aereo
        </h3>
        <p className="mt-1.5 text-[14.5px] text-[#c3cfdd] leading-relaxed">
          Chi atterra a Malpensa con voli nazionali o low-cost (es. Wizz Air al T1) ritira il bagaglio in stiva e sale a piedi alle partenze T1, condividendo in chat orario di atterraggio e numero attivo.
        </p>
      </section>

      {/* Sezione 4: Le 4 regole d'oro (fisarmonica piatta) */}
      <section className="ms-sec">
        <h3 className="text-[20px] font-medium text-[#eaf0f6] tracking-[-0.01em] pb-1" style={HEADING_FONT}>
          Regole d’oro per la partenza
        </h3>
        <div className="divide-y divide-[rgba(234,240,246,0.11)]">
          {GOLDEN_RULES.map((rule, i) => {
            const isOpen = openRuleId === rule.id;
            return (
              <div key={rule.id}>
                <button
                  type="button"
                  onClick={() => setOpenRuleId(isOpen ? null : rule.id)}
                  aria-expanded={isOpen}
                  className={`w-full min-h-[56px] py-3 flex items-start justify-between gap-3 text-left ${FOCUS_RING}`}
                >
                  <span className="min-w-0">
                    <span className="block text-[16.5px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
                      {i + 1}. {rule.title}
                    </span>
                    <span className="block text-[13.5px] text-[#97a5b9] mt-0.5 leading-snug">{rule.summary}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 mt-1 text-[#97a5b9] transition-transform duration-200 motion-reduce:transition-none ${
                      isOpen ? 'rotate-180 text-[#52d9e6]' : ''
                    }`}
                  />
                </button>
                <div
                  className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="pb-3.5 text-[14px] leading-relaxed text-[#c3cfdd]">{rule.detail}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
        </div>
      )}
    </div>
  );
};

export default MobileMalpensa;
