import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAndroidTag } from '../scripts/android-release-version.mjs';

test('starts Android releases at 5.0.0 and ignores legacy tags and prereleases', () => {
  assert.equal(nextAndroidTag(['v4.99.99', 'v5.0', 'v5.0.0-rc.3']), 'v5.0.0');
});

test('increments the patch of the highest stable tag numerically', () => {
  assert.equal(nextAndroidTag(['v5.3.2', 'v5.3.10', 'v5.2.90', 'v5.4.0-rc.1']), 'v5.3.11');
  assert.equal(nextAndroidTag(['v5.99.99', 'v6.2.7', 'v6.1.90']), 'v6.2.8');
});
