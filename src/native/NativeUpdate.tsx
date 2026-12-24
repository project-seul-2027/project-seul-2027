import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import type { AndroidUpdate } from './androidUpdate';

type State = 'loading' | 'ready' | 'metered' | 'permission' | 'invalid' | 'retry';
const installer = registerPlugin<{
  prepare(options: AndroidUpdate & {manual: boolean}): Promise<{state: State}>;
}>('ReleaseInstaller');

export function NativeUpdate({ update, dismiss }: { update: AndroidUpdate; dismiss: () => void }) {
  const [state, setState] = useState<State>('loading');
  useEffect(() => {
    let active = true;
    const prepare = () => {
      installer.prepare({...update, manual: false})
        .then(result => { if (active) setState(result.state); })
        .catch(() => { if (active) setState('retry'); });
    };
    prepare();
    return () => { active = false; };
  }, [update.code]);
  useEffect(() => {
    if (state !== 'metered') return;
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    let active = true;
    const retry = () => {
      if (document.hidden || !navigator.onLine) return;
      installer.prepare({ ...update, manual: false })
        .then(result => { if (active) setState(result.state); })
        .catch(() => { if (active) setState('retry'); });
    };
    connection?.addEventListener('change', retry);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      active = false;
      connection?.removeEventListener('change', retry);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [state, update]);

  const install = async () => {
    setState('loading');
    try { setState((await installer.prepare({...update, manual: true})).state); }
    catch { setState('retry'); }
  };
  if (state === 'loading') return null;
  const label = {
    ready: 'Aggiornamento pronto',
    permission: 'Consenti l’installazione e riprova',
    invalid: 'APK incompatibile o non verificato',
    metered: 'In attesa del Wi-Fi',
    retry: 'Download interrotto',
  }[state];
  return <aside aria-label="Aggiornamento Android" className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+8px)] z-[1200] mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-[#152231] py-1 pl-4 pr-1 text-sm text-white shadow-xl">
    <div role="status" className="flex-1">{label}<div className="text-xs text-[#b1c1d5]">{update.version} · {Math.ceil(update.size / 1048576)} MB</div></div>
    {state !== 'invalid' && <button className="min-h-12 px-2 font-semibold text-[#52d9e6]" onClick={install}>
      {state === 'ready' ? 'Installa' : state === 'metered' ? 'Scarica ora' : 'Riprova'}
    </button>}
    <button className="min-h-12 min-w-11 text-xl" aria-label="Rimanda di 24 ore" onClick={dismiss}>×</button>
  </aside>;
}

