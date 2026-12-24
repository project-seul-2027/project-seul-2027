export const RELEASE_REPO = 'project-seul-2027/project-seul-2027';
export const RELEASE_API = `https://api.github.com/repos/${RELEASE_REPO}/releases/latest`;
export type AndroidUpdate = { version: string; code: number; url: string; size: number; digest: string };
const compareVersion = (a: string, b: string) => {
  const left=a.replace(/^v/, '').split('.').map(Number), right=b.replace(/^v/, '').split('.').map(Number);
  for(let i=0;i<3;i++){const diff=(left[i]??0)-(right[i]??0);if(diff)return diff;}
  return 0;
};

/** Only completed, stable APK assets belonging to this repository are accepted. */
export function readAndroidUpdate(data: unknown, installedBuild: string): AndroidUpdate | null {
  if (!/^\d+$/.test(installedBuild)) return null;
  const release = data as { draft?: boolean; prerelease?: boolean; tag_name?: unknown; assets?: unknown } | null;
  if (!release || release.draft || release.prerelease || typeof release.tag_name!=='string' || !/^v\d+\.\d+(?:\.\d+)?$/.test(release.tag_name) || compareVersion(release.tag_name,'5.0.0')<0 || !Array.isArray(release.assets)) return null;
  const updates: AndroidUpdate[] = [];
  for (const asset of release.assets) {
    if (!asset || typeof asset.name !== 'string' || asset.state !== 'uploaded' || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > 150 * 1024 * 1024) continue;
    const match = /^seul2027-(\d+)\.apk$/.exec(asset.name);
    if (!match) continue;
    const code = Number(match[1]);
    if (!Number.isSafeInteger(code) || code <= Number(installedBuild) || code > 2100000000) continue;
    try {
      const url = new URL(asset.browser_download_url);
      if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash) continue;
      if (url.pathname !== `/${RELEASE_REPO}/releases/download/${release.tag_name}/${asset.name}`) continue;
      updates.push({ code, version: typeof release.tag_name === 'string' ? release.tag_name : String(code), url: url.href, size: asset.size, digest: asset.digest ?? "" });
    } catch { /* malformed asset */ }
  }
  return updates.sort((a, b) => b.code - a.code)[0] ?? null;
}
