import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/notify/pushPermission.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
const { requestPushPermission } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`);

test('already granted permission never opens another request', async () => {
  globalThis.Notification = { permission: 'granted', requestPermission: () => { throw new Error('Must not prompt'); } };
  assert.equal(await requestPushPermission(), 'granted');
});
test('already denied permission never opens another request', async () => {
  globalThis.Notification = { permission: 'denied', requestPermission: () => { throw new Error('Must not prompt'); } };
  assert.equal(await requestPushPermission(), 'denied');
});
test('permission is requested synchronously inside the tap, without an awaited prerequisite', async () => {
  let called = false;
  globalThis.Notification = { permission: 'default', requestPermission: () => { called = true; return Promise.resolve('granted'); } };
  const result = requestPushPermission();
  assert.equal(called, true);
  assert.equal(await result, 'granted');
});
test('a stuck permission promise recovers when the browser updates permission', async () => {
  globalThis.Notification = { permission: 'default', requestPermission: () => new Promise(() => {}) };
  const result = requestPushPermission();
  Notification.permission = 'granted';
  assert.equal(await result, 'granted');
});
