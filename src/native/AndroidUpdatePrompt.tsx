import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNativeApp, nativePlatform } from './platform';
import { readAndroidUpdate, RELEASE_API, type AndroidUpdate } from './androidUpdate';
import { NativeUpdate } from './NativeUpdate';
import { APP_VERSION } from '../data/changelog';

const atLeastV5 = (version: string | null) => {
  if (!version) return false;
  const parts=version.replace(/^v/, '').split('-')[0].split('.').map(Number);
  return parts[0]>5 || (parts[0]===5 && (parts[1]??0)>=0);
};

export function AndroidUpdatePrompt() {
  const [update, setUpdate] = useState<AndroidUpdate | null>(null);
  const later = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const androidPwa = !isNativeApp() && /Android/i.test(navigator.userAgent);
  const dismiss = () => { if (update) {
    later.current = update.code;
    if (!androidPwa) localStorage.setItem('defer-apk-' + update.code, String(Date.now() + 86400000));
  } setUpdate(null); };
  useEffect(() => {
    const element = dialog.current;
    if (!update || !element) return;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => { element.close(); previous?.focus(); };
  }, [update]);
  useEffect(() => {
    if ((!androidPwa && (!isNativeApp() || nativePlatform() !== 'android')) || (androidPwa && !atLeastV5(APP_VERSION))) return;
    let active = true;
    let checking = false;
    let lastCheck = 0;
    let request: AbortController | undefined;
    const check = async () => {
      if (!active || checking || document.hidden || !navigator.onLine || Date.now() - lastCheck < 15 * 60_000) return;
      checking = true;
      lastCheck = Date.now();
      request = new AbortController();
      const timeout = setTimeout(() => request?.abort(), 10_000);
      try {
        const installedBuild = isNativeApp()
          ? (await (await import('@capacitor/app')).App.getInfo()).build
          : (localStorage.getItem('seul2027-android-apk-build') ?? '0');
        if (!active) return;
        const response = await fetch(RELEASE_API, { signal: request.signal, headers: { Accept: 'application/vnd.github+json' } });
        if (!response.ok) return;
        const result = readAndroidUpdate(await response.json(), installedBuild);
        if (!active || !result || result.code === later.current) return;
        if (!androidPwa && !/^sha256:[a-f0-9]{64}$/.test(result.digest)) return;
        if (!androidPwa && Number(localStorage.getItem('defer-apk-' + result.code)) > Date.now()) return;
        setUpdate(result);
      } catch { /* Offline/rate limit: the app remains usable. */ }
      finally { clearTimeout(timeout); checking = false; }
    };
    const visible = () => { if (!document.hidden) void check(); };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    void check();
    return () => { active = false; request?.abort(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('online', visible); };
  }, [androidPwa]);
  if (!update) return null;
  if (!androidPwa) return createPortal(<NativeUpdate key={update.code} update={update} dismiss={dismiss} />, document.body);
  return createPortal(
      <dialog ref={dialog} onCancel={dismiss} aria-labelledby="android-update-title" className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border-0 bg-[#10202d] p-5 text-[#eaf0f5] shadow-xl backdrop:bg-black/60">
        <h2 id="android-update-title" className="text-xl font-semibold">C’è un aggiornamento</h2>
        <p className="mt-2 text-sm text-[#a3b2c2]">Seul 2027 · {update.version}. Scarica il nuovo APK e conferma l’installazione su Android. Non serve disinstallare l’app.</p>
        <a autoFocus href={update.url} onClick={() => { if (androidPwa) localStorage.setItem('seul2027-android-apk-build', String(update.code)); }} className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#52d9e6] px-4 font-semibold text-[#04242a]">Scarica aggiornamento</a>
        <button type="button" className="mt-2 min-h-12 w-full rounded-xl text-sm text-[#a3b2c2]" onClick={dismiss}>Più tardi</button>
      </dialog>, document.body);
}
