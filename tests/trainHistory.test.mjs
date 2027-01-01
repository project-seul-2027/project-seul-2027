import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrainStatsHistory } from '../scripts/train-history.ts';
import { calculateTrainStats, mergeRegionalRuns } from '../src/shared/trainStats.ts';

const header = 'Giorno;Data;Stazione Partenza;Partenza Prog.;Ritardo Partenza;Stazione Arrivo;Arrivo Prog.;Ritardo Arrivo;Provvedimenti;Variazioni';
const row = (date, delay, measures = '', variations = '') =>
  `id;Lunedi;${date};COMO S.GIOVANNI;07:03;1;MILANO CENTRALE;07:51;${delay};${measures};${variations}`;
const page = (...rows) => 'var tabDGdataCSV = `' + [header, ...rows].join('\n') + '`;';
const now = Date.parse('2026-12-28T15:00:00Z');

test('parses the exact service without inventing actual arrival timestamps', () => {
  const ops = parseTrainStatsHistory(page(row('23/12/2026', '3'), row('16/12/2026', '-4')));
  assert.equal(ops.length, 2);
  assert.equal(ops[0].arr, -4);
  assert.equal(ops[0].serviceDate, '2026-12-16');
  assert.equal(ops[0].source, 'trainstats');
  assert.equal(ops[0].actualArrival, undefined);
});

test('rejects changed schemas and different routes or timetable variants', () => {
  assert.throws(() => parseTrainStatsHistory('<html>Maintenance</html>'));
  assert.throws(() => parseTrainStatsHistory(page(row('23/12/2026', '3')).replace('07:51', '07:50')));
  assert.throws(() => parseTrainStatsHistory(page(row('31/02/2026', '3'))));
  assert.throws(() => parseTrainStatsHistory(page(row('23/12/2026', '3')).replace(header, 'unknown')));
});

test('ignores unknown delays, cancellations and rerouted services', () => {
  const ops = parseTrainStatsHistory(page(
    row('23/12/2026', 'n.d.'), row('22/12/2026', 'X'),
    row('21/12/2026', '5', 'Soppresso'), row('18/12/2026', '2', '', 'Limitato'),
    row('17/12/2026', '0')
  ));
  assert.equal(ops.length, 1);
  assert.equal(ops[0].arr, 0);
});

test('preserves direct observations and deduplicates service dates across sources', () => {
  const history = parseTrainStatsHistory(page(row('23/12/2026', '3'), row('22/12/2026', '6')));
  const direct = { t: Date.parse('2026-12-22T23:00:00Z'), st: 'ok', arr: 2, actualArrival: Date.parse('2026-12-23T06:53:00Z') };
  const once = mergeRegionalRuns([direct], history, now);
  const twice = mergeRegionalRuns(once, history, now);
  assert.deepEqual(twice, once);
  assert.equal(once.length, 2);
  assert.equal(once.find(op => op.arr === 2).actualArrival, direct.actualArrival);
  assert.deepEqual(mergeRegionalRuns(history, [direct], now), once);
  const cancelled = { t:direct.t, st:'cancelled', arr:null, source:'viaggiatreno' };
  assert.equal(mergeRegionalRuns([cancelled], history, now).find(op => op.st === 'cancelled').arr, null);
});

test('recalculates the observed December sample and excludes stale or future runs', () => {
  const rows = [3, 6, 1, 3, 3, -4, 6, 3].map((delay, index) => row(`${14 + index}/12/2026`, String(delay)));
  const history = parseTrainStatsHistory(page(...rows));
  const stats = calculateTrainStats(mergeRegionalRuns([], history, now));
  assert.equal(stats.n, 8);
  assert.equal(stats.meanAll, 2.6);
  assert.equal(stats.meanDelayed, 3.6);
  assert.equal(stats.onTime5, .75);
  assert.equal(stats.percentiles[9], 3);
  assert.equal(stats.buckets.reduce((sum, bucket) => sum + bucket.pct, 0), 100);
  assert.equal(mergeRegionalRuns([], history, Date.parse('2028-01-01')).length, 0);
  assert.equal(mergeRegionalRuns([], history, Date.parse('2026-12-01')).length, 0);
});
