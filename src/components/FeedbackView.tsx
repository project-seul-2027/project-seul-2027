import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Lock,
  LockOpen,
  MessageCircle,
  Plus,
  Send,
  ThumbsUp,
  Trash2,
  X
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { isSlot } from '../types/expenses';
import { TRAVELER_SLOT_IDS, type TravelerSlotId } from '../shared/travelerProfile';
import {
  FEEDBACK_AREAS,
  IDEA_STATUS_META,
  VERDICT_OPTIONS,
  formatPollResponseLabel,
  summarizePoll,
  type FeedbackIdeaDoc,
  type FeedbackPollDoc,
  type IdeaStatus,
  type PollFormat
} from '../shared/feedback';
import {
  addIdeaComment,
  createFeedbackIdea,
  createFeedbackPoll,
  removeFeedbackItem,
  setFeedbackIdeaStatus,
  setFeedbackPollClosed,
  submitPollResponse,
  toggleIdeaUpvote,
  useFeedback
} from '../services/feedbackService';
import { useSwipeTabs } from '../utils/useSwipeTabs';
import './mobile/mobile.css';

type FeedbackTab = 'polls' | 'ideas';
const FEEDBACK_TABS: readonly FeedbackTab[] = ['polls', 'ideas'];

const HEADING_FONT: React.CSSProperties = { fontFamily: "'Outfit', system-ui, sans-serif" };
const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';
const FILL_STYLE: React.CSSProperties = { borderRadius: 12, background: 'var(--ms-fill, rgba(96,150,214,0.13))' };

const POLL_TEMPLATES: {
  label: string;
  question: string;
  area: string;
  format: PollFormat;
  options?: string[];
}[] = [
  {
    label: 'Utilità funzione',
    question: 'Quanto trovate utile questa funzione nell’uso reale?',
    area: 'Generale',
    format: 'verdict'
  },
  {
    label: 'Chiarezza UI/UX',
    question: 'Come valutate chiarezza e comodità di questa schermata da telefono?',
    area: 'UI/UX',
    format: 'rating'
  },
  {
    label: 'Scelta tra opzioni',
    question: 'Quale soluzione preferite per questa sezione?',
    area: 'UI/UX',
    format: 'choice',
    options: ['Versione attuale compatta', 'Vista più dettagliata']
  }
];

