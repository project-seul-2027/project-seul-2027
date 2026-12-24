import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { travelPhase, matchesTripText, rainPlan } from '../src/utils/travelPhase.ts';

test('daily actions for each of the 20 itinerary days at local noon', () => {
  for (let day = 1; day <= 20; day++) {
    const expected =
      day === 1
        ? 'departure'
        : day === 2
        ? 'arrival'
        : day < 10
        ? 'four'
        : day === 10
        ? 'change'
        : day < 19
        ? 'three'
        : day === 19
        ? 'checkout'
        : 'return';
    const hour = day === 1 || day === 20 ? 11 : 3;
    assert.equal(travelPhase(Date.UTC(2027, 2, day, hour)), expected, 'day ' + day);
  }
});
test('local dates, overnight trips and both stopovers', () => {
  for (const [stamp, phase] of [
    ['2027-02-28T23:59+01:00', 'planning'],
    ['2027-03-02T06:00+08:00', 'transfer'],
    ['2027-03-09T21:00+09:00', 'night'],
    ['2027-03-10T02:00+09:00', 'night'],
    ['2027-03-19T13:10+09:00', 'beijing'],
    ['2027-03-20T02:14+08:00', 'beijing'],
    ['2027-03-20T02:15+08:00', 'return'],
    ['2027-03-21T00:00+01:00', 'memories'],
  ])
    assert.equal(travelPhase(Date.parse(stamp)), phase);
});
test('weather notice requires a recent relevant forecast and an outdoor visit', () => {
  const now = Date.parse('2027-03-05T18:00+09:00');
  const data = { date: '2027-03-06', at: now, probability: 60 };
  assert.ok(rainPlan(now, data, true));
  assert.ok(!rainPlan(now, data, false));
  for (const patch of [{ date: '2027-03-05' }, { probability: 59 }, { at: now - 10800000 }])
    assert.ok(!rainPlan(now, { ...data, ...patch }, true));
});
test('local search handles word order, accents and Hangul', () => {
  assert.ok(matchesTripText('hongdae venerdi', 'Venerdì a Hongdae'));
  assert.ok(matchesTripText('서울', '서울역'));
  assert.ok(!matchesTripText('Seul marzo', 'Seul'));
});
test('Scriptable sends a shared link to the form without putting it in the server query', async () => {
  const source = readFileSync('public/widgets/seul2027-share.js', 'utf8');
  for (const value of ['https://naver.me/example?a=1&b=2', '서울역', 'SOS', 'Mappa']) {
    let url;
    await vm.runInNewContext('(async()=>{' + source + '})()', {
      args: { shortcutParameter: value },
      Safari: {
        open: (v) => {
          url = new URL(v);
        },
      },
      Script: { complete() {} },
    });
    const page = value === 'SOS' ? 'sos' : value === 'Mappa' ? 'map' : 'places';
    assert.equal(url.search, '?widget=' + page);
    if (page === 'places') assert.equal(new URLSearchParams(url.hash.slice(1)).get('share'), value);
  }
});
