import React, { useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronDown, Info } from 'lucide-react';
import {
  SEED_TRAIN_STATS,
  TRACKED_TRAINS,
  TRAIN_RELIABILITY_LABEL,
  calculateTrainStats,
  confirmedRegionalRuns,
  summarizeTrainStats,
  type TrackedTrain,
  type TrainProbBucket,
  type TrainReliabilityLevel,
  type TrainSummary
} from '../shared/trainStats';
import { useTrainStats } from '../services/trainStatsService';
import { shiftTime } from '../utils/flightStats';

type Tone = 'ok' | 'warn' | 'bad' | 'none';

const TONE: Record<TrainReliabilityLevel, Tone> = {
  'few-data': 'none',
  stable: 'ok',
  variable: 'warn',
  unstable: 'bad'
};

const ICON: Record<Tone, typeof Info> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  bad: AlertOctagon,
  none: Info
};

const DESK_TONE: Record<Tone, { text: string; chip: string; band: string; dot: string }> = {
  ok: { text: 'text-cyan-300', chip: 'bg-cyan-400/10 text-cyan-300', band: 'bg-cyan-400/35', dot: 'bg-cyan-300' },
  warn: { text: 'text-amber-300', chip: 'bg-amber-400/10 text-amber-300', band: 'bg-amber-400/35', dot: 'bg-amber-300' },
  bad: { text: 'text-rose-300', chip: 'bg-rose-400/10 text-rose-300', band: 'bg-rose-400/35', dot: 'bg-rose-300' },
  none: { text: 'text-slate-300', chip: 'bg-slate-700/40 text-slate-300', band: 'bg-slate-500/35', dot: 'bg-slate-300' }
};

const early = (n: number) => Math.round(n) < 0;
const signedMin = (n: number) => {
  const r = Math.round(n);
  if (r === 0) return '0 min';
  return r < 0 ? `${-r} min prima` : `+${r} min`;
};

const spoken = (n: number) => {
  const r = Math.round(n);
  return r === 0 ? 'in orario' : r < 0 ? `${-r} min in anticipo` : `${r} min di ritardo`;
};

/** Barra grafica ritardo/anticipo treno: -10 min (anticipo) -> 0 (orario) -> +45 min (ritardo). */
const TrainDelayBar: React.FC<{ s: TrainSummary; tone: Tone; phone: boolean }> = ({ s, tone, phone }) => {
  const lo = -10;
  const hi = Math.max(40, Math.ceil((s.p90 + 10) / 10) * 10);
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  const left = pos(s.p10);
  const width = `calc(${pos(s.p90)} - ${left})`;
  const d = DESK_TONE[tone];
  return (
    <div
      className={phone ? 'ms-rel-scale' : 'mt-4'}
      role="img"
      aria-label={`Tipicamente ${spoken(s.median)}; 9 corse su 10 tra ${spoken(s.p10)} e ${spoken(s.p90)}`}
    >
      <div className={phone ? 'ms-rel-track' : 'relative h-2 rounded-full bg-slate-800'}>
        <span className={phone ? `ms-rel-band ms-rel-${tone}` : `absolute top-0 h-2 rounded-full ${d.band}`} style={{ left, width }} />
        <span className={phone ? 'ms-rel-zero' : 'absolute -top-1 h-4 w-0.5 bg-slate-200'} style={{ left: pos(0) }} />
        <span className={phone ? `ms-rel-dot ms-rel-${tone}` : `absolute -top-0.5 h-3 w-3 -ml-1.5 rounded-full border-2 border-slate-900 ${d.dot}`} style={{ left: pos(s.median) }} />
      </div>
      <div className={phone ? 'ms-rel-axis' : 'relative mt-1 h-4 text-xs text-slate-500'}>
        <span className={phone ? undefined : 'absolute top-0'} style={{ left: 0 }}>{-lo} min prima</span>
        <span className={phone ? undefined : 'absolute top-0'} style={{ left: pos(0), transform: 'translateX(-50%)' }}>orario</span>
        <span className={phone ? undefined : 'absolute top-0'} style={{ right: 0 }}>+{hi} min</span>
      </div>
    </div>
  );
};

