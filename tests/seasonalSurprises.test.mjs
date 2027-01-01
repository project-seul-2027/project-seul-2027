import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonalSurpriseAt, nextSeasonalBoundary } from '../src/utils/seasonalSurprises.ts';

test('New Year lasts precisely January 1, 2027 in Italian time', () => {
  assert.equal(seasonalSurpriseAt(Date.parse('2026-12-31T23:59:59.999+01:00')), null);
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-01T00:00:00+01:00'))?.kind, 'new-year');
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-01T23:59:59.999+01:00'))?.kind, 'new-year');
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-02T00:00:00+01:00')), null);
});

test('Niccolò’s birthday lasts precisely January 6, 2027 in Italian time', () => {
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-05T23:59:59.999+01:00')), null);
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-06T00:00:00+01:00'))?.title, 'Auguri, Niccolò!');
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-06T23:59:59.999+01:00'))?.kind, 'birthday');
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-07T00:00:00+01:00')), null);
});

test('device time zone does not change the date of the surprise', () => {
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-01T08:00:00+09:00'))?.kind, 'new-year');
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-01T00:00:00+09:00')), null);
  assert.equal(seasonalSurpriseAt(Date.parse('2027-01-05T23:30:00Z'))?.kind, 'birthday');
});

test('greetings do not recur in other years or outside their dates', () => {
  for (const date of ['2026-01-01', '2026-01-06', '2027-01-03', '2027-03-06', '2028-01-01', '2028-01-06']) {
    assert.equal(seasonalSurpriseAt(Date.parse(`${date}T12:00:00+01:00`)), null, date);
  }
  assert.equal(seasonalSurpriseAt(NaN), null);
});

test('next wake-up is an event boundary, including the end of each occasion', () => {
  for (const [now, expected] of [
    ['2026-12-27T12:00:00+01:00', '2027-01-01T00:00:00+01:00'],
    ['2027-01-01T00:00:00+01:00', '2027-01-02T00:00:00+01:00'],
    ['2027-01-02T00:00:00+01:00', '2027-01-06T00:00:00+01:00'],
    ['2027-01-06T00:00:00+01:00', '2027-01-07T00:00:00+01:00'],
  ]) assert.equal(nextSeasonalBoundary(Date.parse(now)), Date.parse(expected));
  assert.equal(nextSeasonalBoundary(Date.parse('2027-01-07T00:00:00+01:00')), null);
});
