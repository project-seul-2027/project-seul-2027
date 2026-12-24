import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
const settings = registerPlugin<{status():Promise<{exact:boolean}>;request():Promise<void>}>('WidgetSettings');
export function WidgetTimerSettings() {
  const [exact,setExact]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const check=()=>{void settings.status().then(value=>{if(active)setExact(value.exact);}).catch(()=>{if(active)setError('Aggiorna l’APK per configurare il timer preciso.');});};
    check();document.addEventListener('visibilitychange',check);
    return()=>{active=false;document.removeEventListener('visibilitychange',check);};
  },[]);
  return <div className="space-y-2 pt-4"><h4 className="text-base text-white">Countdown preciso</h4><p className="text-sm text-slate-400">L’autorizzazione «Sveglie e promemoria» serve ad aggiornare il countdown al minuto mentre usi il telefono. Non attiva suoni o notifiche.</p>{exact?<p className="text-sm text-[#52d9e6]">Timer preciso attivo</p>:<button type="button" className="min-h-12 rounded-xl bg-[#152231] px-4 text-sm text-[#52d9e6]" onClick={()=>{void settings.request().catch(()=>setError('Apri Impostazioni Android → Accesso speciale → Sveglie e promemoria → Seul 2027.'));}}>Attiva timer preciso</button>}<p role="status" className="text-sm text-slate-400">{error}</p></div>;
}
