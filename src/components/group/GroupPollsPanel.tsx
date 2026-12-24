import React, { useState } from 'react';
import { Check, Lock, LockOpen, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { isSlot } from '../../types/expenses';
import type { TravelerSlotId } from '../../shared/travelerProfile';
import { createPoll, deletePoll, togglePollClosed, usePolls, votePoll } from '../../services/pollsService';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';
const HEADING_FONT: React.CSSProperties = { fontFamily: "'Outfit', system-ui, sans-serif" };
const FILL_STYLE: React.CSSProperties = { borderRadius: 12, background: 'var(--ms-fill, rgba(96,150,214,0.13))' };

const QUICK_POLL_TEMPLATES: { label: string; question: string; options: string[] }[] = [
  { label: 'Cena stasera', question: 'Cena stasera: cosa vi va?', options: ['Korean BBQ', 'Mercato / Street food', 'Ramen o zuppa calda'] },
  { label: 'Orario uscita', question: 'A che ora ci troviamo pronti?', options: ['Tra 30 minuti', 'Alle 19:30', 'Alle 20:30'] },
  { label: 'Piano pioggia', question: 'Piove: come cambiamo programma?', options: ['COEX / centro coperto', 'Museo o caffè', 'Restiamo sul piano'] }
];

export const GroupPollsPanel: React.FC = () => {
  const { user, travelers } = useAuth();
  const uid = user?.id ?? '';
  const mySlot: TravelerSlotId | null = user && isSlot(user.travelerId) ? user.travelerId : null;
  const { polls } = usePolls(mySlot);

  const [creating, setCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);

  const firstNameOf = (s: TravelerSlotId) => {
    if (s === mySlot) return 'Tu';
    const raw = travelers.find((t) => t.id === s)?.name ?? s;
    return raw.trim().split(/\s+/)[0] || raw;
  };

  const applyTemplate = (tpl: (typeof QUICK_POLL_TEMPLATES)[number]) => {
    setQuestion(tpl.question);
    setOptions([...tpl.options]);
  };

  const updateOption = (idx: number, val: string) => {
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  };

  const addOptionField = () => {
    if (options.length < 4) setOptions((prev) => [...prev, '']);
  };

  const submitPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mySlot || !uid) return;
    const validOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || validOpts.length < 2) return;
    await createPoll(question, validOpts, uid, mySlot);
    setQuestion('');
    setOptions(['', '']);
    setCreating(false);
  };

  const validCount = options.map((o) => o.trim()).filter(Boolean).length;

  return (
    <section
      className="border-t border-[rgba(234,240,246,0.11)] pt-5 lg:border-0 lg:rounded-xl lg:bg-[#101c29] lg:p-5 space-y-4"
      data-testid="group-polls-panel"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[20px] lg:text-base font-medium lg:font-semibold text-[#eaf0f6]" style={HEADING_FONT}>
            Sondaggi rapidi
          </h3>
          <p className="mt-0.5 text-[13.5px] lg:text-xs text-[#97a5b9]">Per decidere al volo tra noi quattro.</p>
        </div>
        {mySlot && !creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            style={FILL_STYLE}
            className={`alloggi-tap min-h-11 px-3.5 text-[13.5px] font-semibold text-[#52d9e6] inline-flex items-center gap-1.5 shrink-0 ${FOCUS_RING}`}
            data-testid="poll-new-btn"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} /> Nuovo
          </button>
        )}
      </div>

      {creating && (
        <form onSubmit={(e) => void submitPoll(e)} className="space-y-3 pt-1" data-testid="poll-form">
          <div className="flex flex-wrap gap-2">
            {QUICK_POLL_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => applyTemplate(tpl)}
                style={FILL_STYLE}
                className={`alloggi-tap min-h-10 px-3 text-[13px] font-medium text-[#eaf0f6] ${FOCUS_RING}`}
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="poll-question" className="block text-[13px] text-[#97a5b9] mb-1.5">Domanda</label>
            <input
              id="poll-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Es. Cena stasera: BBQ o Ramen?"
              maxLength={120}
              autoFocus
              style={FILL_STYLE}
              className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
              data-testid="poll-question-input"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-[13px] text-[#97a5b9]">Opzioni (da 2 a 4)</span>
            {options.map((opt, idx) => (
              <input
                key={idx}
                value={opt}
                onChange={(e) => updateOption(idx, valFrom(e))}
                placeholder={`Opzione ${idx + 1}`}
                maxLength={80}
                style={FILL_STYLE}
                className={`w-full min-h-11 px-3.5 text-[15px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                data-testid={`poll-opt-input-${idx}`}
              />
            ))}
            {options.length < 4 && (
              <button
                type="button"
                onClick={addOptionField}
                className={`ms-link !py-1 !text-[13.5px] inline-flex items-center gap-1 ${FOCUS_RING}`}
              >
                <Plus className="w-3.5 h-3.5" /> Aggiungi opzione
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!question.trim() || validCount < 2}
              style={{ borderRadius: 12, background: '#52d9e6' }}
              className={`alloggi-tap min-h-11 px-4 disabled:opacity-40 text-[#04242a] text-[14px] font-semibold ${FOCUS_RING}`}
              data-testid="poll-submit-btn"
            >
              Pubblica
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              style={FILL_STYLE}
              className={`alloggi-tap min-h-11 px-4 text-[14px] font-medium text-[#eaf0f6] ${FOCUS_RING}`}
            >
              Annulla
            </button>
          </div>
        </form>
      )}

      {polls.length === 0 && !creating ? (
        <p className="text-[14px] text-[#97a5b9]">Nessun sondaggio aperto al momento.</p>
      ) : (
        <div className="divide-y divide-[rgba(234,240,246,0.11)]">
          {polls.map((poll) => {
            const totalVotes = Object.keys(poll.votes).length;
            const myVote = mySlot ? poll.votes[mySlot] : undefined;
            return (
              <div key={poll.id} className="py-4 first:pt-1 space-y-3" data-testid="poll-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[16px] font-medium text-[#eaf0f6] leading-snug" style={HEADING_FONT}>
                      {poll.question}
                      {poll.closed && <span className="ml-2 text-[12px] font-semibold text-[#97a5b9]">· chiuso</span>}
                    </p>
                    <p className="mt-0.5 text-[13px] text-[#97a5b9] tabular-nums">
                      Da {firstNameOf(poll.createdBySlot)} · {totalVotes}/4 voti
                    </p>
                  </div>
                  <div className="flex items-center shrink-0 -mr-2">
                    <button
                      type="button"
                      onClick={() => void togglePollClosed(poll.id)}
                      aria-label={poll.closed ? 'Riapri sondaggio' : 'Chiudi sondaggio'}
                      className={`min-h-11 min-w-11 text-[#97a5b9] hover:text-white grid place-items-center ${FOCUS_RING}`}
                    >
                      {poll.closed ? <LockOpen className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    </button>
                    {(poll.createdBy === uid || poll.closed) && (
                      <button
                        type="button"
                        onClick={() => void deletePoll(poll.id)}
                        aria-label="Elimina sondaggio"
                        className={`min-h-11 min-w-11 text-[#97a5b9] hover:text-[#fca5a5] grid place-items-center ${FOCUS_RING}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const voters = (['t1', 't2', 't3', 't4'] as TravelerSlotId[]).filter((s) => poll.votes[s] === opt.id);
                    const pct = totalVotes > 0 ? Math.round((voters.length / totalVotes) * 100) : 0;
                    const picked = myVote === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!mySlot || poll.closed}
                        onClick={() => mySlot && void votePoll(poll.id, mySlot, opt.id)}
                        aria-pressed={picked}
                        style={FILL_STYLE}
                        className={`alloggi-tap relative w-full min-h-12 px-3.5 py-2.5 text-left overflow-hidden disabled:cursor-default ${FOCUS_RING}`}
                        data-testid={`poll-vote-${opt.id}`}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: `${pct}%`,
                            background: picked ? 'rgba(82, 217, 230, 0.22)' : 'rgba(234, 240, 246, 0.07)'
                          }}
                          className="absolute inset-y-0 left-0 transition-[width] duration-200"
                        />
                        <span className="relative flex items-center justify-between gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2 text-[14.5px] font-medium text-[#eaf0f6]">
                              {picked && <Check className="w-4 h-4 text-[#52d9e6] shrink-0" strokeWidth={2.75} />}
                              <span className={picked ? 'font-semibold text-[#52d9e6]' : ''}>{opt.text}</span>
                            </span>
                            {voters.length > 0 && (
                              <span className="block text-[12px] text-[#97a5b9] mt-0.5">
                                {voters.map(firstNameOf).join(', ')}
                              </span>
                            )}
                          </span>
                          <span className="text-[13.5px] font-semibold tabular-nums text-[#eaf0f6] shrink-0">{voters.length}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

function valFrom(e: React.ChangeEvent<HTMLInputElement>): string {
  return e.target.value;
}
