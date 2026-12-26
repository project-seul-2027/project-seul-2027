/**
 * Raccoglie ogni giorno i ritardi/anticipi reali di RE 25201 e FR 9700 da ViaggiaTreno
 * e aggiorna la collezione Firestore `trainStats/{trainId}` (identica a `flightStats`).
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { PERCENTILE_LEVELS } from '../src/shared/flightStats.ts';
import { TRACKED_TRAINS, type TrainOp, type TrainStatsDoc } from '../src/shared/trainStats.ts';

const VT_BASE = 'http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno';
const KEEP_DAYS = 45;

function initDb() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT non impostato');
    initializeApp({ credential: cert(JSON.parse(raw)) });
  }
  return getFirestore();
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

async function fetchViaggiaTrenoDelay(trainNumber: string): Promise<TrainOp | null> {
  const autoRes = await fetch(`${VT_BASE}/cercaNumeroTrenoTrenoAutocomplete/${encodeURIComponent(trainNumber)}`);
  if (!autoRes.ok) return null;
  const text = (await autoRes.text()).trim();
  const firstLine = text.split('\n').find(Boolean);
  if (!firstLine) return null;
  // Formato: "25201 - COMO S.GIOVANNI|25201-S01307-1733097600000"
  const parts = firstLine.split('|')[1]?.split('-');
  if (!parts || parts.length < 3) return null;
  const [, originStation, epochStr] = parts;

  const res = await fetch(`${VT_BASE}/andamentoTreno/${originStation}/${trainNumber}/${epochStr}`);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    ritardo?: number;
    oraUltimoRilevamento?: number;
    provvedimento?: number;
    fermate?: Array<{ stazione?: string; ritardoArrivo?: number | null; ritardoPartenza?: number | null }>;
  };

  if (data.provvedimento === 1) {
    return { t: Number(epochStr) || Date.now(), arr: null, st: 'cancelled' };
  }

  const centrale = data.fermate?.find((f) => (f.stazione ?? '').toUpperCase().includes('MILANO CENTRALE'));
  const arrDelay =
    typeof centrale?.ritardoArrivo === 'number'
      ? centrale.ritardoArrivo
      : typeof data.ritardo === 'number'
        ? data.ritardo
        : null;

  if (arrDelay === null) return null;
  return {
    t: Number(epochStr) || Date.now(),
    arr: arrDelay,
    st: 'ok'
  };
}

async function main() {
  const dryRun = process.env.DRY_RUN === '1';
  const db = dryRun ? null : initDb();
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;

  for (const train of TRACKED_TRAINS) {
    const op = await fetchViaggiaTrenoDelay(train.trainNumber);
    console.log(`[${train.code}] rilevato:`, op ?? 'nessun dato');
    if (dryRun || !db || !op) continue;

    const ref = db.collection('trainStats').doc(train.id);
    const snap = await ref.get();
    const prev = (snap.exists ? (snap.data() as TrainStatsDoc) : null)?.ops ?? [];
    const merged = [...prev.filter((x) => x.t >= cutoff && x.t !== op.t), op].sort((a, b) => a.t - b.t);

    const delays = merged.filter((x) => x.st === 'ok' && typeof x.arr === 'number').map((x) => x.arr as number).sort((a, b) => a - b);
    const cancelled = merged.filter((x) => x.st === 'cancelled').length;
    const percentiles = PERCENTILE_LEVELS.map((p) => percentile(delays, p));
    const onTime5 = delays.length ? delays.filter((d) => d <= 5).length / delays.length : 0;
    const over15 = delays.length ? delays.filter((d) => d > 15).length / delays.length : 0;

    const doc: TrainStatsDoc = {
      trainId: train.id,
      trainCode: train.code,
      fetchedAt: Date.now(),
      n: delays.length,
      percentiles,
      onTime5,
      over15,
      ops: merged,
      cancelled,
      total: merged.length
    };
    await ref.set(doc);
    console.log(`[${train.code}] salvato (${delays.length} corse valide)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
