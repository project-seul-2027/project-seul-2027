import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchOpenMeteo } from '../src/data/openMeteoCache.ts';

const PREFIX = 'seul:open-meteo:v1:';
const values = new Map();
globalThis.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};

test('shares one request across callers and honors the manual refresh interval', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return Response.json({ temperature: 12 });
  };
  const parse = (json) => json.temperature;
  const [today, map] = await Promise.all([
    fetchOpenMeteo('test-seoul', 'https://example.test/weather', parse),
    fetchOpenMeteo('test-seoul', 'https://example.test/weather', parse),
  ]);
  assert.deepEqual(today, { value: 12, stale: false });
  assert.deepEqual(map, today);
  assert.equal(calls, 1);
  assert.deepEqual(await fetchOpenMeteo('test-seoul', 'https://example.test/weather', parse, true), today);
  assert.equal(calls, 1);
});

test('serves recent saved data after 429 and pauses other Open-Meteo requests', async () => {
  values.set(`${PREFIX}test-old`, JSON.stringify({ at: Math.floor(Date.now() / 3_600_000) * 3_600_000 - 1, value: 9 }));
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('', { status: 429 });
  };
  const result = await fetchOpenMeteo('test-old', 'https://example.test/weather', (json) => json.temperature);
  assert.deepEqual(result, { value: 9, stale: true });
  await assert.rejects(fetchOpenMeteo('test-other', 'https://example.test/air', (json) => json.aqi), /Limite temporaneo/);
  assert.equal(calls, 1);
  values.delete(`${PREFIX}cooldown`);
});


test('manual refresh cannot bypass an hourly cache, and the next hour fetches once', async () => {
  const realNow = Date.now;
  let now = Date.UTC(2030, 0, 2, 10, 10);
  Date.now = () => now;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ temperature: calls }); };
  try {
    // The preceding test deliberately set a provider cooldown.
    now += 2 * 3_600_000;
    await fetchOpenMeteo('hour-boundary', 'https://example.test/hour', (j) => j.temperature);
    now += 45 * 60_000;
    assert.equal((await fetchOpenMeteo('hour-boundary', 'https://example.test/hour', (j) => j.temperature, true)).value, 1);
    assert.equal(calls, 1);
    now += 6 * 60_000;
    await Promise.all(Array.from({ length: 8 }, () => fetchOpenMeteo('hour-boundary', 'https://example.test/hour', (j) => j.temperature)));
    assert.equal(calls, 2);
  } finally { Date.now = realNow; }
});

test('network errors pause retries even without a saved forecast', async () => {
  const realNow = Date.now;
  Date.now = () => Date.UTC(2030, 0, 3, 12);
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('Network down'); };
  try {
    await assert.rejects(fetchOpenMeteo('broken', 'https://example.test/broken', (j) => j), /Network down/);
    await assert.rejects(fetchOpenMeteo('broken', 'https://example.test/broken', (j) => j, true));
    assert.equal(calls, 1);
  } finally { Date.now = realNow; }
});



test('separate tabs share one fetch through a browser lock and persistent cache', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const realNow = Date.now;
  Date.now = () => Date.UTC(2030, 0, 4, 12);
  let queue = Promise.resolve();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    onLine: true,
    locks: { request: (_key, callback) => { const next = queue.then(callback); queue = next.catch(() => {}); return next; } }
  } });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ temperature: 18 }); };
  try {
    const tab = await import('../src/data/openMeteoCache.ts?second-tab');
    const results = await Promise.all([
      fetchOpenMeteo('cross-tab', 'https://example.test/shared', (j) => j.temperature),
      tab.fetchOpenMeteo('cross-tab', 'https://example.test/shared', (j) => j.temperature),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(results.map((r) => r.value), [18, 18]);
  } finally {
    Date.now = realNow;
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  }
});
