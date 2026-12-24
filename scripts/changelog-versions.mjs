const stable = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export function stableVersion(tag) {
  const match = stable.exec(tag);
  return match ? match.slice(1).join('.') : null;
}
const compare = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
/** Commits are first-parent, oldest first; old numbering stays historical. */
export function tagVersions(hashes, tags, legacy) {
  let anchor = null;
  let distance = 0;
  return hashes.map((sha, index) => {
    const versions = (tags.get(sha) ?? []).map(stableVersion).filter(Boolean).sort(compare);
    if (versions.length) {
      const version = versions.at(-1);
      if (anchor && compare(version, anchor) <= 0) throw new Error(`Tag non crescente: ${version} dopo ${anchor}`);
      anchor = version; distance = 0;
      return { version, release: true, status: 'stable' };
    }
    if (!anchor) return { ...legacy[index], status: 'historical' };
    distance++;
    const [major, minor, patch] = anchor.split('.').map(Number);
    return { version: `${major}.${minor}.${patch + 1}-dev.${distance}`, release: false, status: 'development' };
  });
}
