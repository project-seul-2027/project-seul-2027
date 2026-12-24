import { useState } from 'react';
import { addListing, normalizeListingUrl, setListingCover, setListingStatus, type ListingStatus } from '../services/accommodationCatalog';
import type { AccommodationOption } from '../data/tripData';

const field = 'w-full rounded-[12px] bg-[#152231] px-3 py-2.5 text-base text-white focus-visible:outline-2 focus-visible:outline-cyan-300';
const action = 'min-h-11 px-2 text-sm font-semibold text-cyan-300 disabled:opacity-50';

export function AccommodationAdmin({ all }: { all: (AccommodationOption & { status: ListingStatus })[] }) {
  const [url, setUrl] = useState('');
  const [source, setSource] = useState('');
  const [draft, setDraft] = useState({ name: '', district: '', notes: '', total: '' });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [coverEdit, setCoverEdit] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState('');

  function prepare() {
    try {
      setUrl(normalizeListingUrl(url));
      const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const district = lines.find((line) => /^(quartiere|district|neighborhood)\s*:/i.test(line));
      setDraft({
        name: (lines[0] ?? '').replace(/^(titolo|nome|title)\s*:\s*/i, '').slice(0, 120),
        district: district?.replace(/^[^:]+:\s*/, '').slice(0, 100) ?? '',
        notes: lines.slice(1).filter((line) => line !== district).join('\n').slice(0, 1800),
        total: ''
      });
      setEditing(true);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function save(change: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await change();
    } catch (err) {
      setError(err instanceof TypeError ? 'Inserisci un link HTTPS valido.' : 'Salvataggio non riuscito. Controlla il link, la rete e i permessi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mb-4 border-b border-white/10 py-2 text-[#eaf0f6]">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Gestisci alloggi</summary>
      <div className="grid gap-3 pb-3">
        <label className="grid gap-1 text-sm">Link Airbnb o Enko Stay
          <input type="url" className={field} value={url} onChange={(event) => { setUrl(event.target.value); setEditing(false); }} />
        </label>
        <label className="grid gap-1 text-sm">Testo dell’annuncio
          <textarea className={field} rows={3} value={source} maxLength={12000} onChange={(event) => { setSource(event.target.value); setEditing(false); }} />
        </label>
        {!editing && <button className={action} type="button" disabled={busy || !url.trim()} onClick={prepare}>Prepara annuncio</button>}
        {editing && (
          <form className="grid gap-3" onSubmit={(event) => {
            event.preventDefault();
            const total = Number(draft.total.replace(',', '.'));
            if (!draft.name.trim() || !draft.district.trim() || !Number.isFinite(total) || total <= 0 || total > 20000) {
              setError('Controlla nome, quartiere e totale per le 17 notti.');
              return;
            }
            void save(async () => {
              await addListing({ url, name: draft.name.trim(), district: draft.district.trim(), notes: draft.notes.trim(), total });
              setEditing(false);
              setUrl('');
              setSource('');
            });
          }}>
            <label className="grid gap-1 text-sm">Nome
              <input className={field} value={draft.name} required maxLength={120} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Quartiere o zona
              <input className={field} value={draft.district} required maxLength={100} onChange={(event) => setDraft({ ...draft, district: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Dettagli da condividere
              <textarea className={field} rows={3} value={draft.notes} maxLength={1800} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Totale in euro, 2–19 marzo 2027
              <input className={field} inputMode="decimal" value={draft.total} required onChange={(event) => setDraft({ ...draft, total: event.target.value })} />
            </label>
            <button type="submit" className={action} disabled={busy}>{busy ? 'Salvataggio…' : 'Aggiungi al confronto'}</button>
          </form>
        )}
        {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
        <ul className="divide-y divide-white/10">
          {all.filter((acc) => acc.status !== 'removed').map((acc) => (
            <li key={acc.id} className="py-2">
              <p className="text-sm font-semibold">{acc.name}</p>
              {acc.imported && (
                <button type="button" className={action} disabled={busy} onClick={() =>
                  setCoverEdit({ id: acc.id, url: acc.coverUrl ?? '' })
                }>Foto di copertina</button>
              )}
              {coverEdit?.id === acc.id && (
                <div className="mt-2">
                  <label className="grid gap-1 text-sm">Link HTTPS diretto a una foto autorizzata
                    <input type="url" className={field} value={coverEdit.url} maxLength={1000} onChange={(event) =>
                      setCoverEdit({ id: acc.id, url: event.target.value })
                    } />
                  </label>
                  <button type="button" className={action} disabled={busy} onClick={() => void save(async () => {
                    await setListingCover(acc.id, coverEdit.url);
                    setCoverEdit(null);
                  })}>Salva copertina</button>
                  <button type="button" className={action} disabled={busy} onClick={() => setCoverEdit(null)}>Annulla</button>
                </div>
              )}
              {removeId === acc.id ? (
                <div>
                  <p className="text-sm text-slate-300">Rimuovere l’alloggio dal confronto e dal preventivo?</p>
                  <button type="button" className={action} disabled={busy} onClick={() => void save(async () => {
                    await setListingStatus(acc.id, 'removed');
                    setRemoveId(null);
                  })}>Conferma rimozione</button>
                  <button type="button" className={action} disabled={busy} onClick={() => setRemoveId(null)}>Annulla</button>
                </div>
              ) : (
                <div className="flex flex-wrap">
                  <button type="button" className={action} disabled={busy} onClick={() => void save(() =>
                    setListingStatus(acc.id, acc.status === 'available' ? 'unavailable' : 'available')
                  )}>{acc.status === 'available' ? 'Segna indisponibile' : 'Rendi disponibile'}</button>
                  <button type="button" className={action} disabled={busy} onClick={() => setRemoveId(acc.id)}>Rimuovi</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
