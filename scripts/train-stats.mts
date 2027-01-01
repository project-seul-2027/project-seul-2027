/**
 * Raccoglie ogni giorno i ritardi/anticipi reali di RE 25201 e FR 9700 da ViaggiaTreno
 * e aggiorna la collezione Firestore `trainStats/{trainId}` (identica a `flightStats`).
 */
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { TRACKED_TRAINS, calculateTrainStats, mergeRegionalRuns, type TrainOp, type TrainStatsDoc } from '../src/shared/trainStats.ts';

import { fetchTrainStatsHistory } from './train-history.ts';

const VT_BASE = 'http://www.viaggiatreno.it/infomobilita/resteasy/viaggiatreno';
const KEEP_DAYS = 365;
const romeDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit'
});

async function fetchTrainData(path: string) {
  const response = await fetch(`${VT_BASE}/${path}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`ViaggiaTreno HTTP ${response.status} (${path})`);
  return response;
}

function initDb() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT non impostato');
    initializeApp({ credential: cert(JSON.parse(raw)) });
  }
  return getFirestore();
}

async function fetchViaggiaTrenoDelay(trainNumber: string, day: string): Promise<TrainOp | null> {
  const response = await fetchTrainData(`cercaNumeroTrenoTrenoAutocomplete/${encodeURIComponent(trainNumber)}`);
  const candidates = (await response.text()).split(/\r?\n/);

  for (const candidate of candidates) {
    const match = candidate.match(/\|(\d+)-(S\d+)-(\d{13})\s*$/);
    if (!match) continue;
    const [, number, origin, epoch] = match;
    const t = Number(epoch);
    if (number !== trainNumber || romeDate.format(t) !== day) continue;

    const details = await fetchTrainData(`andamentoTreno/${origin}/${number}/${epoch}`);
    const data = (await details.json()) as {
      destinazione?: string;
      provvedimento?: number;
      fermate?: Array<{
        stazione?: string;
        arrivoReale?: number | null;
        arrivo_teorico?: number | null;
        ritardoArrivo?: number | null;
      }>;
    };

    const centrale = data.fermate?.find((stop) => stop.stazione?.trim().toUpperCase() === 'MILANO CENTRALE');
    if (!centrale && data.destinazione?.trim().toUpperCase() !== 'MILANO CENTRALE') continue;
    if (data.provvedimento === 1) return { t, arr: null, st: 'cancelled', source: 'viaggiatreno', serviceDate: day };
    if (!centrale?.arrivoReale || romeDate.format(centrale.arrivoReale) !== day) continue;

    const scheduledArrival = centrale.arrivo_teorico;
    const actualArrival = centrale.arrivoReale;
    const arr = scheduledArrival
      ? Math.round((actualArrival - scheduledArrival) / 60_000)
      : centrale.ritardoArrivo;
    if (typeof arr !== 'number' || !Number.isFinite(arr)) continue;
    return { t, arr, st: 'ok', source: 'viaggiatreno', serviceDate: day, actualArrival, ...(scheduledArrival ? { scheduledArrival } : {}) };
  }

  return null;
}

async function main() {
  const dryRun = process.env.DRY_RUN === '1';
  const db = dryRun ? null : initDb();
  const day = romeDate.format(Date.now());
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;

  for (const train of TRACKED_TRAINS) {
    const incoming: TrainOp[] = [];
    if (train.id === 'RE25201') {
      try {
        const history = await fetchTrainStatsHistory();
        incoming.push(...history);
        console.log(`[${train.code}] TrainStats: ${history.length} arrivi nello storico`);
      } catch (error) {
        console.error(`[${train.code}] importazione TrainStats non riuscita`, error);
        process.exitCode = 1;
      }
    }
    let op: TrainOp | null;
    try {
      op = await fetchViaggiaTrenoDelay(train.trainNumber, day);
    } catch (error) {
      console.error(`[${train.code}] ${day}: errore ViaggiaTreno`, error);
      process.exitCode = 1;
      op = null;
    }
    console.log(`[${train.code}] ${day} rilevato:`, op ?? 'nessun arrivo confermato o soppressione disponibile');
    if (op) incoming.push(op);
    if (dryRun) {
      console.log(`[${train.code}] simulazione, nessuna scrittura:`, calculateTrainStats(
        train.id === 'RE25201' ? mergeRegionalRuns([], incoming) : incoming
      ));
      continue;
    }
    if (!db || !incoming.length) continue;

    const ref = db.collection('trainStats').doc(train.id);
    const saved = await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      const previous = (snap.data() as TrainStatsDoc | undefined)?.ops ?? [];
      const merged = train.id === 'RE25201'
        ? mergeRegionalRuns(previous, incoming)
        : [...previous.filter((run) => run.t >= cutoff && romeDate.format(run.t) !== day), ...incoming]
          .sort((a, b) => a.t - b.t);
      const stats = calculateTrainStats(merged);
      const doc: TrainStatsDoc = {
        trainId: train.id,
        trainCode: train.code,
        fetchedAt: Date.now(),
        ops: merged,
        ...(train.id === 'RE25201' ? {
          sourceLabel: [...new Set(merged.map((run) => run.source === 'trainstats' ? 'TrainStats' : 'ViaggiaTreno'))].join(' + ')
        } : {}),
        ...stats
      };
      transaction.set(ref, doc);
      return stats;
    });
    console.log(`[${train.code}] salvato (${saved.n} arrivi, ${saved.cancelled} soppressioni)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
