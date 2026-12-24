#!/usr/bin/env node
/** Changelog: stable Git tags define official releases; intermediate commits are -dev.N.
 * Historical numbering before the first stable tag is retained. Release: trailers apply only to that legacy history.
 * Tags must be present in the checkout (CI uses fetch-depth: 0). No tags are fetched on a full local clone. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMessage, clean } from './changelog-parse.mjs';
import { tagVersions } from './changelog-versions.mjs';

// ---- CONFIGURAZIONE -------------------------------------------------------------------------------------
/** `from`: hash (anche corto) del commit che apre quella serie; null = dall'inizio del progetto. */
const RELEASES = [
  { from: null, series: '1.0' }, // 1.0.0, 1.0.1, 1.0.2 ...
  { from: '3a0f64a', series: '1.1' }, // 3a0f64a = 1.1.0, poi 1.1.1, 1.1.2 ...
  { from: 'b9ba4e7', series: '1.2' },
  { from: '4c01416', series: '2.0'},
  { from: 'b56f8ec', series: '2.1'},
  { from: 'f00dba5', series: '3.0'},
  { from: '128b4a5', series: '3.1'},
  { from: '7434094', series: '3.2'},
  { from: '5f83f98', series: '4.0'}
];
const FALLBACK_REPO = 'https://github.com/IamAxell/project-seul-2027';
// ---------------------------------------------------------------------------------------------------------

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'src', 'data', 'changelog.generated.json');

const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

function skip(reason) {
  console.warn(`[changelog] ${reason}: la pagina Changelog resta com'è.`);
  process.exit(0);
}

function repoUrl() {
  try {
    let url = git('remote', 'get-url', 'origin').trim();
    url = url.replace(/^git@github\.com:/, 'https://github.com/').replace(/^ssh:\/\/git@github\.com\//, 'https://github.com/');
    url = url.replace(/^https:\/\/[^@/]+@/, 'https://').replace(/\.git$/, '').replace(/\/$/, '');
    return /^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(url) ? url : FALLBACK_REPO;
  } catch {
    return FALLBACK_REPO;
  }
}

let hashes;
try {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    // GitHub Actions clona solo l'ultimo commit: si scarica il resto della cronologia
    try {
      console.log('[changelog] Clone parziale: scarico la cronologia completa…');
      git('fetch', '--unshallow', '--quiet');
    } catch {
      skip('Clone incompleto e cronologia non scaricabile');
    }
  }
  hashes = git('rev-list', '--first-parent', '--reverse', 'HEAD').split('\n').filter(Boolean);
} catch {
  skip('Cronologia git non disponibile');
}
if (hashes.length === 0) skip('Nessun commit trovato');

const SEP_FIELD = '\x1f';
const SEP_RECORD = '\x1e';
const raw = git('log', '--first-parent', '--reverse', `--format=%H${SEP_FIELD}%aI${SEP_FIELD}%an${SEP_FIELD}%s${SEP_FIELD}%b${SEP_RECORD}`, 'HEAD');
const commits = raw.split(SEP_RECORD).map((r) => r.replace(/^\n+/, '')).filter(Boolean);

// Posizione di partenza di ogni serie (se un hash non esiste più, per esempio dopo una riscrittura della storia, la serie salta)
const starts = RELEASES.map((r) => {
  if (r.from === null) return { series: r.series, index: 0 };
  const index = hashes.findIndex((h) => h.startsWith(r.from));
  if (index === -1) console.warn(`[changelog] Commit ${r.from} (serie ${r.series}) non trovato nella cronologia: serie ignorata.`);
  return { series: r.series, index };
}).filter((s) => s.index !== -1);

// Si può aprire una nuova serie anche scrivendo nel messaggio del commit una riga "Release: 2.0": quel commit diventa 2.0.0
commits.forEach((rec, i) => {
  const [, , , subject = '', body = ''] = rec.split(SEP_FIELD);
  const m = `${subject}\n${body}`.match(/^release:\s*v?(\d+\.\d+)(?:\.0)?\s*$/im);
  if (m && !starts.some((s) => s.index === i)) starts.push({ series: m[1], index: i });
});
starts.sort((a, b) => a.index - b.index);

const repo = repoUrl();
const tags = new Map();
for (const tag of git('tag', '--merged', 'HEAD').trim().split('\n').filter(Boolean)) {
  const sha = git('rev-parse', `${tag}^{commit}`).trim();
  tags.set(sha, [...(tags.get(sha) ?? []), tag]);
}
const legacy = hashes.map((_, i) => {
  let start = starts[0];
  for (const s of starts) if (s.index <= i) start = s;
  return { version: `${start.series}.${i - start.index}`, release: i === start.index };
});
const versions = tagVersions(hashes, tags, legacy);
const entries = commits.map((rec, i) => {
  const [sha, date, author, subject, body = ''] = rec.split(SEP_FIELD);
  const { title, items, content } = parseMessage(subject ?? '', body);
  return {
    version: versions[i].version,
    status: versions[i].status,
    sha,
    short: sha.slice(0, 7),
    date,
    author: clean(author ?? ''),
    title,
    content,
    items,
    release: versions[i].release,
    url: `${repo}/commit/${sha}`
  };
});

entries.reverse(); // dal più recente

const data = { repo, generatedAt: new Date().toISOString(), total: entries.length, latest: entries[0].version, entries };
mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`[changelog] ${entries.length} aggiornamenti, ultima versione ${data.latest}`);
