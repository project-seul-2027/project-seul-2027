import { useEffect, useState } from 'react';
import { isNativeApp } from '../native/platform';
import { isIos } from '../pwa';
import { WidgetTimerSettings } from '../native/WidgetTimerSettings';

const choices = [{id:'ready', name:'Pronti a uscire', description:'Prossima tappa del programma salvato. Nei formati più grandi trovi Itinerario, Casa e Gruppo per i ritrovi aggiornati.'}, {id:'weather', name:'Meteo', description:'Seul, con cache e aggiornamento periodico deciso da iOS.'}, {id:'trip', name:'Il viaggio', description:'Countdown e giorno dell’itinerario, adattati al formato scelto.'}, {id:'clocks', name:'Che ore sono', description:'Milano, Pechino e Seul con aggiornamento deciso da iOS.'}, {id:'shortcuts', name:'Accessi rapidi', description:'Oggi, Mappa, Wallet e Gruppo. Piccolo o medio.'}];
export function HomeWidgetsSetup() {
  const [selected, setSelected] = useState('trip');
  const [status, setStatus] = useState('');
  const [copying, setCopying] = useState(false);
  const [manual, setManual] = useState('');
  const [copied, setCopied] = useState(false);
  const [source, setSource] = useState<{id:string;code:string} | null>(null);
  const [retry, setRetry] = useState(0);
  const choice = choices.find(item => item.id === selected)!;
  const file = `${import.meta.env.BASE_URL}widgets/seul2027-${selected}.js`;
  useEffect(() => {
    if (isNativeApp()) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(()=>controller.abort(),10000);
    setSource(null);
    fetch(file,{signal:controller.signal}).then(response=>{if(!response.ok) throw new Error('download'); return response.text();}).then(code=>{
      if (!code.includes('Script.setWidget')) throw new Error('format');
      if (!controller.signal.aborted) { setSource({id:selected,code}); setStatus(''); }
    }).catch(()=>{if(active) setStatus('Widget non disponibile. Riprova con una connessione attiva.');})
      .finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[file,selected,retry]);
  const copy = async () => {
    if (!source || source.id !== selected) { setStatus('Ricarico il widget…'); setRetry(v=>v+1); return; }
    setCopying(true); setStatus(''); setCopied(false); setManual('');
    try {
      const code = source.code;
      try { await navigator.clipboard.writeText(code); setCopied(true); setStatus('Widget copiato. Ora apri Scriptable.'); }
      catch { setManual(code); setStatus('Tieni premuto il testo qui sotto e scegli Seleziona tutto → Copia.'); }
    } catch { setStatus('Non riesco a caricare il widget. Controlla la connessione e riprova.'); }
    finally { setCopying(false); }
  };
  const action = 'min-h-12 rounded-xl bg-[#152231] px-4 py-3 text-sm text-[#52d9e6] inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#52d9e6]';
  if (isNativeApp()) return <section className="space-y-3 pb-6"><h3 className="text-lg text-white">Widget sulla Home</h3><p className="text-sm text-slate-400">Tieni premuto uno spazio vuoto sulla Home → Widget → Seul 2027. Scegli Il viaggio, Che ore sono, Meteo, Pronti a uscire o Accessi rapidi.</p><WidgetTimerSettings /></section>;
  return <section className="space-y-5 pb-6 text-[#eaf0f6]">
    <div><h3 className="text-xl font-medium font-[Outfit]">Seul sulla Home</h3><p className="mt-2 text-sm text-[#97a5b9]">Su iPhone i widget passano da Scriptable, un’app gratuita. La configurazione si fa una volta.</p>{!isIos() && <p className="mt-2 text-xs text-[#97a5b9]">Apri questa sezione dall’iPhone per configurarli. Nell’app Android trovi i widget nel selettore della Home.</p>}</div>
    {isIos() && <details className="text-sm leading-relaxed">
      <summary className="cursor-pointer py-3 font-semibold">Siri e menu Condividi</summary>
      <p>Apri il file in Scriptable e salvalo come Seul. Attiva il menu Condividi per URL e testo. Da Safari potrai verificare un luogo prima di salvarlo.</p>
      <a className={action+' my-2'} href={import.meta.env.BASE_URL+'widgets/seul2027-share.js'} download="Seul.js">Scarica script</a>
      <p>In Comandi rapidi aggiungi «Esegui script» di Scriptable, scegli Seul e passa come parametro Mappa, Wallet, Gruppo, SOS, Oggi o Voli. Dai al comando il nome che dirai a Siri.</p>
    </details>}
    <div className="flex flex-wrap gap-2" role="group"  aria-label="Scegli il widget">{choices.map(item=><button type="button" key={item.id} aria-pressed={selected===item.id} className={`${action} ${selected===item.id ? '!bg-[#52d9e6] !text-[#04242a]' : ''}`} onClick={()=>{setSelected(item.id);setStatus('');setManual('');setCopied(false);}}>{item.name}</button>)}</div>
    <div className="rounded-2xl bg-[#0a1119] px-5 py-4"><span className="text-xs text-[#97a5b9]">Seul 2027</span><p className="mt-2 text-xl font-[Outfit]">{choice.name}</p><p className="mt-1 text-sm text-[#97a5b9]">{choice.description}</p></div>
    <ol className="space-y-6 text-sm">
      <li><h4 className="font-semibold">1. Installa Scriptable</h4><a className={`${action} mt-2`} href="https://apps.apple.com/it/app/scriptable/id1405459188" target="_blank" rel="noreferrer">Apri App Store</a></li>
      <li><h4 className="font-semibold">2. Copia e salva il widget</h4><p className="mt-1 text-[#97a5b9]">Copia il widget, apri Scriptable e incollalo nel nuovo script. Salvalo con il nome «Seul · {choice.name}».</p><div className="mt-2 flex flex-wrap gap-2"><button disabled={copying} type="button" className={`${action} disabled:opacity-50`} onClick={()=>void copy()}>{copying ? 'Preparazione…' : copied ? 'Copia di nuovo' : 'Copia widget'}</button>{copied && <a className={action} href="scriptable:///add">Apri Scriptable</a>}</div><p role="status" className="mt-2 text-[#97a5b9]">{status}</p>{manual && <><textarea aria-label="Codice widget da copiare" readOnly value={manual} onFocus={e=>e.currentTarget.select()} className="mt-2 h-28 w-full rounded-xl bg-[#0a1119] p-3 text-xs"/><a className={`${action} mt-2`} href="scriptable:///add">Apri Scriptable dopo la copia</a></>}</li>
      <li><h4 className="font-semibold">3. Aggiungilo alla Home</h4><p className="mt-1 text-[#97a5b9]">Tieni premuta la Home → aggiungi un widget → Scriptable. Scegli il formato che preferisci. Poi tieni premuto il widget → Modifica widget → Script e seleziona «Seul · {choice.name}».</p></li>
    </ol>
    <details className="text-sm text-[#97a5b9]"><summary className="min-h-11 cursor-pointer py-3">Se qualcosa non funziona</summary><p>In Scriptable premi ▶ per vedere l’anteprima. Se non riesci a incollare, torna qui e copia di nuovo. Il widget funziona offline dopo il salvataggio; i link aprono il sito e possono passare da Safari. L’itinerario incluso non segue le modifiche live e gli orologi non si aggiornano necessariamente ogni minuto.</p><a className={`${action} mt-3`} href={file} download={`Seul-${selected}.js`}>Scarica il file come alternativa</a></details>
  </section>;
}
