import test from 'node:test';
import assert from 'node:assert/strict';
import { stableVersion, tagVersions } from '../scripts/changelog-versions.mjs';
test('stable tags and intermediate commits have independent version numbers', () => {
  const hashes = ['old', 'a', 'b', 'c', 'd', 'e'];
  const result = tagVersions(hashes, new Map([['a',['v5.0.1']],['c',['v5.0.2-rc.1']],['d',['v5.0.2']]]), hashes.map(()=>({version:'4.5.2',release:false})));
  assert.deepEqual(result.map(e=>e.version), ['4.5.2','5.0.1','5.0.2-dev.1','5.0.2-dev.2','5.0.2','5.0.3-dev.1']);
  assert.equal(result[0].status,'historical');
  assert.equal(result[2].status,'development');
  assert.equal(result[4].status,'stable');
});
test('annotated/lightweight tags resolve to same commit; unrelated tags are ignored', () => {
  assert.equal(stableVersion('v5.0.1'),'5.0.1');
  for(const tag of ['v5.0','v5.0.01','v5.0.1-beta.1','notes']) assert.equal(stableVersion(tag),null);
  assert.equal(tagVersions(['a'],new Map([['a',['v5.0.0','notes']]]),[])[0].version,'5.0.0');
});
test('older branch tags do not leak into numbering and versions cannot regress', () => {
  assert.equal(tagVersions(['a'],new Map([['other',['v9.0.0']]]),[{version:'4.0.0',release:true}])[0].status,'historical');
  assert.throws(()=>tagVersions(['a','b'],new Map([['a',['v5.0.2']],['b',['v5.0.1']]]),[]),/non crescente/);
});
