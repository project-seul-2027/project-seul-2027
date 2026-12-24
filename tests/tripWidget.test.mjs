import test from 'node:test';
import assert from 'node:assert/strict';
import { MEETUP_AT, tripWidgetState } from '../src/native/tripWidget.ts';
const days = Array.from({ length: 20 }, (_, i) => ({ date: `2027-03-${String(i + 1).padStart(2, '0')}`, title: `Tappa ${i + 1}` }));
test('countdown changes into itinerary at the Italian meetup instant', () => {
  assert.equal(tripWidgetState(MEETUP_AT - 1, days).phase, 'countdown');
  assert.equal(tripWidgetState(MEETUP_AT, days).value, '1');
});
test('day changes at Korean midnight, independently of device timezone', () => {
  assert.equal(tripWidgetState(Date.parse('2027-03-02T14:59:59Z'), days).value, '2');
  assert.equal(tripWidgetState(Date.parse('2027-03-02T15:00:00Z'), days).value, '3');
});
test('after the final day the widget opens memories', () => {
  assert.equal(tripWidgetState(Date.parse('2027-03-20T15:00:00Z'), days).phase, 'memories');
});
