import { stableVersion } from './changelog-versions.mjs';

export function nextAndroidTag(tags) {
  const versions = tags.map(stableVersion).filter(Boolean)
    .map(version => version.split('.').map(BigInt))
    .filter(([major]) => major >= 5n);
  let latest;
  for (const version of versions) {
    if (!latest || version.some((part, index) =>
      part > latest[index] && version.slice(0, index).every((prefix, i) => prefix === latest[i])
    )) latest = version;
  }
  if (!latest) return 'v5.0.0';
  const [major, minor, patch] = latest;
  return `v${major}.${minor}.${patch + 1n}`;
}