/** Barra grafica del margine disponibile rispetto al bus delle 08:30 (quando mancano ancora rilevamenti storici). */
const TrainMarginBar: React.FC<{ train: TrackedTrain; phone: boolean }> = ({ train, phone }) => {
  const maxMin = 60;
  const pct = (m: number) => `${Math.min(100, Math.max(0, (m / maxMin) * 100))}%`;
  const tone: Tone = train.marginTo0830Min >= 30 ? 'ok' : 'warn';
  const d = DESK_TONE[tone];
  return (
    <div
      className={phone ? 'ms-rel-scale' : 'mt-4'}
      role="img"
      aria-label={`Margine di ${train.marginTo0830Min} minuti prima del bus delle 08:30, ${train.marginTo0900Min} minuti prima del bus delle 09:00`}
    >
      <div className={phone ? 'ms-rel-track' : 'relative h-2 rounded-full bg-slate-800'}>
        <span
          className={phone ? `ms-rel-band ms-rel-${tone}` : `absolute top-0 h-2 rounded-full ${d.band}`}
          style={{ left: '0%', width: pct(train.marginTo0830Min) }}
        />
        <span
          className={phone ? 'ms-rel-zero' : 'absolute -top-1 h-4 w-0.5 bg-slate-200'}
          style={{ left: pct(train.marginTo0830Min) }}
        />
        <span
          className={phone ? `ms-rel-dot ms-rel-${tone}` : `absolute -top-0.5 h-3 w-3 -ml-1.5 rounded-full border-2 border-slate-900 ${d.dot}`}
          style={{ left: '0%' }}
        />
      </div>
      <div className={phone ? 'ms-rel-axis' : 'relative mt-1 h-4 text-xs text-slate-500'}>
        <span className={phone ? undefined : 'absolute top-0'} style={{ left: 0 }}>arrivo {train.scheduledArrival}</span>
        <span className={phone ? undefined : 'absolute top-0'} style={{ left: pct(train.marginTo0830Min), transform: 'translateX(-50%)' }}>bus 08:30</span>
        <span className={phone ? undefined : 'absolute top-0'} style={{ right: 0 }}>+{maxMin} min</span>
      </div>
    </div>
  );
};

const BUCKET_COLOR: Record<TrainProbBucket['tone'], string> = {
  ok: '#52d9e6',
  info: '#a78bfa',
  warn: '#fbbf24',
  bad: '#fda4af'
};
const meanFormat = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });

/** Barra grafica impilata delle fasce di probabilità di arrivo (es. 18% | 51% | 24% | 7%). */
const ProbDistributionBar: React.FC<{ buckets: TrainProbBucket[]; phone: boolean }> = ({ buckets, phone }) => (
  <div className="space-y-2">
    <div
      className={phone ? 'flex h-2.5 w-full overflow-hidden rounded-full bg-[rgba(96,150,214,0.13)]' : 'flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800'}
      role="img"
      aria-label={buckets.map((b) => `${b.label}: ${b.pct}%`).join(', ')}
    >
      {buckets.map((b) => (
        <span
          key={b.label}
          style={{ width: `${b.pct}%`, backgroundColor: BUCKET_COLOR[b.tone] }}
          className="h-full first:rounded-l-full last:rounded-r-full"
        />
      ))}
    </div>
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] tabular-nums">
      {buckets.map((b) => (
        <span key={b.label} className="inline-flex items-center gap-1.5 text-[#97a5b9]">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: BUCKET_COLOR[b.tone] }} aria-hidden="true" />
          <span>{b.label}</span>
          <strong className="text-[#eaf0f6] font-semibold">{b.pct}%</strong>
        </span>
      ))}
    </div>
  </div>
);

interface Props {
  phone: boolean;
  /** Nasconde la riga titolo esterna quando usato come sotto-vista dedicata */
  hideHeading?: boolean;
}

