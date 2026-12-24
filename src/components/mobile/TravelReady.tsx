import { useEffect, useState } from 'react';

import { Copy, Navigation, Share2 } from 'lucide-react';

import { MAP_LOCATIONS, type MapLocation } from '../../data/tripData';

import { useSeoulHome } from '../../services/homeInfoService';

import { useGroupLive } from '../group/groupLiveStore';

import { upcomingMeetups, fixedPoint, seoulClock } from '../../shared/groupLive';

import { loadGroupContacts } from '../../services/tripCardSnapshot';

import { getPackState, type PackState } from '../../offline/offlinePack';

import { requestOpenPage } from '../../pageAddress';



import { Capacitor, registerPlugin } from '@capacitor/core';
const readySettings = registerPlugin<{ updateReady(data: { label:string; until:number; home:string; stop:string }):Promise<void> }>('WidgetSettings');

export function PlaceActions({ place, address, onRoute }: {

  place: MapLocation; address?: string; onRoute: (id: string) => void;

}) {

  const [feedback, setFeedback] = useState('');

  useEffect(() => {

    if (!feedback) return;

    const timer = window.setTimeout(() => setFeedback(''), 3000);

    return () => window.clearTimeout(timer);

  }, [feedback]);

  const value = address || place.koreanAddress || place.koreanName || place.italianName;

  async function copy() {

    try { await navigator.clipboard.writeText(value); setFeedback('Indirizzo copiato'); }

    catch { setFeedback('Copia non disponibile. Tieni premuto sull’indirizzo.'); }

  }

  async function share() {

    const text = `${place.italianName}

${value}

https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;

    try {

      if (navigator.share) await navigator.share({ title: place.italianName, text });

      else { await navigator.clipboard.writeText(text); setFeedback('Luogo copiato'); }

    } catch (error) {

      if (!(error instanceof DOMException && error.name === 'AbortError')) setFeedback('Condivisione non riuscita. Riprova.');

    }

  }

  return <><div className="ms-ready-actions">

    <button className="ms-btn" onClick={() => onRoute(place.id)}><Navigation size={16}/>Percorso</button>

    <button className="ms-ready-secondary" onClick={copy}><Copy size={16}/>Copia</button>

    <button className="ms-ready-secondary" onClick={share}><Share2 size={16}/>Condividi</button>

  </div><p role="status" className="ms-ready-feedback">{feedback}</p></>;

}



export function OfflineAvailability() {

  const [pack, setPack] = useState<PackState | null>(null);

  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {

    let active = true;

    const update = () => {

      setOnline(navigator.onLine);

      getPackState().then(value => { if (active) setPack(value); }).catch(() => {});

    };

    update();

    window.addEventListener('seul2027:pack-changed', update);
    window.addEventListener('focus', update);

    window.addEventListener('online', update);

    window.addEventListener('offline', update);

    return () => { active = false; window.removeEventListener('seul2027:pack-changed', update); window.removeEventListener('focus', update); window.removeEventListener('online', update); window.removeEventListener('offline', update); };

  }, []);

  return <p role="status" className="text-[13px] leading-relaxed text-[#97a5b9]">

    {online ? 'Connesso' : 'Senza rete'} · {pack?.installed && pack.meta

      ? `Salvato il ${new Date(pack.meta.savedAt).toLocaleString('it-IT', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}${pack.outdated ? ' · aggiornamento disponibile' : ''}`

      : 'Programma e indirizzi inclusi nell’app. Per i file offline prepara il pacchetto in Oggi.'}

  </p>;

}



export function TravelReady({ now, stopId, homeId, onRoute }: {

  now: number; stopId?: string; homeId: string; onRoute: (id: string) => void;

}) {

  const { homeDoc } = useSeoulHome();

  const group = useGroupLive();

  const [online, setOnline] = useState(navigator.onLine);

  const [pack, setPack] = useState<PackState | null>(null);

  const [open, setOpen] = useState(false);

  useEffect(() => {

    let active = true;

    const refresh = () => {

      setOnline(navigator.onLine);

      getPackState().then(value => { if (active) setPack(value); }).catch(() => { if (active) setPack(null); });

    };

    refresh();

    window.addEventListener('online', refresh);

    window.addEventListener('offline', refresh);

    window.addEventListener('seul2027:pack-changed', refresh);
    window.addEventListener('focus', refresh);

    return () => { active = false; window.removeEventListener('online', refresh); window.removeEventListener('offline', refresh); window.removeEventListener('seul2027:pack-changed', refresh); window.removeEventListener('focus', refresh); };

  }, []);

  const home = MAP_LOCATIONS.find(place => place.id === (homeDoc.confirmedAccId || homeId));

  const stop = MAP_LOCATIONS.find(place => place.id === stopId);

  const meetup = upcomingMeetups(group.meetups, now)[0] || fixedPoint(group.meetups, now);

  const label = meetup ? (meetup.fixed ? meetup.label : seoulClock(meetup.at) + ' · ' + meetup.label) : '';
  const until = meetup ? meetup.at + (meetup.fixed ? 0 : 7200000) : 0;
  useEffect(() => {
    if (Capacitor.getPlatform() === 'android' && group.ready)
      void readySettings.updateReady({ label, until, home:home?.id || homeId, stop:stopId || '' }).catch(() => {});
  }, [label, until, home?.id, homeId, stopId, group.ready]);
  const contacts = loadGroupContacts().filter(contact => contact.phone);

  const saved = pack?.installed && pack.meta;

  return <section className="ms-ready" aria-labelledby="ready-title">

    <button className="ms-ready-heading" aria-expanded={open} aria-controls="ready-details" onClick={() => setOpen(!open)}>

      <h2 id="ready-title" className="ms-h2">Pronti a uscire</h2><span>{open ? 'Chiudi' : 'Apri'}</span>

    </button>

    <p className="ms-mute ms-sm">{online ? 'Connesso' : 'Senza rete'} · {saved ? `Pacchetto salvato ${new Date(saved.savedAt).toLocaleDateString('it-IT')}${pack.outdated ? ' · da aggiornare' : ''}` : 'Pacchetto offline da preparare'}</p>

    {open && <div id="ready-details">

      {stop && <div className="ms-ready-row"><h3>Prossima tappa</h3><p>{stop.italianName}</p><PlaceActions place={stop} onRoute={onRoute}/></div>}

      {home && <div className="ms-ready-row"><h3>Casa a Seul</h3><p>{home.italianName}</p><p className="ms-ready-address" lang="ko">{homeDoc.exactAddressKo || homeDoc.exactAddress || home.koreanAddress || home.koreanName}</p><PlaceActions place={home} address={homeDoc.exactAddressKo || homeDoc.exactAddress} onRoute={onRoute}/></div>}

      <div className="ms-ready-row"><h3>Ritrovo del gruppo</h3>{meetup ? <><p>{meetup.label}{!meetup.fixed && ` · ${seoulClock(meetup.at)} a Seul`}</p>{meetup.placeId && MAP_LOCATIONS.find(place => place.id === meetup.placeId) ? <PlaceActions place={MAP_LOCATIONS.find(place => place.id === meetup.placeId)!} onRoute={onRoute}/> : <button className="ms-link" onClick={() => requestOpenPage('group')}>Apri il ritrovo</button>}</> : <p className="ms-mute">Nessun ritrovo attivo</p>}</div>

      <div className="ms-ready-row"><h3>Contatti</h3>{contacts.length ? contacts.map(contact => <a className="ms-ready-contact" key={contact.id} href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>{contact.name}<span>Chiama</span></a>) : <button className="ms-link" onClick={() => requestOpenPage('group')}>Apri le persone del gruppo</button>}</div>

      <button className="ms-link" onClick={() => requestOpenPage('scheda')}>Scheda viaggio e informazioni salvate</button>

    </div>}

  </section>;

}

