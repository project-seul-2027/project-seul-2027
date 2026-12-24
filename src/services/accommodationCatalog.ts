import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { ACCOMMODATIONS, priceAccommodation, type AccommodationOption } from '../data/tripData';
import { firebase } from '../firebase/client';
import { accommodationPriceService, type PriceOverrides } from './accommodationPriceService';

export type ListingStatus = 'available' | 'unavailable' | 'removed';
export type ListingDraft = { url: string; name: string; district: string; notes: string; total: number; coverUrl?: string };
type ListingDocument = { status: ListingStatus; listing?: ListingDraft; createdAt?: number };
const catalog = 'accommodationCatalog';

export function normalizeListingUrl(value: string) {
  const url = new URL(value.trim());
  const supported = /^(www\.)?airbnb\.(com|it|co\.uk|fr|de|es)$/.test(url.hostname)
    ? /^\/rooms\/\d+\/?$/.test(url.pathname)
    : url.hostname === 'stay.enko.kr' && /^\/house\/[a-f0-9-]+\/?$/i.test(url.pathname);
  if (!supported || url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('Incolla il link diretto a un annuncio Airbnb o Enko Stay.');
  }
  return `https://${url.hostname}${url.pathname.replace(/\/$/, '')}`;
}

export async function addListing(draft: ListingDraft) {
  await setDoc(doc(collection(firebase().db, catalog)), {
    status: 'available',
    createdAt: Date.now(),
    listing: { ...draft, url: normalizeListingUrl(draft.url) }
  });
}

export async function setListingStatus(id: string, status: ListingStatus) {
  await setDoc(doc(firebase().db, catalog, id), { status }, { merge: true });
}

export async function setListingCover(id: string, value: string) {
  const coverUrl = value.trim();
  if (coverUrl) {
    const url = new URL(coverUrl);
    if (url.protocol !== 'https:' || url.username || url.password || coverUrl.length > 1000) {
      throw new Error('Serve un link HTTPS diretto a una foto.');
    }
  }
  await setDoc(doc(firebase().db, catalog, id), { listing: { coverUrl } }, { merge: true });
}

// Scheda editoriale legata all'annuncio, indipendente dall'ID Firestore.
const ITAEWON_LISTING = 'https://stay.enko.kr/house/378354cd-97ee-4c0e-a523-acda846579f1';
const ITAEWON_REVIEW = {
  district: 'Itaewon / Noksapyeong',
  mapLocationId: 'acc_e_itaewon',
  adTitle: '0.5 Stay',
  highlightBadge: 'Comodo per uscire a Itaewon',
  typeDescription: 'Un annuncio corrispondente lo indica come seminterrato. Camere, letti e capienza effettiva per quattro ancora da confermare con l’host.',
  metroWalk: 'Circa 10 min a piedi da Noksapyeong o Itaewon (linea 6), secondo l’annuncio corrispondente.',
  hongdaeTransit: 'Linea 6 fino a Sangsu per il lato sud di Hongdae, oppure cambio a Hapjeong sulla linea 2 per Hongik University.',
  airportTransit: 'Linea 6 fino a Gongdeok, poi AREX con tutte le fermate fino a Incheon.',
  nearbyAttractions: 'Itaewon e i suoi locali, Haebangchon e il parco di Namsan.',
  importantNotes: 'Buona alternativa se prevedete diverse serate a Itaewon. Per 17 notti la terrei come seconda scelta finché l’host non conferma quattro posti letto comodi, luce naturale e ventilazione.',
  pro: [
    'Rientro a piedi dalle serate a Itaewon, utile quando la metro è chiusa.',
    'Due stazioni sulla linea 6 e ristoranti e caffè nei dintorni.'
  ],
  contro: [
    'Possibile seminterrato: da controllare luce naturale, ricambio d’aria e umidità.',
    'Configurazione dei letti e capienza per quattro da confermare.',
    'Per Incheon serve un cambio. Conviene verificare il percorso a piedi con i bagagli.'
  ]
};

function toAccommodation(id: string, code: string, listing: ListingDraft): AccommodationOption {
  const isItaewon = listing.url.split('?')[0].replace(/\/$/, '') === ITAEWON_LISTING;
  return priceAccommodation({
    id, code, imported: true, coverUrl: listing.coverUrl,
    name: listing.name, adTitle: listing.name, district: listing.district,
    enkoUrl: listing.url, totalEur17Nights: listing.total,
    lat: 0, lng: 0, monthlyKrw: 0, costPerPerson4: 0, costPerPerson3: 0,
    typeDescription: listing.notes || 'Dettagli nell’annuncio',
    metroWalk: 'Da verificare', airportTransit: 'Da verificare', hongdaeTransit: 'Da verificare',
    nearbyAttractions: 'Da verificare', pro: [], contro: [], highlightBadge: 'Nuova opzione',
    highlightBadgeColor: 'cyan', importantNotes: 'Verifica condizioni e disponibilità nell’annuncio.',
    ...(isItaewon ? {
      ...ITAEWON_REVIEW,
      coverUrl: listing.coverUrl || 'https://wecache.enko.kr/housing/def60a35-a052-4b96-a3e5-7d1098b11f00.webp',
      enkoUrl: `${ITAEWON_LISTING}?checkIn=2027-03-02&checkOut=2027-03-19&guestNum=4`
    } : {})
  });
}

export function useAccommodationCatalog() {
  const [documents, setDocuments] = useState<Record<string, ListingDocument>>({});
  const [prices, setPrices] = useState<PriceOverrides>({});
  const [error, setError] = useState('');
  useEffect(() => onSnapshot(collection(firebase().db, catalog), (snapshot) => {
    setDocuments(Object.fromEntries(snapshot.docs.map((row) => [row.id, row.data() as ListingDocument])));
    setError('');
  }, () => setError('Impossibile aggiornare il catalogo degli alloggi.')), []);
  useEffect(() => accommodationPriceService.watch(setPrices, (err) => console.warn('Prezzi alloggi non leggibili:', err)), []);

  return useMemo(() => {
    const imported = Object.entries(documents)
      .filter((entry): entry is [string, ListingDocument & { listing: ListingDraft }] => !!entry[1].listing)
      .sort(([idA, a], [idB, b]) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || idA.localeCompare(idB))
      .map(([id, entry], index) => toAccommodation(id, index < 22 ? String.fromCharCode(69 + index) : `E${index + 1}`, entry.listing));
    const all = [...ACCOMMODATIONS, ...imported].map((acc) => ({
      ...(prices[acc.id] != null ? priceAccommodation(acc, prices[acc.id]) : acc),
      status: documents[acc.id]?.status ?? 'available'
    }));
    return { all, available: all.filter((acc) => acc.status === 'available'), error };
  }, [documents, error, prices]);
}
