import test from 'node:test';
import assert from 'node:assert/strict';
import { readAndroidUpdate, RELEASE_REPO } from '../src/native/androidUpdate.ts';
const asset = { name: 'seul2027-1002.apk', state: 'uploaded', size: 100, browser_download_url: `https://github.com/${RELEASE_REPO}/releases/download/v5.0/seul2027-1002.apk` };
const release = { tag_name: 'v5.0', assets: [asset] };
test('new APK is offered using Android build number, not web version', () => {
  assert.equal(readAndroidUpdate(release, '1')?.code, 1002);
  assert.equal(readAndroidUpdate(release, '1002'), null);
  assert.equal(readAndroidUpdate(release, '1003'), null);
});
test('draft, prerelease, unfinished and foreign APKs are ignored', () => {
  for (const bad of [null, { ...release, draft: true }, { ...release, prerelease: true }, { assets: [] },
    { assets: [{ ...asset, state: 'new' }] }, { assets: [{ ...asset, browser_download_url: 'https://evil.example/a.apk' }] },
    { assets: [{ ...asset, browser_download_url: `https://github.com/other/repo/releases/download/v1/${asset.name}` }] }]) {
    assert.equal(readAndroidUpdate(bad, '1'), null);
  }
});
test('malformed build numbers and payloads do not trigger updates', () => {
  assert.equal(readAndroidUpdate(release, 'bad'), null);
  assert.equal(readAndroidUpdate({ assets: [null, 3, {}] }, '1'), null);
});

test('rejects invalid stable tags, mismatched downloads and excessive sizes', () => {
  for (const tag of ['v5.0.1-beta', 'v5.x', 'v4.9.9', 'v6.0.1.1']) {
    assert.equal(readAndroidUpdate({tag_name:tag, assets:[{...asset,browser_download_url:asset.browser_download_url.replace('v5.0',tag)}]},'1'),null);
  }
  for(const size of [-1, 0, '10', 160000000, 1.1]) {
    assert.equal(readAndroidUpdate({...release,assets:[{...asset,size}]},'1'),null);
  }
  assert.equal(readAndroidUpdate({...release,tag_name:'v5.0.1'},'1'),null);
});
test('retains the integrity metadata of the highest available build', () => {
  const digest='sha256:'+'a'.repeat(64);
  const latest={...asset,name:'seul2027-1003.apk',digest,browser_download_url:asset.browser_download_url.replace('1002','1003')};
  const result=readAndroidUpdate({...release,assets:[latest,asset]},'1001');
  assert.equal(result.code,1003);
  assert.equal(result.digest,digest);
  assert.equal(result.size,100);
});
