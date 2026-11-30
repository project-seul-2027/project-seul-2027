import test from 'node:test';
import assert from 'node:assert/strict';
import { pushDeadline, PushSetupError } from '../src/utils/pushDeadline.ts';
test('a stalled push operation releases the UI with a useful error', async () => {
  await assert.rejects(pushDeadline(new Promise(() => {}), 10, 'Worker non pronto'), (error) => error instanceof PushSetupError && error.message === 'Worker non pronto');
});
test('successful and rejected operations preserve their outcome', async () => {
  assert.equal(await pushDeadline(Promise.resolve('token'), 100, 'Timeout'), 'token');
  await assert.rejects(pushDeadline(Promise.reject(new Error('Denied')), 100, 'Timeout'), /Denied/);
});
