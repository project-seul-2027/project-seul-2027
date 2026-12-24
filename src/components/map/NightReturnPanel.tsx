import { useState } from 'react';
import { feedback } from '../../native/tripActions';
import { markReturning } from '../group/groupLiveStore';
import { BusFront, CarFront, LocateFixed, TrainFront } from 'lucide-react';
import type { MapLocation } from '../../data/tripData';
import type { NightMetroDecision } from '../../map/nightReturn';
import type { TaxiEstimate } from '../../utils/routeCost';
import { formatKrw } from '../../utils/routeCost';

type Props = {
  home: MapLocation;
  locationState: 'requesting' | 'ready' | 'unavailable';
  simulated: boolean;
  locationError: string | null;
  metro: NightMetroDecision | null;
  taxi: TaxiEstimate | null;
  duration: number | null;
  people: number;
  onRetryLocation: () => void;
  onMetro: () => void;
  onBus: () => void;
  onTaxi: () => void;
};

const actionClass = 'min-h-11 shrink-0 rounded-xl bg-[#152231] px-3 text-[13px] font-semibold text-[#52d9e6] active:bg-[#1d3043] focus-visible:outline-2 focus-visible:outline-[#52d9e6]';

export function NightReturnPanel({ home, locationState, simulated, locationError, metro, duration, taxi, people: initialPeople, onRetryLocation, onMetro, onBus, onTaxi }: Props) {
  const [riders,setRiders] = useState<number>();
  const people = riders ?? initialPeople;
  const [status,setStatus] = useState<'idle'|'pending'|'sent'|'failed'>('idle');
  const ready = locationState === 'ready';
  const metroText = !metro || metro.state === 'unknown'
    ? 'Orario esatto da verificare alla stazione'
    : metro.state === 'past'
      ? 'La stima prudente è già passata'
      : `Stima: parti prima delle ${metro.departBy}`;

  return <section className="overflow-y-auto overscroll-contain px-5 pb-6 pt-1 text-[#eaf0f6]" aria-label="Opzioni per tornare a casa" data-testid="night-return-panel">
    <p className="text-[13px] leading-snug text-[#a9bbcf]">{home.italianName}</p>
    {simulated && <p className="mt-2 text-[13px] text-[#fbbf24]">Posizione simulata · percorso di prova</p>}
    {locationState === 'requesting' && <p role="status" className="mt-4 text-[14px] text-[#a9bbcf]">Cerco la tua posizione…</p>}
    {locationState === 'unavailable' && <div className="mt-4" role="status">
      <p className="text-[14px] leading-snug text-[#fbbf24]">{locationError || 'Posizione non disponibile. Attiva il GPS per calcolare metro e bus da dove sei.'}</p>
      <button type="button" onClick={onRetryLocation} className={`${actionClass} mt-3 inline-flex items-center gap-2`}><LocateFixed className="h-4 w-4" /> Riprova posizione</button>
    </div>}

    <div className="mt-4 divide-y divide-white/10">
      <div className="flex items-center gap-3 py-3">
        <TrainFront className="h-5 w-5 shrink-0 text-[#a9bbcf]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Metro{ready && duration ? ` · circa ${duration} min` : ''}</p>
          <p className={`text-[13px] leading-snug ${metro?.state === 'tight' || metro?.state === 'past' ? 'text-[#fbbf24]' : 'text-[#a9bbcf]'}`}>{ready ? metroText : 'Serve la posizione attuale'}</p>
        </div>
        <button type="button" disabled={!ready} onClick={onMetro} className={`${actionClass} disabled:opacity-40`}>Percorso</button>
      </div>
      <div className="flex items-center gap-3 py-3">
        <BusFront className="h-5 w-5 shrink-0 text-[#a9bbcf]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Bus N</p>
          <p className="text-[13px] leading-snug text-[#a9bbcf]">Linee sul tragitto · passaggi da confermare</p>
        </div>
        <button type="button" disabled={!ready} onClick={onBus} className={`${actionClass} disabled:opacity-40`}>Cerca</button>
      </div>
      <div className="flex items-center gap-3 py-3">
        <CarFront className="h-5 w-5 shrink-0 text-[#a9bbcf]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Taxi</p>
          <p className="text-[13px] leading-snug text-[#a9bbcf]">{taxi ? `${formatKrw(taxi.low)}–${formatKrw(taxi.high)}${people>1 ? ` · circa ${formatKrw(Math.round(taxi.high / people / 100) * 100)} a testa in ${people}` : ''}` : 'Indirizzo coreano pronto da mostrare'}</p>
        </div>
        <button type="button" onClick={onTaxi} className={actionClass}>Indirizzo</button>
      </div>
    </div>
    {taxi && <div className="flex items-center justify-between gap-2 text-sm">
      Quanti in taxi?
      <div>{[1,2,3,4].map(n=><button key={n} aria-pressed={people===n} onClick={()=>setRiders(n)}
        className="size-11 rounded-xl aria-pressed:bg-[#152231] aria-pressed:text-[#52d9e6]">{n}</button>)}</div>
    </div>}
    {!simulated && <button className={actionClass+' mt-3 w-full'} disabled={status==='pending'||status==='sent'}
      onClick={async()=>{setStatus('pending');const ok=await markReturning();feedback(ok?'success':'error');setStatus(ok?'sent':'failed')}}>
      {status==='sent'?'Rientro condiviso nel gruppo':status==='pending'?'Sincronizzo…':'Sto tornando · Avvisa il gruppo'}
    </button>}
    {status==='failed' && <p role="status" className="mt-2 text-sm">Stato non condiviso. Controlla la rete e il tuo stato nel gruppo.</p>}
    {ready && <p className="mt-3 text-[12px] leading-snug text-[#a9bbcf]">Metro: stima da orari per linea, con 10 minuti di margine. Verifica l'ultima corsa della stazione prima di partire. Taxi: stima senza traffico.</p>}
  </section>;
}