export const FeedbackView: React.FC = () => {
  const { user, travelers, group } = useAuth();
  const uid = user?.id ?? '';
  const mySlot: TravelerSlotId | null = user && isSlot(user.travelerId) ? user.travelerId : null;
  const isAdmin = mySlot === 't1';

  const { polls, ideas, unansweredCount, ready, error } = useFeedback(mySlot, uid);
  const [tab, setTab] = useState<FeedbackTab>('polls');

  // Form nuovo sondaggio (solo t1)
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollArea, setPollArea] = useState<string>('UI/UX');
  const [pollFormat, setPollFormat] = useState<PollFormat>('verdict');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [minLabel, setMinLabel] = useState('Da rivedere');
  const [maxLabel, setMaxLabel] = useState('Ottima');

  // Note per sondaggio (bozze locali prima del salvataggio)
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Form nuova idea (tutti)
  const [creatingIdea, setCreatingIdea] = useState(false);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaArea, setIdeaArea] = useState<string>('Generale');
  const [ideaBody, setIdeaBody] = useState('');

  // Discussione espansa sulle idee
  const [openIdeaId, setOpenIdeaId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const { swipeProps, animClass, animKey } = useSwipeTabs(FEEDBACK_TABS, tab, setTab, {
    disabled: creatingPoll || creatingIdea
  });

  const nameOfSlot = (slot: TravelerSlotId): string => {
    if (slot === mySlot) return 'Tu';
    const member = group.find((g) => g.travelerId === slot);
    if (member) return (member.firstName || member.displayName || slot).split(/\s+/)[0];
    const trav = travelers.find((t) => t.id === slot);
    return (trav?.name ?? slot).split(/\s+/)[0];
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !uid) return;
    setActionError(null);
    try {
      await createFeedbackPoll(
        {
          question: pollQuestion,
          area: pollArea,
          format: pollFormat,
          options: pollOptions,
          minLabel,
          maxLabel
        },
        uid
      );
      setPollQuestion('');
      setPollOptions(['', '']);
      setCreatingPoll(false);
    } catch (err) {
      setActionError((err as Error).message || 'Impossibile pubblicare il sondaggio.');
    }
  };

  const handleVote = async (poll: FeedbackPollDoc, value: string | number) => {
    if (!mySlot || !uid || poll.closed) return;
    setActionError(null);
    const existingNote = noteDrafts[poll.id] ?? poll.responses[mySlot]?.note ?? '';
    try {
      await submitPollResponse(poll, mySlot, uid, value, existingNote);
    } catch (err) {
      setActionError((err as Error).message || 'Impossibile salvare la risposta.');
    }
  };

  const handleSaveNote = async (poll: FeedbackPollDoc) => {
    if (!mySlot || !uid || poll.closed) return;
    const currentResp = poll.responses[mySlot];
    if (!currentResp) {
      setActionError('Scegli prima una risposta sopra, poi salva la nota.');
      return;
    }
    setActionError(null);
    try {
      await submitPollResponse(
        poll,
        mySlot,
        uid,
        currentResp.value,
        noteDrafts[poll.id] ?? currentResp.note
      );
      setNoteOpenId(null);
    } catch (err) {
      setActionError((err as Error).message || 'Impossibile salvare la nota.');
    }
  };

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mySlot || !uid) return;
    setActionError(null);
    try {
      await createFeedbackIdea({ title: ideaTitle, body: ideaBody, area: ideaArea }, uid, mySlot);
      setIdeaTitle('');
      setIdeaBody('');
      setCreatingIdea(false);
    } catch (err) {
      setActionError((err as Error).message || 'Impossibile inviare l’idea.');
    }
  };

  const handleSendComment = async (idea: FeedbackIdeaDoc) => {
    if (!mySlot || !uid) return;
    const text = (commentDrafts[idea.id] ?? '').trim();
    if (!text) return;
    setActionError(null);
    try {
      await addIdeaComment(idea, mySlot, uid, text);
      setCommentDrafts((prev) => ({ ...prev, [idea.id]: '' }));
    } catch (err) {
      setActionError((err as Error).message || 'Impossibile inviare il commento.');
    }
  };

  const openIdeasCount = ideas.filter((i) => i.status !== 'done').length;

  return (
    <div
      {...swipeProps}
      className="pb-8 selection:bg-[#52d9e6]/25 selection:text-white lg:max-w-4xl"
      data-testid="feedback-view"
    >
      {/* Sotto-schede piatte con swipe orizzontale */}
      <div className="ms-seg" role="tablist" aria-label="Sezioni feedback">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'polls'}
          onClick={() => setTab('polls')}
          className={`inline-flex items-center gap-1.5 ${FOCUS_RING}`}
          data-testid="feedback-tab-polls"
        >
          <span>Sondaggi</span>
          {unansweredCount > 0 ? (
            <span
              style={{ borderRadius: 999, background: '#52d9e6' }}
              className="px-1.5 py-0.2 text-[11.5px] font-bold text-[#04242a] tabular-nums"
            >
              {unansweredCount}
            </span>
          ) : (
            polls.length > 0 && (
              <span className="text-[12.5px] text-[#97a5b9] tabular-nums">{polls.length}</span>
            )
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ideas'}
          onClick={() => setTab('ideas')}
          className={`inline-flex items-center gap-1.5 ${FOCUS_RING}`}
          data-testid="feedback-tab-ideas"
        >
          <span>Idee</span>
          {openIdeasCount > 0 && (
            <span className="text-[12.5px] text-[#97a5b9] tabular-nums">{openIdeasCount}</span>
          )}
        </button>
      </div>

      {(error || actionError) && (
        <p
          role="alert"
          className="mt-3 pl-3 py-0.5 text-[13.5px] text-[#fca5a5]"
          style={{ borderLeft: '2px solid #f87171' }}
        >
          {actionError || error}
        </p>
      )}

      {/* ==================== TAB 1: SONDAGGI ==================== */}
      {tab === 'polls' && (
        <div key={animKey} className={`pt-4 space-y-4 ${animClass}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[14px] text-[#97a5b9] leading-snug">
              {isAdmin
                ? 'Invia domande rapide al gruppo: ricevono tutti una notifica.'
                : 'Rispondi in un tocco per aiutarci a migliorare funzioni e interfaccia.'}
            </p>
            {isAdmin && !creatingPoll && (
              <button
                type="button"
                onClick={() => setCreatingPoll(true)}
                style={{ borderRadius: 12, background: '#52d9e6' }}
                className={`alloggi-tap min-h-11 px-3.5 text-[13.5px] font-semibold text-[#04242a] inline-flex items-center gap-1.5 shrink-0 ${FOCUS_RING}`}
                data-testid="feedback-new-poll-btn"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} /> Nuovo
              </button>
            )}
          </div>

          {/* Compositore sondaggio (solo Partecipante 1) */}
          {isAdmin && creatingPoll && (
            <form
              onSubmit={(e) => void handleCreatePoll(e)}
              className="pt-2 pb-5 space-y-3.5 border-b border-[rgba(234,240,246,0.11)]"
              data-testid="feedback-poll-form"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
                  Nuovo sondaggio per il gruppo
                </span>
                <button
                  type="button"
                  onClick={() => setCreatingPoll(false)}
                  className={`min-h-10 min-w-10 grid place-items-center text-[#97a5b9] ${FOCUS_RING}`}
                  aria-label="Chiudi modulo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modelli rapidi */}
              <div className="flex gap-2 overflow-x-auto scrollbar-none pb-0.5">
                {POLL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setPollQuestion(tpl.question);
                      setPollArea(tpl.area);
                      setPollFormat(tpl.format);
                      if (tpl.options) setPollOptions([...tpl.options]);
                    }}
                    style={FILL_STYLE}
                    className={`min-h-9 px-3 text-[13px] font-medium text-[#eaf0f6] whitespace-nowrap shrink-0 ${FOCUS_RING}`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {/* Formato risposta */}
              <div>
                <span className="block text-[13px] text-[#97a5b9] mb-1.5">Tipo di risposta</span>
                <div style={FILL_STYLE} className="grid grid-cols-3 gap-1 p-1">
                  {(
                    [
                      ['verdict', 'Utile / Da rivedere'],
                      ['rating', 'Voto 1–5'],
                      ['choice', 'Scelta opzioni']
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPollFormat(id)}
                      aria-pressed={pollFormat === id}
                      style={{ borderRadius: 9 }}
                      className={`min-h-10 px-2 text-[12.5px] font-semibold transition-colors truncate ${FOCUS_RING} ${
                        pollFormat === id ? 'bg-[#52d9e6] text-[#04242a]' : 'text-[#eaf0f6]/80'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Area dell'app */}
              <div>
                <span className="block text-[13px] text-[#97a5b9] mb-1.5">Sezione riguardata</span>
                <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                  {FEEDBACK_AREAS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setPollArea(a)}
                      aria-pressed={pollArea === a}
                      style={{
                        borderRadius: 10,
                        background: pollArea === a ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))',
                        color: pollArea === a ? '#04242a' : '#eaf0f6'
                      }}
                      className={`min-h-9 px-3 text-[13px] font-medium whitespace-nowrap shrink-0 ${FOCUS_RING}`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              {/* Domanda */}
              <div>
                <label htmlFor="fb-poll-q" className="block text-[13px] text-[#97a5b9] mb-1.5">
                  Domanda
                </label>
                <input
                  id="fb-poll-q"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Es. Vi piace lo swipe tra le sottopagine?"
                  maxLength={160}
                  style={FILL_STYLE}
                  className={`w-full min-h-11 px-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                  data-testid="feedback-poll-question"
                />
              </div>

              {pollFormat === 'choice' && (
                <div className="space-y-2">
                  <span className="block text-[13px] text-[#97a5b9]">Opzioni (da 2 a 5)</span>
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) => prev.map((o, i) => (i === idx ? e.target.value : o)))
                        }
                        placeholder={`Opzione ${idx + 1}`}
                        maxLength={80}
                        style={FILL_STYLE}
                        className={`flex-1 min-h-11 px-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                          className="min-h-11 min-w-11 grid place-items-center text-[#97a5b9]"
                          aria-label={`Rimuovi opzione ${idx + 1}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className={`ms-link text-[13.5px] ${FOCUS_RING}`}
                    >
                      + Aggiungi opzione
                    </button>
                  )}
                </div>
              )}

              {pollFormat === 'rating' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="fb-min-lbl" className="block text-[12.5px] text-[#97a5b9] mb-1">
                      Etichetta voto 1
                    </label>
                    <input
                      id="fb-min-lbl"
                      value={minLabel}
                      onChange={(e) => setMinLabel(e.target.value)}
                      maxLength={40}
                      style={FILL_STYLE}
                      className={`w-full min-h-11 px-3 text-[15px] text-[#eaf0f6] outline-none ${FOCUS_RING}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="fb-max-lbl" className="block text-[12.5px] text-[#97a5b9] mb-1">
                      Etichetta voto 5
                    </label>
                    <input
                      id="fb-max-lbl"
                      value={maxLabel}
                      onChange={(e) => setMaxLabel(e.target.value)}
                      maxLength={40}
                      style={FILL_STYLE}
                      className={`w-full min-h-11 px-3 text-[15px] text-[#eaf0f6] outline-none ${FOCUS_RING}`}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCreatingPoll(false)}
                  className={`min-h-11 px-3 text-[14px] text-[#97a5b9] ${FOCUS_RING}`}
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={!pollQuestion.trim()}
                  style={{ borderRadius: 12, background: '#52d9e6' }}
                  className={`min-h-11 px-4 text-[14px] font-semibold text-[#04242a] disabled:opacity-40 inline-flex items-center gap-1.5 ${FOCUS_RING}`}
                  data-testid="feedback-poll-submit"
                >
                  <Send className="w-4 h-4" /> Invia e notifica
                </button>
              </div>
            </form>
          )}

          {!ready && <p className="text-[14px] text-[#97a5b9] py-4">Caricamento sondaggi…</p>}

          {ready && polls.length === 0 && !creatingPoll && (
            <div className="py-8 border-t border-[rgba(234,240,246,0.11)] text-center space-y-1.5">
              <p className="text-[16px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
                Nessun sondaggio pubblicato
              </p>
              <p className="text-[13.5px] text-[#97a5b9]">
                {isAdmin
                  ? 'Crea il primo sondaggio per chiedere un parere al gruppo.'
                  : 'Quando Alex pubblicherà un sondaggio sull’app lo troverai qui.'}
              </p>
            </div>
          )}

          <div className="divide-y divide-[rgba(234,240,246,0.11)] border-t border-[rgba(234,240,246,0.11)]">
            {polls.map((poll) => {
              const summary = summarizePoll(poll);
              const myResp = mySlot ? poll.responses[mySlot] : undefined;
              const noteOpen = noteOpenId === poll.id;
              const noteValue = noteDrafts[poll.id] ?? myResp?.note ?? '';
              const notesList = TRAVELER_SLOT_IDS.flatMap((s) => {
                const r = poll.responses[s];
                return r && r.note ? [{ slot: s, note: r.note, valLabel: formatPollResponseLabel(poll, r.value) }] : [];
              });

              return (
                <article key={poll.id} className="py-4 space-y-3" data-testid="feedback-poll-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap text-[12.5px]">
                        {poll.area && (
                          <span className="font-semibold text-[#a78bfa]">{poll.area}</span>
                        )}
                        {poll.closed ? (
                          <span className="text-[#97a5b9]">· Chiuso</span>
                        ) : !myResp ? (
                          <span className="font-semibold text-[#52d9e6]">· Da votare</span>
                        ) : (
                          <span className="text-[#97a5b9]">· Votato</span>
                        )}
                        <span className="text-[#97a5b9] tabular-nums">
                          · {summary.total}/4 risposte
                        </span>
                      </div>
                      <h3
                        className="mt-1 text-[18px] font-medium text-[#eaf0f6] leading-snug"
                        style={HEADING_FONT}
                      >
                        {poll.question}
                      </h3>
                    </div>

                    {summary.averageRating !== null && (
                      <div className="text-right shrink-0">
                        <span
                          className="block text-[22px] font-medium text-[#52d9e6] tabular-nums leading-none"
                          style={HEADING_FONT}
                        >
                          {String(summary.averageRating).replace('.', ',')}
                        </span>
                        <span className="text-[12px] text-[#97a5b9]">su 5</span>
                      </div>
                    )}
                  </div>

                  {/* Controlli formato 1: Verdetto rapido */}
                  {poll.format === 'verdict' && (
                    <div className="grid grid-cols-3 gap-2">
                      {VERDICT_OPTIONS.map((opt) => {
                        const selected = myResp?.value === opt.id;
                        const count = summary.counts[opt.id] ?? 0;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={poll.closed || !mySlot}
                            onClick={() => void handleVote(poll, opt.id)}
                            aria-pressed={selected}
                            style={{
                              borderRadius: 12,
                              background: selected ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))',
                              color: selected ? '#04242a' : '#eaf0f6'
                            }}
                            className={`alloggi-tap min-h-11 px-2.5 py-2 text-[13.5px] font-semibold flex flex-col items-center justify-center gap-0.5 disabled:opacity-60 ${FOCUS_RING}`}
                          >
                            <span className="whitespace-nowrap">{opt.label}</span>
                            <span
                              className={`text-[12px] tabular-nums ${
                                selected ? 'text-[#04242a]/80' : 'text-[#97a5b9]'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Controlli formato 2: Rating 1-5 */}
                  {poll.format === 'rating' && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-5 gap-2">
                        {[1, 2, 3, 4, 5].map((num) => {
                          const selected = myResp?.value === num;
                          const count = summary.counts[String(num)] ?? 0;
                          return (
                            <button
                              key={num}
                              type="button"
                              disabled={poll.closed || !mySlot}
                              onClick={() => void handleVote(poll, num)}
                              aria-pressed={selected}
                              style={{
                                borderRadius: 12,
                                background: selected ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))',
                                color: selected ? '#04242a' : '#eaf0f6'
                              }}
                              className={`alloggi-tap min-h-12 flex flex-col items-center justify-center tabular-nums disabled:opacity-60 ${FOCUS_RING}`}
                            >
                              <span className="text-[17px] font-semibold leading-none" style={HEADING_FONT}>
                                {num}
                              </span>
                              {count > 0 && (
                                <span
                                  className={`text-[11px] mt-0.5 ${
                                    selected ? 'text-[#04242a]/80 font-semibold' : 'text-[#97a5b9]'
                                  }`}
                                >
                                  {count}v
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[12.5px] text-[#97a5b9]">
                        <span>1 · {poll.minLabel}</span>
                        <span>5 · {poll.maxLabel}</span>
                      </div>
                    </div>
                  )}

                  {/* Controlli formato 3: Scelta opzioni */}
                  {poll.format === 'choice' && (
                    <div className="space-y-2">
                      {poll.options.map((opt, idx) => {
                        const key = String(idx);
                        const selected = myResp?.value === key;
                        const count = summary.counts[key] ?? 0;
                        const pct = summary.total > 0 ? Math.round((count / summary.total) * 100) : 0;
                        const voters = TRAVELER_SLOT_IDS.filter(
                          (s) => poll.responses[s]?.value === key
                        ).map(nameOfSlot);
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={poll.closed || !mySlot}
                            onClick={() => void handleVote(poll, key)}
                            aria-pressed={selected}
                            style={FILL_STYLE}
                            className={`relative w-full min-h-11 px-3.5 py-2.5 overflow-hidden text-left flex items-center justify-between gap-3 disabled:opacity-60 ${FOCUS_RING}`}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: `${pct}%`,
                                background: selected
                                  ? 'rgba(82, 217, 230, 0.28)'
                                  : 'rgba(234, 240, 246, 0.08)'
                              }}
                              className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-200"
                            />
                            <span className="relative z-10 min-w-0 flex items-center gap-2">
                              {selected && (
                                <Check className="w-4 h-4 text-[#52d9e6] shrink-0" strokeWidth={2.8} />
                              )}
                              <span
                                className={`text-[14.5px] ${
                                  selected ? 'font-semibold text-[#52d9e6]' : 'text-[#eaf0f6]'
                                }`}
                              >
                                {opt}
                              </span>
                            </span>
                            <span className="relative z-10 text-[12.5px] text-[#97a5b9] tabular-nums shrink-0">
                              {voters.length > 0 ? `${voters.join(', ')} · ${count}` : '0'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Chi ha risposto (per verdetto e voto 1-5) */}
                  {poll.format !== 'choice' && summary.total > 0 && (
                    <p className="text-[12.5px] text-[#97a5b9] leading-snug">
                      {TRAVELER_SLOT_IDS.filter((s) => poll.responses[s])
                        .map((s) => `${nameOfSlot(s)}: ${formatPollResponseLabel(poll, poll.responses[s]!.value)}`)
                        .join(' · ')}
                    </p>
                  )}

                  {/* Elenco note lasciate dai partecipanti */}
                  {notesList.length > 0 && (
                    <div
                      className="pl-3 space-y-1 text-[13.5px] text-[#c3cfdd]"
                      style={{ borderLeft: '2px solid rgba(234,240,246,0.18)' }}
                    >
                      {notesList.map((n) => (
                        <p key={n.slot} className="leading-snug">
                          <strong className="text-[#eaf0f6] font-semibold">{nameOfSlot(n.slot)}:</strong>{' '}
                          {n.note}
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Nota personale + controlli admin t1 */}
                  <div className="flex items-center justify-between gap-3 pt-0.5">
                    {!poll.closed && mySlot ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [poll.id]: prev[poll.id] ?? myResp?.note ?? ''
                          }));
                          setNoteOpenId(noteOpen ? null : poll.id);
                        }}
                        className={`ms-link text-[13.5px] inline-flex items-center gap-1.5 ${FOCUS_RING}`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {myResp?.note ? 'Modifica il tuo commento' : 'Aggiungi commento'}
                      </button>
                    ) : (
                      <span />
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-3 text-[13px]">
                        <button
                          type="button"
                          onClick={() => void setFeedbackPollClosed(poll.id, !poll.closed)}
                          className={`min-h-10 px-2 text-[#97a5b9] hover:text-[#eaf0f6] inline-flex items-center gap-1 ${FOCUS_RING}`}
                        >
                          {poll.closed ? (
                            <>
                              <LockOpen className="w-3.5 h-3.5" /> Riapri
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" /> Chiudi
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeFeedbackItem(poll.id)}
                          className={`min-h-10 px-2 text-[#fca5a5] inline-flex items-center gap-1 ${FOCUS_RING}`}
                          aria-label="Elimina sondaggio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {noteOpen && !poll.closed && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={noteValue}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [poll.id]: e.target.value }))
                        }
                        placeholder="Cosa cambieresti o perché? (facoltativo)"
                        maxLength={280}
                        style={FILL_STYLE}
                        className={`flex-1 min-h-11 px-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveNote(poll)}
                        style={{ borderRadius: 12, background: '#52d9e6' }}
                        className={`min-h-11 px-3.5 text-[13.5px] font-semibold text-[#04242a] shrink-0 ${FOCUS_RING}`}
                      >
                        Salva
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: IDEE E COMMENTI ==================== */}
      {tab === 'ideas' && (
        <div key={animKey} className={`pt-4 space-y-4 ${animClass}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[14px] text-[#97a5b9] leading-snug">
              Proponi nuove funzioni, modifiche grafiche o segnala cosa migliorare: Alex riceve subito una notifica.
            </p>
            {mySlot && !creatingIdea && (
              <button
                type="button"
                onClick={() => setCreatingIdea(true)}
                style={{ borderRadius: 12, background: '#52d9e6' }}
                className={`alloggi-tap min-h-11 px-3.5 text-[13.5px] font-semibold text-[#04242a] inline-flex items-center gap-1.5 shrink-0 ${FOCUS_RING}`}
                data-testid="feedback-new-idea-btn"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} /> Proponi
              </button>
            )}
          </div>

          {creatingIdea && (
            <form
              onSubmit={(e) => void handleCreateIdea(e)}
              className="pt-2 pb-5 space-y-3.5 border-b border-[rgba(234,240,246,0.11)]"
              data-testid="feedback-idea-form"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
                  Nuova idea o segnalazione
                </span>
                <button
                  type="button"
                  onClick={() => setCreatingIdea(false)}
                  className={`min-h-10 min-w-10 grid place-items-center text-[#97a5b9] ${FOCUS_RING}`}
                  aria-label="Chiudi modulo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                {FEEDBACK_AREAS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setIdeaArea(a)}
                    aria-pressed={ideaArea === a}
                    style={{
                      borderRadius: 10,
                      background: ideaArea === a ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))',
                      color: ideaArea === a ? '#04242a' : '#eaf0f6'
                    }}
                    className={`min-h-9 px-3 text-[13px] font-medium whitespace-nowrap shrink-0 ${FOCUS_RING}`}
                  >
                    {a}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="fb-idea-title" className="block text-[13px] text-[#97a5b9] mb-1.5">
                  Idea in breve
                </label>
                <input
                  id="fb-idea-title"
                  value={ideaTitle}
                  onChange={(e) => setIdeaTitle(e.target.value)}
                  placeholder="Es. Aggiungere filtro rapido ristoranti vicini"
                  maxLength={100}
                  style={FILL_STYLE}
                  className={`w-full min-h-11 px-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                  data-testid="feedback-idea-title"
                />
              </div>

              <div>
                <label htmlFor="fb-idea-body" className="block text-[13px] text-[#97a5b9] mb-1.5">
                  Dettagli (facoltativo)
                </label>
                <textarea
                  id="fb-idea-body"
                  rows={3}
                  value={ideaBody}
                  onChange={(e) => setIdeaBody(e.target.value)}
                  placeholder="Spiega come dovrebbe funzionare o dove l’hai notato…"
                  maxLength={500}
                  style={FILL_STYLE}
                  className={`w-full p-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none resize-none ${FOCUS_RING}`}
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCreatingIdea(false)}
                  className={`min-h-11 px-3 text-[14px] text-[#97a5b9] ${FOCUS_RING}`}
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={!ideaTitle.trim()}
                  style={{ borderRadius: 12, background: '#52d9e6' }}
                  className={`min-h-11 px-4 text-[14px] font-semibold text-[#04242a] disabled:opacity-40 inline-flex items-center gap-1.5 ${FOCUS_RING}`}
                  data-testid="feedback-idea-submit"
                >
                  <Send className="w-4 h-4" /> Invia idea
                </button>
              </div>
            </form>
          )}

          {ready && ideas.length === 0 && !creatingIdea && (
            <div className="py-8 border-t border-[rgba(234,240,246,0.11)] text-center space-y-1.5">
              <p className="text-[16px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>
                Nessuna idea ancora inviata
              </p>
              <p className="text-[13.5px] text-[#97a5b9]">
                Hai un suggerimento per l’app? Tocca “Proponi” qui sopra.
              </p>
            </div>
          )}

          <div className="divide-y divide-[rgba(234,240,246,0.11)] border-t border-[rgba(234,240,246,0.11)]">
            {ideas.map((idea) => {
              const statusMeta = IDEA_STATUS_META[idea.status];
              const upCount = Object.keys(idea.upvotes).length;
              const mineUp = mySlot ? idea.upvotes[mySlot] === true : false;
              const isOpen = openIdeaId === idea.id;
              const canDelete = isAdmin || idea.createdBy === uid;

              return (
                <article key={idea.id} className="py-4 space-y-2.5" data-testid="feedback-idea-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap text-[12.5px]">
                        <span className="font-semibold" style={{ color: statusMeta.color }}>
                          {statusMeta.label}
                        </span>
                        {idea.area && <span className="text-[#a78bfa]">· {idea.area}</span>}
                        <span className="text-[#97a5b9]">· da {nameOfSlot(idea.createdBySlot)}</span>
                      </div>
                      <h3
                        className="mt-1 text-[17.5px] font-medium text-[#eaf0f6] leading-snug"
                        style={HEADING_FONT}
                      >
                        {idea.title}
                      </h3>
                      {idea.body && (
                        <p className="mt-1 text-[14px] text-[#c3cfdd] leading-relaxed">{idea.body}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!mySlot}
                      onClick={() => mySlot && void toggleIdeaUpvote(idea, mySlot)}
                      aria-pressed={mineUp}
                      style={{
                        borderRadius: 10,
                        background: mineUp ? '#52d9e6' : 'var(--ms-fill, rgba(96,150,214,0.13))',
                        color: mineUp ? '#04242a' : '#eaf0f6'
                      }}
                      className={`alloggi-tap min-h-10 px-3 text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 tabular-nums ${FOCUS_RING}`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{upCount}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenIdeaId(isOpen ? null : idea.id)}
                      aria-expanded={isOpen}
                      className={`min-h-10 text-[13.5px] font-semibold text-[#52d9e6] inline-flex items-center gap-1.5 ${FOCUS_RING}`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>
                        {idea.comments.length > 0
                          ? `Commenti (${idea.comments.length})`
                          : 'Rispondi o commenta'}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void removeFeedbackItem(idea.id)}
                        className={`min-h-10 px-2 text-[#fca5a5] inline-flex items-center gap-1 text-[13px] ${FOCUS_RING}`}
                        aria-label="Elimina idea"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                      isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="pt-2 space-y-3">
                        {/* Controllo stato riservato a Partecipante 1 */}
                        {isAdmin && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[12.5px] text-[#97a5b9] mr-1">Stato:</span>
                            {(['open', 'planned', 'done'] as IdeaStatus[]).map((st) => {
                              const active = idea.status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => void setFeedbackIdeaStatus(idea.id, st)}
                                  aria-pressed={active}
                                  style={{
                                    borderRadius: 9,
                                    background: active
                                      ? '#52d9e6'
                                      : 'var(--ms-fill, rgba(96,150,214,0.13))',
                                    color: active ? '#04242a' : '#eaf0f6'
                                  }}
                                  className={`min-h-9 px-2.5 text-[12.5px] font-semibold ${FOCUS_RING}`}
                                >
                                  {IDEA_STATUS_META[st].label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {idea.comments.length > 0 && (
                          <div
                            className="pl-3 space-y-2 text-[13.5px]"
                            style={{ borderLeft: '2px solid rgba(234,240,246,0.18)' }}
                          >
                            {idea.comments.map((c) => (
                              <p key={c.id} className="text-[#c3cfdd] leading-snug">
                                <strong className="text-[#eaf0f6] font-semibold">
                                  {nameOfSlot(c.slot)}:
                                </strong>{' '}
                                {c.text}
                              </p>
                            ))}
                          </div>
                        )}

                        {mySlot && idea.comments.length < 20 && (
                          <div className="flex items-center gap-2">
                            <input
                              value={commentDrafts[idea.id] ?? ''}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({ ...prev, [idea.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSendComment(idea);
                                }
                              }}
                              placeholder="Scrivi un commento…"
                              maxLength={280}
                              style={FILL_STYLE}
                              className={`flex-1 min-h-11 px-3.5 text-[16px] text-[#eaf0f6] placeholder:text-[#97a5b9]/60 outline-none ${FOCUS_RING}`}
                            />
                            <button
                              type="button"
                              onClick={() => void handleSendComment(idea)}
                              disabled={!(commentDrafts[idea.id] ?? '').trim()}
                              style={{ borderRadius: 12, background: '#52d9e6' }}
                              className={`min-h-11 px-3.5 text-[13.5px] font-semibold text-[#04242a] disabled:opacity-40 shrink-0 ${FOCUS_RING}`}
                            >
                              Invia
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default FeedbackView;
