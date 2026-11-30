import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { wttrBackup } from '../workers/map-search/src/weatherFallback.ts';

test('Worker tries the alternate host and reuses the successful result', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (String(url).startsWith('https://wttr.is/')) return new Response('', { status: 503 });
    return Response.json({ current_condition: [{ temp_C: '12' }], weather: [{ date: '2027-03-03' }] });
  };
  const url = 'https://project-seul-2027.4xel34.workers.dev/weather-fallback';
  const result = await wttrBackup('seoul', url);
  assert.equal(result.current_condition[0].temp_C, '12');
  assert.equal(calls.length, 2);
  await wttrBackup('seoul', url);
  assert.equal(calls.length, 2);
  await assert.rejects(wttrBackup('unknown', url), /Unknown weather location/);
});

test('Worker stops after a provider rate limit', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response('', { status: 429 }); };
  const url = 'https://project-seul-2027.4xel34.workers.dev/weather-fallback';
  await assert.rejects(wttrBackup('incheon', url), /wttr HTTP 429/);
  await assert.rejects(wttrBackup('incheon', url), /cooling down/);
  assert.equal(calls, 1);
});

test('wttr forecast maps to the app model without inventing hourly samples', async () => {
  const bundled = await build({ entryPoints: ['src/data/wttrWeather.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
  const module = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const weather = [{
    date, maxtempC: '14', mintempC: '4',
    hourly: Array.from({ length: 8 }, (_, i) => ({ time: String(i * 300), tempC: '10', weatherCode: '116', chanceofrain: '35', precipMM: '0.1', windspeedKmph: '12' }))
  }];
  const location = { id: 'seoul', lat: 37.5665, lng: 126.978, shortName: 'Seul' };
  const result = module.parseWttrWeather({ current_condition: [{ temp_C: '11', FeelsLikeC: '9', weatherCode: '113', humidity: '60', windspeedKmph: '10', precipMM: '0' }], weather }, location);
  assert.equal(result.current.weatherCode, 0);
  assert.equal(result.hourlyStepHours, 3);
  assert.equal(result.daily.length, 1);
  assert.ok(result.hourly.length <= 8);
  assert.equal(result.source, 'wttr.in');
  assert.equal(module.wttrToWmo(9999), 100);
});