export const TrainReliability: React.FC<Props> = ({ phone, hideHeading = false }) => {
  const stats = useTrainStats();
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section
      className={
        phone
          ? hideHeading
            ? ''
            : 'ms-sec'
          : 'bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4'
      }
    >
      {!hideHeading && (
        <div className="flex items-baseline justify-between gap-2">
          <h3
            className={phone ? 'text-[20px] font-medium text-[#eaf0f6] tracking-[-0.01em]' : 'text-sm font-bold text-cyan-300'}
            style={phone ? { fontFamily: 'Outfit, system-ui, sans-serif' } : undefined}
          >
            Puntualità treni e margini bus
          </h3>
          <span className={phone ? 'text-[13px] text-[#97a5b9]' : 'text-xs text-slate-400'}>
            Storico 2026 + live
          </span>
        </div>
      )}

      <ul className={phone ? 'ms-rel-list' : 'divide-y divide-slate-800/80'}>
        {TRACKED_TRAINS.map((train) => {
          const remote = stats[train.id];
          const seed = SEED_TRAIN_STATS[train.id];
          const isRegional = train.id === 'RE25201';
          const regionalOps = isRegional && remote ? confirmedRegionalRuns(remote.ops ?? []) : [];
          const regionalStats = remote && regionalOps.length
            ? remote.buckets && regionalOps.length === remote.ops?.length
              ? remote
              : { ...remote, ...calculateTrainStats(regionalOps) }
            : null;
          const doc = isRegional ? regionalStats ?? seed : remote && remote.n >= seed.n ? remote : seed;
          const s = summarizeTrainStats(doc);
          const isOpen = openId === train.id;
          const level: TrainReliabilityLevel = s ? s.level : train.marginTo0830Min >= 30 ? 'stable' : 'variable';
          const effectiveMargin = s ? train.marginTo0830Min - Math.round(s.median) : train.marginTo0830Min;
          const tone: Tone = s
            ? level === 'few-data'
              ? effectiveMargin >= 25
                ? 'ok'
                : 'warn'
              : TONE[level]
            : train.marginTo0830Min >= 30
              ? 'ok'
              : 'warn';
          const StatusIcon = ICON[tone];
          const chipLabel = s ? TRAIN_RELIABILITY_LABEL[s.level] : train.marginTo0830Min >= 30 ? 'Margine ampio' : 'Margine stretto';
          const typicalClock = s ? shiftTime(train.scheduledArrival, s.median).time : train.scheduledArrival;

          return (
            <li key={train.id} className={phone ? 'ms-rel-item' : 'py-4 first:pt-1 last:pb-0'}>
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : train.id)}
                aria-expanded={isOpen}
                className={phone ? 'ms-rel-btn' : 'w-full text-left'}
              >
                <div className={phone ? 'ms-rel-head' : 'flex items-start justify-between gap-3'}>
                  <div className="min-w-0">
                    <span className={phone ? 'ms-rel-name' : 'block text-sm font-bold text-white'}>
                      {train.code} · {train.passengers}
                    </span>
                    <span className={phone ? 'ms-rel-route' : 'block text-xs text-slate-400 mt-0.5'}>
                      {train.route}
                    </span>
                  </div>
                  <span
                    className={
                      phone
                        ? `ms-rel-chip ms-rel-${tone}`
                        : `inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${DESK_TONE[tone].chip}`
                    }
                  >
                    <StatusIcon size={13} aria-hidden="true" />
                    {chipLabel}
                  </span>
                </div>

                <div className={phone ? 'ms-rel-main' : 'mt-3 flex items-end justify-between gap-3'}>
                  <div>
                    <span className={phone ? 'ms-rel-big' : 'block text-2xl font-bold text-white tabular-nums'}>
                      {s ? signedMin(s.median) : `${train.marginTo0830Min} min`}
                    </span>
                    <span className={phone ? 'ms-rel-cap' : 'block text-xs text-slate-400 mt-0.5'}>
                      {s
                        ? `${early(s.median) ? 'anticipo' : 'ritardo'} ${s.n === 1
                          ? isRegional && regionalStats ? 'su 1 corsa confermata' : 'su 1 corsa (2 dic)'
                          : `tipico su ${s.n} corse`}`
                        : 'margine sul bus 08:30'}
                    </span>
                  </div>
                  <div className={phone ? 'ms-rel-time' : 'text-right'}>
                    <span className={phone ? 'ms-rel-time-big' : 'block text-lg font-semibold text-white tabular-nums'}>
                      {typicalClock}
                    </span>
                    <span className={phone ? 'ms-rel-cap' : 'block text-xs text-slate-400 mt-0.5'}>
                      {s ? `previsto ${train.scheduledArrival}` : `piano B bus 09:00 (+${train.marginTo0900Min}m)`}
                    </span>
                  </div>
                </div>

                {s ? (
                  <TrainDelayBar s={s} tone={tone} phone={phone} />
                ) : (
                  <TrainMarginBar train={train} phone={phone} />
                )}

                {doc?.buckets && doc.buckets.length > 0 && (
                  <div className="mt-3.5">
                    <ProbDistributionBar buckets={doc.buckets} phone={phone} />
                  </div>
                )}

                <span className={phone ? 'ms-rel-more' : 'mt-3 inline-flex items-center gap-1 text-xs font-semibold text-cyan-300'}>
                  {isOpen ? 'Nascondi dettagli' : 'Dettagli orari e fasce'}
                  <ChevronDown size={15} className={`ms-rel-chev${isOpen ? ' ms-rel-open' : ''}`} aria-hidden="true" />
                </span>
              </button>

              <div
                className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                  isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden">
                  <div className={phone ? 'ms-rel-panel' : 'mt-3 pt-3 border-t border-slate-800/80 space-y-2 text-xs text-slate-300'}>
                    <dl className={phone ? 'ms-rel-dl' : 'space-y-1.5'}>
                      <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                        <dt className="text-[#97a5b9]">Arrivo a Milano Centrale</dt>
                        <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>{train.scheduledArrival}</dd>
                      </div>
                      <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                        <dt className="text-[#97a5b9]">Margine bus 08:30 (piano B 09:00)</dt>
                        <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>{effectiveMargin} min · +{train.marginTo0900Min}m</dd>
                      </div>
                      {s ? (
                        <>
                          {doc?.meanAll !== undefined && (
                            <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                              <dt className="text-[#97a5b9]">Ritardo medio (tutte / solo in ritardo)</dt>
                              <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>
                                {meanFormat.format(doc.meanAll)} min / {doc.meanDelayed === undefined ? '—' : `${meanFormat.format(doc.meanDelayed)} min`}
                              </dd>
                            </div>
                          )}
                          <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                            <dt className="text-[#97a5b9]">9 corse su 10 (p10–p90)</dt>
                            <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>
                              {signedMin(s.p10)} / {signedMin(s.p90)}
                            </dd>
                          </div>
                          <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                            <dt className="text-[#97a5b9]">Entro 5 min dall’orario</dt>
                            <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>
                              {Math.round(s.onTime5 * 100)}%
                            </dd>
                          </div>
                          <div className={phone ? 'ms-rel-dl-row' : 'flex justify-between gap-3'}>
                            <dt className="text-[#97a5b9]">Ritardi oltre 15 min</dt>
                            <dd className={phone ? 'ms-rel-dd' : 'text-white font-medium tabular-nums'}>
                              {Math.round(s.over15 * 100)}%
                            </dd>
                          </div>
                          {doc?.sourceLabel && (
                            <p className="text-[12.5px] text-[#97a5b9] pt-1 leading-snug">
                              Fonte: {doc.sourceLabel}{train.id === 'FR9700' ? ' · 2 dic: +10 min (FR 9700).' : ''}
                            </p>
                          )}
                        </>
                      ) : (
                        <p className="text-[13px] text-[#97a5b9] pt-1 leading-snug">
                          I percentili storici (anticipi e ritardi reali su ViaggiaTreno) compaiono automaticamente appena il raccoglitore giornaliero salva le prime corse.
                        </p>
                      )}
                    </dl>
                    {isRegional && (
                      <p className="text-[12.5px] text-[#97a5b9] pt-1 leading-snug">
                        {regionalStats
                          ? `${regionalStats.sourceLabel ?? 'ViaggiaTreno'} · ${regionalStats.n} ${regionalStats.n === 1 ? 'arrivo confermato' : 'arrivi confermati'} · ${regionalStats.cancelled ?? 0} ${regionalStats.cancelled === 1 ? 'soppressione' : 'soppressioni'}`
                          : 'Dato iniziale del 2 dicembre · nessuna rilevazione automatica disponibile'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default TrainReliability;
