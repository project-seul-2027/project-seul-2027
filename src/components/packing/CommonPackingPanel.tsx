import React, { useState } from 'react';
import { Check, PackageCheck, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { isSlot } from '../../types/expenses';
import { PACKING_CATEGORIES, type PackingCategory } from '../../types/packing';
import type { TravelerSlotId } from '../../shared/travelerProfile';
import { LEAVER_SLOT } from '../../shared/tripPresence';
import {
  removeCommonItem,
  restoreRecommendedCommonItems,
  upsertCommonItem,
  useCommonPacking
} from '../../services/commonPackingService';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';
const SLOTS: TravelerSlotId[] = ['t1', 't2', 't3', 't4'];

export const CommonPackingPanel: React.FC = () => {
  const { user, travelers } = useAuth();
  const mySlot: TravelerSlotId | null = user && isSlot(user.travelerId) ? user.travelerId : null;
  const { items, unassignedCount, packedCount } = useCommonPacking();

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PackingCategory>('electronics');
  const [carrierSlot, setCarrierSlot] = useState<TravelerSlotId | null>(mySlot);
  const [note, setNote] = useState('');

  const nameOf = (s: TravelerSlotId) => {
    if (s === mySlot) return 'Tu';
    const raw = travelers.find((t) => t.id === s)?.name ?? s;
    return raw.trim().split(/\s+/)[0] || raw;
  };
  const fullNameOf = (s: TravelerSlotId) => travelers.find((t) => t.id === s)?.name ?? s;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await upsertCommonItem({
      id: `cm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      category,
      carrierSlot,
      packed: false,
      note: note.trim(),
      updatedAt: Date.now()
    });
    setTitle('');
    setNote('');
    setAdding(false);
  };

  const assignedCount = items.length - unassignedCount;

  return (
    <div className="space-y-4" data-testid="common-packing-panel">
      <section
        className="max-lg:pt-2 lg:rounded-xl lg:bg-[#101c29] lg:p-5 space-y-3"
        data-keep-style
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[19px] lg:text-base font-medium lg:font-semibold text-[#eaf0f6]">
              Oggetti in comune
            </h3>
            <p className="mt-0.5 text-[13.5px] text-[#97a5b9] leading-snug">
              Uno per il gruppo: assegnate chi lo mette in valigia.
            </p>
          </div>
          {!adding && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              data-keep-style
              style={{ borderRadius: 12 }}
              className={`min-h-11 px-3.5 bg-[#52d9e6] hover:bg-[#6ae2ee] text-[#04242a] text-[14px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${FOCUS_RING}`}
              data-testid="common-add-btn"
            >
              <Plus className="w-4 h-4" strokeWidth={2.4} /> Aggiungi
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[rgba(234,240,246,0.11)]">
          <div className="flex items-baseline gap-5">
            <div>
              <span className="text-[12.5px] text-[#97a5b9] block">Assegnati</span>
              <span className="text-[20px] font-medium font-display tabular-nums text-[#eaf0f6]">
                {assignedCount}/{items.length}
              </span>
            </div>
            <div>
              <span className="text-[12.5px] text-[#97a5b9] block">In valigia</span>
              <span className="text-[20px] font-medium font-display tabular-nums text-[#52d9e6]">
                {packedCount}/{items.length}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void restoreRecommendedCommonItems()}
            data-keep-style
            style={{ borderRadius: 10, background: 'var(--ms-fill)' }}
            className={`min-h-10 px-3 text-[13px] font-medium text-[#eaf0f6] inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING}`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#52d9e6]" /> Ripristina consigliati
          </button>
        </div>
      </section>

      {adding && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="max-lg:border-t max-lg:border-[rgba(234,240,246,0.11)] max-lg:pt-4 lg:rounded-xl lg:bg-[#101c29] lg:p-5 space-y-3"
          data-keep-style
          data-testid="common-add-form"
        >
          <div className="font-display text-[16px] font-medium text-[#eaf0f6]">Nuovo oggetto in comune</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cm-title" className="block text-[13px] text-[#97a5b9] mb-1">Oggetto</label>
              <input
                id="cm-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Es. Adattatore HDMI, carte da gioco…"
                maxLength={100}
                autoFocus
                data-keep-style
                style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                className="w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9] focus:outline-none focus:ring-1 focus:ring-[#52d9e6]"
                data-testid="common-title-input"
              />
            </div>
            <div>
              <label htmlFor="cm-cat" className="block text-[13px] text-[#97a5b9] mb-1">Categoria</label>
              <select
                id="cm-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as PackingCategory)}
                data-keep-style
                style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
                className="w-full min-h-11 px-3 text-[14px] text-[#eaf0f6] focus:outline-none focus:ring-1 focus:ring-[#52d9e6]"
              >
                {PACKING_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#0a1119] text-[#eaf0f6]">{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-[13px] text-[#97a5b9] mb-1.5">Chi lo porta</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCarrierSlot(null)}
                aria-pressed={carrierSlot === null}
                data-keep-style
                style={{
                  borderRadius: 10,
                  background: carrierSlot === null ? '#52d9e6' : 'var(--ms-fill)',
                  color: carrierSlot === null ? '#04242a' : '#eaf0f6'
                }}
                className={`min-h-9 px-3 text-[13px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING}`}
              >
                Da decidere
              </button>
              {SLOTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setCarrierSlot(s)}
                  aria-pressed={carrierSlot === s}
                  data-keep-style
                  style={{
                    borderRadius: 10,
                    background: carrierSlot === s ? '#52d9e6' : 'var(--ms-fill)',
                    color: carrierSlot === s ? '#04242a' : '#eaf0f6'
                  }}
                  className={`min-h-9 px-3 text-[13px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING}`}
                >
                  {nameOf(s)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="cm-note" className="block text-[13px] text-[#97a5b9] mb-1">Nota (facoltativa)</label>
            <input
              id="cm-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. metterlo in stiva o nello zaino"
              maxLength={240}
              data-keep-style
              style={{ borderRadius: 12, background: 'var(--ms-fill)' }}
              className="w-full min-h-11 px-3.5 text-[14px] text-[#eaf0f6] placeholder:text-[#97a5b9] focus:outline-none focus:ring-1 focus:ring-[#52d9e6]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={!title.trim()}
              data-keep-style
              style={{ borderRadius: 12 }}
              className={`min-h-11 px-5 bg-[#52d9e6] hover:bg-[#6ae2ee] disabled:opacity-40 text-[#04242a] text-[14px] font-semibold transition-colors ${FOCUS_RING}`}
              data-testid="common-save-btn"
            >
              Salva oggetto
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              data-keep-style
              className={`min-h-11 px-3 text-[14px] font-medium text-[#97a5b9] hover:text-white transition-colors ${FOCUS_RING}`}
            >
              Annulla
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="max-lg:border-t max-lg:border-[rgba(234,240,246,0.11)] max-lg:py-6 lg:rounded-xl lg:bg-[#101c29] lg:p-6 text-center space-y-2" data-keep-style>
          <PackageCheck className="w-6 h-6 text-[#97a5b9] mx-auto" />
          <p className="text-[15px] font-medium text-[#eaf0f6]">Nessun oggetto in comune</p>
          <p className="text-[13.5px] text-[#97a5b9]">Aggiungi un oggetto o ripristina la lista consigliata per l’appartamento.</p>
        </div>
      ) : (
        <div className="lg:rounded-xl lg:bg-[#101c29] lg:px-4 divide-y divide-[rgba(234,240,246,0.11)] max-lg:border-t max-lg:border-[rgba(234,240,246,0.11)]" data-keep-style>
          {items.map((item) => {
            const catLabel = PACKING_CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category;
            const leaverAssigned = item.carrierSlot === LEAVER_SLOT;
            return (
              <div key={item.id} className="py-3.5 flex items-start gap-3" data-testid="common-item-row">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={item.packed}
                  onClick={() => void upsertCommonItem({ ...item, packed: !item.packed })}
                  aria-label={`${item.title}: ${item.packed ? 'in valigia, tocca per togliere' : 'non ancora in valigia'}`}
                  data-keep-style
                  className={`mt-0.5 flex h-11 w-9 shrink-0 items-start pt-0.5 justify-start ${FOCUS_RING}`}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 7,
                      display: 'grid',
                      placeItems: 'center',
                      background: item.packed ? '#52d9e6' : 'transparent',
                      border: item.packed ? '1.5px solid #52d9e6' : '1.5px solid rgba(234, 240, 246, 0.24)',
                      color: item.packed ? '#04242a' : 'transparent'
                    }}
                  >
                    <Check className="w-3.5 h-3.5" strokeWidth={2.75} />
                  </span>
                </button>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-[15.5px] font-medium leading-snug ${item.packed ? 'line-through text-[#97a5b9]' : 'text-[#eaf0f6]'}`}>
                      {item.title}
                    </span>
                    <span className="text-[12.5px] text-[#97a5b9] shrink-0">{catLabel.split(' ')[0]}</span>
                  </div>

                  {item.note && <p className="text-[13.5px] text-[#97a5b9] leading-snug">{item.note}</p>}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {item.carrierSlot === null && (
                      <span className="text-[12.5px] font-medium text-[#fbbf24] mr-1">
                        Da assegnare
                      </span>
                    )}
                    {SLOTS.map((s) => {
                      const active = item.carrierSlot === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void upsertCommonItem({ ...item, carrierSlot: active ? null : s })}
                          aria-pressed={active}
                          data-keep-style
                          style={{
                            borderRadius: 8,
                            background: active ? '#52d9e6' : 'var(--ms-fill)',
                            color: active ? '#04242a' : '#97a5b9'
                          }}
                          className={`min-h-8 px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING} ${
                            active ? 'font-semibold' : 'hover:text-[#eaf0f6]'
                          }`}
                        >
                          {nameOf(s)}
                        </button>
                      );
                    })}
                  </div>

                  {leaverAssigned && (
                    <p
                      className="text-[12.5px] text-[#fbbf24] leading-snug pl-2.5 py-0.5 mt-1"
                      style={{ borderLeft: '2px solid #fbbf24' }}
                    >
                      {fullNameOf(LEAVER_SLOT)} riparte il 10 marzo: se serve fino al 19, meglio lasciarlo in casa o assegnarlo a chi resta.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void removeCommonItem(item.id)}
                  aria-label={`Elimina ${item.title}`}
                  data-keep-style
                  className={`min-h-11 min-w-10 rounded-lg text-[#97a5b9] hover:text-[#fca5a5] flex items-center justify-center shrink-0 transition-colors ${FOCUS_RING}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
