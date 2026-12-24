import React, { useState } from 'react';
import { Check, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { ITINERARY_DAYS } from '../../data/tripData';
import { isSlot } from '../../types/expenses';
import type { TravelerSlotId } from '../../shared/travelerProfile';
import { removeBooking, upsertBooking, useBookings, type TripBooking } from '../../services/bookingsService';
import { useSwipeTabs } from '../../utils/useSwipeTabs';

const BOOKING_FILTERS = ['all', 'todo', 'booked'] as const;

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';
const HEADING_FONT: React.CSSProperties = { fontFamily: "'Outfit', system-ui, sans-serif" };
const FILL_STYLE: React.CSSProperties = { borderRadius: 12, background: 'var(--ms-fill, rgba(96,150,214,0.13))' };
const SLOTS: TravelerSlotId[] = ['t1', 't2', 't3', 't4'];

function shortDue(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

export const BookingsPanel: React.FC<{ focusId?:string|null; onFocused?:()=>void; onOpenDay?: (dayId: number) => void }> = ({ onOpenDay,focusId,onFocused }) => {
  const { user, travelers } = useAuth();
  const uid = user?.id ?? '';
  const mySlot: TravelerSlotId | null = user && isSlot(user.travelerId) ? user.travelerId : null;
  const { bookings, todoCount } = useBookings();

  const [filter, setFilter] = useState<'all' | 'todo' | 'booked'>('all');
  React.useEffect(()=>{
    if(!focusId)return;
    if(filter!=='all'){setFilter('all');return}
    const frame=requestAnimationFrame(()=>{
      const row=document.getElementById('reservation-'+focusId);
      row?.focus({preventScroll:true});
      row?.scrollIntoView({block:'center'});
      onFocused?.();
    });
    return ()=>cancelAnimationFrame(frame);
  },[filter,focusId,onFocused]);
  const [editing, setEditing] = useState<Partial<TripBooking> | null>(null);
  const { swipeProps, animClass, animKey } = useSwipeTabs(BOOKING_FILTERS, filter, setFilter, { disabled: !!editing });

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [tripDayId, setTripDayId] = useState<string>('');
  const [assigneeSlot, setAssigneeSlot] = useState<TravelerSlotId | null>(null);
  const [reference, setReference] = useState('');
  const [url, setUrl] = useState('');

  const shortNameOf = (s: TravelerSlotId) => {
    if (s === mySlot) return 'Tu';
    const raw = travelers.find((t) => t.id === s)?.name ?? s;
    return raw.trim().split(/\s+/)[0] || raw;
  };

  const openForm = (b?: TripBooking) => {
    setEditing(b ?? {});
    setTitle(b?.title ?? '');
    setDueDate(b?.dueDate ?? '');
    setTripDayId(b?.tripDayId != null ? String(b.tripDayId) : '');
    setAssigneeSlot(b?.assigneeSlot ?? mySlot);
    setReference(b?.reference ?? '');
    setUrl(b?.url ?? '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const id = editing?.id ?? `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const parsedDay = tripDayId !== '' ? Number(tripDayId) : null;
    await upsertBooking({
      id,
      title: title.trim(),
      dueDate: dueDate.trim(),
      tripDayId: parsedDay !== null && Number.isInteger(parsedDay) ? parsedDay : null,
      assigneeSlot,
      status: editing?.status ?? 'todo',
      reference: reference.trim(),
      url: url.trim(),
      createdBy: editing?.createdBy ?? (uid || 'local'),
      updatedAt: Date.now()
    });
    setEditing(null);
  };

  const toggleStatus = (b: TripBooking) => {
    void upsertBooking({
      ...b,
      status: b.status === 'booked' ? 'todo' : 'booked'
    });
  };

  const assignTo = (b: TripBooking, slot: TravelerSlotId) => {
    void upsertBooking({
      ...b,
      assigneeSlot: b.assigneeSlot === slot ? null : slot
    });
  };

  const visible = bookings.filter((b) => (filter === 'all' ? true : b.status === filter));

  return (
    <section
      {...swipeProps}
      className="space-y-4 pb-6 lg:rounded-xl lg:bg-[#101c29] lg:p-5"
      data-testid="bookings-panel"
    >
      {/* Intestazione compatta + filtro a tab piatte */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] text-[#97a5b9]">
          Biglietti, tour e moduli condivisi ({todoCount} da fare)
        </p>
        {!editing && (
          <button
            type="button"
            onClick={() => openForm()}
            style={{ borderRadius: 12, background: '#52d9e6' }}
            className={`alloggi-tap min-h-11 px-3.5 text-[#04242a] text-[13.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 ${FOCUS_RING}`}
            data-testid="booking-add-btn"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} /> Aggiungi
          </button>
        )}
      </div>

      <div className="ms-seg" role="tablist" aria-label="Filtra prenotazioni">
        {(
          [
            ['all', 'Tutte'],
            ['todo', `Da fare (${todoCount})`],
            ['booked', 'Prenotate']
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={FOCUS_RING}
          >
            {label}
          </button>
        ))}
      </div>

      {editing && (
        <form onSubmit={(e) => void handleSave(e)} className="py-2 space-y-3.5 border-b border-[rgba(234,240,246,0.11)] pb-5" data-testid="booking-form">
          <p className="text-[17px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
            {editing.id ? 'Modifica prenotazione' : 'Nuova prenotazione'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="bk-title" className="block text-[13px] text-[#97a5b9] mb-1.5">Cosa prenotare</label>
              <input
                id="bk-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Es. Ristorante su CatchTable, DMZ…"
                maxLength={100}
                autoFocus
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                data-testid="booking-title-input"
              />
            </div>

            <div>
              <label htmlFor="bk-date" className="block text-[13px] text-[#97a5b9] mb-1.5">Scadenza / apertura vendite</label>
              <input
                id="bk-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] outline-none ${FOCUS_RING}`}
              />
            </div>

            <div>
              <label htmlFor="bk-day" className="block text-[13px] text-[#97a5b9] mb-1.5">Giorno collegato</label>
              <select
                id="bk-day"
                value={tripDayId}
                onChange={(e) => setTripDayId(e.target.value)}
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] border-0 outline-none ${FOCUS_RING}`}
              >
                <option value="" className="bg-[#0a1119]">Nessun giorno specifico</option>
                {ITINERARY_DAYS.map((d) => (
                  <option key={d.id} value={d.id} className="bg-[#0a1119]">
                    G.{d.id + 1} ({d.dateStr.replace(' 2027', '')}) · {d.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-[13px] text-[#97a5b9] mb-1.5">Chi se ne occupa</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAssigneeSlot(null)}
                aria-pressed={assigneeSlot === null}
                style={assigneeSlot === null ? { borderRadius: 10, background: '#52d9e6' } : FILL_STYLE}
                className={`alloggi-tap min-h-10 px-3 text-[13px] font-semibold ${FOCUS_RING} ${
                  assigneeSlot === null ? 'text-[#04242a]' : 'text-[#eaf0f6]'
                }`}
              >
                Libero
              </button>
              {SLOTS.map((s) => {
                const active = assigneeSlot === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setAssigneeSlot(s)}
                    aria-pressed={active}
                    style={active ? { borderRadius: 10, background: '#52d9e6' } : FILL_STYLE}
                    className={`alloggi-tap min-h-10 px-3 text-[13px] font-semibold whitespace-nowrap ${FOCUS_RING} ${
                      active ? 'text-[#04242a]' : 'text-[#eaf0f6]'
                    }`}
                  >
                    {shortNameOf(s)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bk-ref" className="block text-[13px] text-[#97a5b9] mb-1.5">Nota o codice PNR</label>
              <input
                id="bk-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Es. codice conferma, orario…"
                maxLength={240}
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
              />
            </div>
            <div>
              <label htmlFor="bk-url" className="block text-[13px] text-[#97a5b9] mb-1.5">Link utile (opzionale)</label>
              <input
                id="bk-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                maxLength={400}
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!title.trim()}
              style={{ borderRadius: 12, background: '#52d9e6' }}
              className={`alloggi-tap min-h-11 px-5 disabled:opacity-40 text-[#04242a] text-[14px] font-semibold ${FOCUS_RING}`}
              data-testid="booking-save-btn"
            >
              Salva
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              style={FILL_STYLE}
              className={`alloggi-tap min-h-11 px-4 text-[14px] font-medium text-[#eaf0f6] ${FOCUS_RING}`}
            >
              Annulla
            </button>
          </div>
        </form>
      )}

      <div key={animKey} className={animClass}>
      {visible.length === 0 ? (
        <p className="text-[14px] text-[#97a5b9] py-3">Nessuna prenotazione in questo stato.</p>
      ) : (
        <div className="divide-y divide-[rgba(234,240,246,0.11)] border-b border-[rgba(234,240,246,0.11)]">
          {visible.map((b) => {
            const booked = b.status === 'booked';
            const linkedDay = b.tripDayId !== null ? ITINERARY_DAYS.find((d) => d.id === b.tripDayId) : null;
            return (
              <div key={b.id} tabIndex={-1} id={'reservation-'+b.id} className="py-4 space-y-2.5 focus:bg-[#152231] focus:rounded-xl focus:px-3"  data-testid="booking-row">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={booked}
                    onClick={() => toggleStatus(b)}
                    aria-label={`${b.title}: ${booked ? 'prenotato' : 'da prenotare'}`}
                    className={`mt-0.5 flex-none w-8 h-8 -ml-1 grid place-items-center ${FOCUS_RING}`}
                  >
                    <span
                      style={{
                        borderRadius: 7,
                        background: booked ? '#52d9e6' : 'transparent',
                        border: `1.5px solid ${booked ? '#52d9e6' : 'var(--ms-line-2)'}`
                      }}
                      className="w-[22px] h-[22px] grid place-items-center transition-colors"
                    >
                      {booked && <Check className="w-3.5 h-3.5 text-[#04242a]" strokeWidth={2.8} />}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-[16px] font-medium leading-snug ${
                          booked ? 'line-through text-[#97a5b9]' : 'text-[#eaf0f6]'
                        }`}
                        style={HEADING_FONT}
                      >
                        {b.title}
                      </span>

                      {b.dueDate && (
                        <span
                          className={`text-[12.5px] font-semibold tabular-nums whitespace-nowrap shrink-0 pt-0.5 ${
                            booked ? 'text-[#97a5b9]' : 'text-[#fbbf24]'
                          }`}
                        >
                          entro {shortDue(b.dueDate)}
                        </span>
                      )}
                    </div>

                    {b.reference && <p className="mt-1 text-[13.5px] text-[#97a5b9] leading-snug">{b.reference}</p>}

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
                      {linkedDay &&
                        (onOpenDay ? (
                          <button
                            type="button"
                            onClick={() => onOpenDay(linkedDay.id)}
                            className={`font-semibold text-[#52d9e6] whitespace-nowrap ${FOCUS_RING}`}
                          >
                            Giorno {linkedDay.id + 1} ({linkedDay.dateStr.replace(' 2027', '')})
                          </button>
                        ) : (
                          <span className="text-[#97a5b9] whitespace-nowrap">
                            Giorno {linkedDay.id + 1} ({linkedDay.dateStr.replace(' 2027', '')})
                          </span>
                        ))}

                      {b.url && (
                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`font-semibold text-[#52d9e6] inline-flex items-center gap-1 whitespace-nowrap ${FOCUS_RING}`}
                        >
                          Apri sito <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center shrink-0 -mr-2 -mt-1">
                    <button
                      type="button"
                      onClick={() => openForm(b)}
                      aria-label={`Modifica ${b.title}`}
                      className={`min-h-10 min-w-10 text-[#97a5b9] hover:text-white grid place-items-center ${FOCUS_RING}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeBooking(b.id)}
                      aria-label={`Elimina ${b.title}`}
                      className={`min-h-10 min-w-10 text-[#97a5b9] hover:text-[#fca5a5] grid place-items-center ${FOCUS_RING}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Assegnazione responsabile compatta su 1 riga col solo nome proprio */}
                <div className="pl-9 flex flex-wrap items-center gap-1.5">
                  {SLOTS.map((s) => {
                    const active = b.assigneeSlot === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => assignTo(b, s)}
                        aria-pressed={active}
                        style={{
                          borderRadius: 8,
                          background: active ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))'
                        }}
                        className={`alloggi-tap min-h-9 px-2.5 text-[12.5px] font-semibold whitespace-nowrap ${FOCUS_RING} ${
                          active ? 'text-[#04242a]' : 'text-[#eaf0f6]/80'
                        }`}
                      >
                        {shortNameOf(s)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>
    </section>
  );
};
