import type { TrainOp } from '../src/shared/trainStats.ts';

export const TRAINSTATS_RE25201_URL = 'https://www.trainstats.altervista.org/cercatreno.php?treno=25201&stazpart=COMO%20S.GIOVANNI&stazarr=MILANO%20CENTRALE&op=07:03:00&oa=07:51:00';

/**
 * CSV pubblicato nella scheda della specifica relazione.
 * La prima colonna aggiuntiva delle righe è l'identificativo interno del sito.
 * Non esegue JavaScript scaricato e non interpreta dati mancanti come puntualità.
 */
export function parseTrainStatsHistory(html: string): TrainOp[] {
  const csv = html.match(/\bvar\s+tabDGdataCSV\s*=\s*`([\s\S]*?)`\s*;/)?.[1];
  if (!csv) throw new Error('TrainStats: tabella giornaliera assente o formato modificato.');
  const lines = csv.trim().split(/\r?\n/);
  const expectedHeader = 'Giorno;Data;Stazione Partenza;Partenza Prog.;Ritardo Partenza;Stazione Arrivo;Arrivo Prog.;Ritardo Arrivo;Provvedimenti;Variazioni';
  if (lines.shift()?.trim() !== expectedHeader) throw new Error('TrainStats: intestazione CSV inattesa.');

  const rows: TrainOp[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = line.split(';').map((cell) => cell.trim());
    if (cells.length !== 11) throw new Error('TrainStats: numero di colonne inatteso.');
    const [, , date, origin, departure, , destination, arrival, delay, measures, variations] = cells;
    if (origin !== 'COMO S.GIOVANNI' || departure !== '07:03' || destination !== 'MILANO CENTRALE' || arrival !== '07:51') {
      throw new Error('TrainStats: relazione o orari diversi dal RE 25201 selezionato.');
    }
    const match = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) throw new Error('TrainStats: data non valida.');
    const serviceDate = `${match[3]}-${match[2]}-${match[1]}`;
    // Mezzogiorno UTC identifica la giornata di servizio anche durante l'ora legale.
    const t = Date.parse(`${serviceDate}T12:00:00Z`);
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== serviceDate) {
      throw new Error('TrainStats: data fuori calendario.');
    }
    if (measures || variations || !/^-?\d+(?:[.,]\d+)?$/.test(delay)) continue;
    const arr = Number(delay.replace(',', '.'));
    if (!Number.isFinite(arr)) continue;
    rows.push({ t, serviceDate, arr, st: 'ok', source: 'trainstats', sourceUrl: TRAINSTATS_RE25201_URL });
  }
  if (!rows.length) throw new Error('TrainStats: nessun arrivo utilizzabile nella tabella.');
  return rows.sort((a, b) => a.t - b.t);
}

export async function fetchTrainStatsHistory(): Promise<TrainOp[]> {
  const response = await fetch(TRAINSTATS_RE25201_URL, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`TrainStats HTTP ${response.status}`);
  const html = await response.text();
  if (html.length > 2_000_000) throw new Error('TrainStats: risposta troppo grande.');
  return parseTrainStatsHistory(html);
}
