import { PERCENTILE_LEVELS } from './flightStats.ts';

export interface TrackedTrain {
  id: 'RE25201' | 'FR9700';
  code: string;
  trainNumber: string;
  label: string;
  route: string;
  passengers: string;
  scheduledArrival: string;
  /** Minuti disponibili prima del bus delle 08:30 */
  marginTo0830Min: number;
  /** Minuti disponibili prima del bus delle 09:00 */
  marginTo0900Min: number;
}

export const TRACKED_TRAINS: readonly TrackedTrain[] = [
  {
    id: 'RE25201',
    code: 'RE 25201',
    trainNumber: '25201',
    label: 'Trenord RE 25201',
    route: 'Como S.G. 07:03 · Seregno 07:27 → Milano Centrale 07:51',
    passengers: 'Niccolò e Roberto',
    scheduledArrival: '07:51',
    marginTo0830Min: 39,
    marginTo0900Min: 69
  },
  {
    id: 'FR9700',
    code: 'FR 9700',
    trainNumber: '9700',
    label: 'Frecciarossa 9700',
    route: 'Padova 06:07 → Milano Centrale 08:11',
    passengers: 'Alex',
    scheduledArrival: '08:11',
    marginTo0830Min: 19,
    marginTo0900Min: 49
  }
];

export interface TrainOp {
  /** Timestamp UTC della rilevazione (giorno della corsa) */
  t: number;
  /** Ritardo all'arrivo a Milano Centrale in minuti (negativo = in anticipo), null se soppresso */
  arr: number | null;
  st: 'ok' | 'cancelled';
}

export interface TrainProbBucket {
  label: string;
  pct: number;
  tone: 'ok' | 'info' | 'warn' | 'bad';
}

export interface TrainStatsDoc {
  trainId: string;
  trainCode: string;
  fetchedAt: number;
  n: number;
  /** Percentili 5, 10, ..., 95 (19 valori in minuti) */
  percentiles: number[];
  /** Quota di corse entro 5 minuti dall'orario (0-1) */
  onTime5: number;
  /** Quota di corse oltre 15 minuti di ritardo (0-1) */
  over15: number;
  /** Ritardo medio su tutte le corse e solo su quelle in ritardo (opzionale, da storico annuale) */
  meanAll?: number;
  meanDelayed?: number;
  /** Etichetta periodo/fonte (es. "01 gen – 01 dic 2026 · ritardi.info") */
  sourceLabel?: string;
  /** Fasce percentuali di arrivo (opzionale) */
  buckets?: TrainProbBucket[];
  ops?: TrainOp[];
  cancelled?: number;
  total?: number;
}

export type TrainReliabilityLevel = 'few-data' | 'stable' | 'variable' | 'unstable';

export const TRAIN_RELIABILITY_LABEL: Record<TrainReliabilityLevel, string> = {
  'few-data': 'Dati iniziali',
  stable: 'Regolare',
  variable: 'Variabile',
  unstable: 'Spesso in ritardo'
};

/** Rilevazioni reali già registrate (usate finché Firestore `trainStats` non accumula più corse). */
const DEC_2_MS = Date.UTC(2026, 11, 2, 7, 11, 0);
export const SEED_TRAIN_STATS: Record<'RE25201' | 'FR9700', TrainStatsDoc> = {
  RE25201: {
    trainId: 'RE25201',
    trainCode: 'RE 25201',
    fetchedAt: DEC_2_MS,
    n: 1,
    percentiles: Array(19).fill(4),
    onTime5: 1,
    over15: 0,
    ops: [{ t: DEC_2_MS, arr: 4, st: 'ok' }],
    cancelled: 0,
    total: 1
  },
  FR9700: {
    trainId: 'FR9700',
    trainCode: 'FR 9700',
    fetchedAt: DEC_2_MS,
    n: 307,
    // Distribuzione reale 2026 su 307 corse (01 gen - 01 dic 2026):
    // 18% <=0m, 51% 1-5m, 24% 5-15m, 4% 15-30m, 1% 30-60m, 2% >60m
    percentiles: [-2, -1, 0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 6, 7, 9, 10, 12, 19],
    onTime5: 0.69,
    over15: 0.07,
    meanAll: 6,
    meanDelayed: 8,
    sourceLabel: '01 gen – 01 dic 2026 · ritardi.info',
    buckets: [
      { label: 'In orario', pct: 18, tone: 'ok' },
      { label: '1–5 min', pct: 51, tone: 'info' },
      { label: '5–15 min', pct: 24, tone: 'warn' },
      { label: '> 15 min', pct: 7, tone: 'bad' }
    ],
    ops: [{ t: DEC_2_MS, arr: 10, st: 'ok' }],
    cancelled: 0,
    total: 307
  }
};

export interface TrainSummary {
  n: number;
  median: number;
  p10: number;
  p90: number;
  spread: number;
  onTime5: number;
  over15: number;
  level: TrainReliabilityLevel;
}

const pctAt = (percentiles: number[], p: number): number => {
  const idx = PERCENTILE_LEVELS.indexOf(p as (typeof PERCENTILE_LEVELS)[number]);
  return idx >= 0 && idx < percentiles.length ? percentiles[idx] : 0;
};

export function summarizeTrainStats(doc: TrainStatsDoc | undefined): TrainSummary | null {
  if (!doc || !Array.isArray(doc.percentiles) || doc.percentiles.length < 19 || doc.n < 1) {
    return null;
  }
  const p10 = pctAt(doc.percentiles, 10);
  const median = pctAt(doc.percentiles, 50);
  const p90 = pctAt(doc.percentiles, 90);
  const spread = Math.max(0, p90 - p10);

  let level: TrainReliabilityLevel = 'stable';
  if (doc.n < 8) level = 'few-data';
  else if (median > 10 || doc.over15 > 0.25 || p90 > 22) level = 'unstable';
  else if (median > 4 || spread > 12 || doc.onTime5 < 0.7) level = 'variable';

  return {
    n: doc.n,
    median,
    p10,
    p90,
    spread,
    onTime5: doc.onTime5,
    over15: doc.over15,
    level
  };
}
