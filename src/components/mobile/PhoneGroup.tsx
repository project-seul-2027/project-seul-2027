import React, { useState } from 'react';
import {
  Home, Radio, LifeBuoy, MapPin, Navigation, Map as MapIcon, Flag, Plus, Trash2, Check, X, CircleAlert, Loader2,
  Phone, MessageCircle, UserPlus, ChevronRight
} from 'lucide-react';
import type { useAuth } from '../../auth/AuthContext';
import type { GroupMember } from '../../shared/travelerProfile';
import { CHECKLIST_ITEMS, countDone } from '../../shared/tripChecklist';
import { ACCOMMODATIONS } from '../../data/tripData';
import { ANSWER_LABEL, seoulClock, untilMorning, type Meetup, type MeetupAnswer } from '../../shared/groupLive';
import { formatCountdown } from '../../utils/tripClock';
import {
  answer, clearLost, dismissNotice, markHome, markOut, removeMeetup, reportLost, setSharingAllowed, stopSharing
} from '../group/groupLiveStore';
import { MeetupSheet, shareModeText, useGroupLiveModel, type StatusKind } from '../group/GroupLive';
import { GroupPollsPanel } from '../group/GroupPollsPanel';
import { BookingsPanel } from '../group/BookingsPanel';
import { usePolls } from '../../services/pollsService';
import { useBookings } from '../../services/bookingsService';
import type { useGroupChecklists } from '../useGroupChecklists';
import { useSwipeTabs } from '../../utils/useSwipeTabs';
import './mobile.css';

type Travelers = ReturnType<typeof useAuth>['travelers'];
type Checklists = ReturnType<typeof useGroupChecklists>['all'];
type Model = ReturnType<typeof useGroupLiveModel>;
type PhoneTab = 'now' | 'bookings' | 'people' | 'prep';

interface Props {
  meId: string | undefined;
  group: GroupMember[];
  travelers: Travelers;
  checklists: Checklists;
  checklistError: string | null;
  onToggleCheck: (key: (typeof CHECKLIST_ITEMS)[number]['key']) => void;
  onOpenMember: (id: string) => void;
  onRoute?: (placeId: string) => void;
  onShowMap?: () => void;
}

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52d9e6]';
const HEADING_FONT: React.CSSProperties = { fontFamily: "'Outfit', system-ui, sans-serif" };
const FILL_STYLE: React.CSSProperties = { borderRadius: 12, background: 'var(--ms-fill)' };
const ACCENT_STYLE: React.CSSProperties = { borderRadius: 12, background: '#52d9e6' };

const DOT: Record<StatusKind, string> = {
  lost: '#f87171',
  home: '#52d9e6',
  live: '#52d9e6',
  stale: '#97a5b9',
  out: '#97a5b9',
  none: '#334155'
};

const TEXT: Record<StatusKind, string> = {
  lost: 'text-[#fca5a5] font-semibold',
  home: 'text-[#52d9e6]',
  live: 'text-[#eaf0f6]',
  stale: 'text-[#97a5b9]',
  out: 'text-[#c3cfdd]',
  none: 'text-[#97a5b9]'
};

const firstNameOf = (raw: string) => raw.trim().split(/\s+/)[0] || raw;

const Person: React.FC<{ name: string; url?: string; size?: number; dot?: StatusKind }> = ({
  name,
  url,
  size = 40,
  dot
}) => (
  <span className="relative shrink-0 inline-block" style={{ width: size, height: size }}>
    <span
      className="w-full h-full rounded-full overflow-hidden flex items-center justify-center text-[12.5px] font-semibold text-[#eaf0f6]"
      style={{ backgroundColor: '#1e293b', border: '1px solid var(--ms-line-2)' }}
    >
      {url ? <img src={url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : name.slice(0, 2).toUpperCase()}
    </span>
    {dot && (
      <span
        style={{ backgroundColor: DOT[dot], border: '2px solid #0a1119' }}
        className="absolute -right-0.5 -bottom-0.5 w-3.5 h-3.5 rounded-full"
        aria-hidden="true"
      />
    )}
  </span>
);

const btnSecondary = `alloggi-tap min-h-12 px-3.5 text-[14.5px] font-semibold text-[#eaf0f6] flex items-center justify-center gap-2 disabled:opacity-45 ${FOCUS_RING}`;
const btnPrimary = `alloggi-tap min-h-12 px-4 text-[14.5px] font-semibold text-[#04242a] flex items-center justify-center gap-2 disabled:opacity-45 ${FOCUS_RING}`;

/* ---------- Ritrovi piatti ---------- */

const FixedRow: React.FC<{ m: Meetup; myUid: string; onRoute?: (placeId: string) => void }> = ({ m, myUid, onRoute }) => (
  <div className="py-3.5 border-t border-[rgba(234,240,246,0.11)] space-y-2.5" data-testid="fixed-card">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span className="text-[12.5px] font-semibold text-[#52d9e6] block">Punto fisso</span>
        <p className="text-[16.5px] font-medium text-[#eaf0f6] leading-snug" style={HEADING_FONT}>{m.label}</p>
        <p className="mt-0.5 text-[13.5px] text-[#97a5b9] leading-snug">{m.note || 'Se ci perdiamo, ci vediamo qui.'}</p>
      </div>
      {m.createdBy === myUid && (
        <button
          type="button"
          onClick={() => removeMeetup(m.id)}
          className={`w-11 h-11 -mr-2 text-[#97a5b9] flex items-center justify-center shrink-0 ${FOCUS_RING}`}
          aria-label="Togli il punto fisso"
        >
          <Trash2 className="w-[18px] h-[18px]" />
        </button>
      )}
    </div>
    <div>
      {m.placeId && onRoute ? (
        <button type="button" onClick={() => onRoute(m.placeId!)} className={`ms-link !p-0 inline-flex items-center gap-1.5 ${FOCUS_RING}`}>
          <Navigation className="w-4 h-4" /> Portami lì
        </button>
      ) : (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lng}&travelmode=walking`}
          target="_blank"
          rel="noopener noreferrer"
          className={`ms-link !p-0 inline-flex items-center gap-1.5 ${FOCUS_RING}`}
        >
          <MapIcon className="w-4 h-4" /> Indicazioni a piedi
        </a>
      )}
    </div>
  </div>
);

const MeetupRow: React.FC<{ m: Meetup; model: Model; byName: (s: string) => string; onRoute?: (placeId: string) => void }> = ({
  m,
  model,
  byName,
  onRoute
}) => {
  const { slot, user, now, slots } = model;
  const mine = slot ? m.answers[slot] : undefined;
  const left = m.at - now;
  const past = left < 0;
  return (
    <div className="py-4 border-t border-[rgba(234,240,246,0.11)] space-y-3" data-testid="meetup-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-[22px] font-medium text-[#52d9e6] tabular-nums leading-none" style={HEADING_FONT}>
              {seoulClock(m.at)}
            </span>
            <span className="text-[13px] text-[#97a5b9]">
              {past ? `${formatCountdown(-left)} fa` : `tra ${formatCountdown(left)}`}
            </span>
          </div>
          <p className="mt-1 text-[17px] font-medium text-[#eaf0f6] leading-snug" style={HEADING_FONT}>{m.label}</p>
          {m.note && <p className="mt-0.5 text-[13.5px] text-[#97a5b9] leading-snug">{m.note}</p>}
        </div>
        {(m.createdBy === user?.id || past) && (
          <button
            type="button"
            onClick={() => removeMeetup(m.id)}
            className={`w-11 h-11 -mr-2 text-[#97a5b9] flex items-center justify-center shrink-0 ${FOCUS_RING}`}
            aria-label="Elimina il ritrovo"
          >
            <Trash2 className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
        {slots.map((s) => {
          const a = m.answers[s];
          const color = a === 'ok' ? 'text-[#52d9e6] font-semibold' : a === 'late' ? 'text-[#fbbf24]' : a === 'no' ? 'text-[#fca5a5] line-through' : 'text-[#97a5b9]';
          return (
            <span key={s} className={color}>
              {s === slot ? 'Tu' : firstNameOf(byName(s))}
              {a ? ` · ${ANSWER_LABEL[a].toLowerCase()}` : ''}
            </span>
          );
        })}
      </div>

      {slot && !past && (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="La tua risposta">
          {(['ok', 'late', 'no'] as MeetupAnswer[]).map((a) => {
            const active = mine === a;
            return (
              <button
                key={a}
                type="button"
                onClick={() => answer(m.id, a)}
                aria-pressed={active}
                data-testid={`meetup-answer-${a}`}
                style={active ? ACCENT_STYLE : FILL_STYLE}
                className={`alloggi-tap min-h-11 text-[13.5px] font-semibold ${FOCUS_RING} ${
                  active ? 'text-[#04242a]' : 'text-[#eaf0f6]'
                }`}
              >
                {ANSWER_LABEL[a]}
              </button>
            );
          })}
        </div>
      )}

      <div>
        {m.placeId && onRoute ? (
          <button type="button" onClick={() => onRoute(m.placeId!)} className={`ms-link !p-0 inline-flex items-center gap-1.5 ${FOCUS_RING}`}>
            <Navigation className="w-4 h-4" /> Portami lì
          </button>
        ) : (
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`ms-link !p-0 inline-flex items-center gap-1.5 ${FOCUS_RING}`}
          >
            <MapIcon className="w-4 h-4" /> Apri sulla mappa
          </a>
        )}
      </div>
    </div>
  );
};

/* ---------- Scheda "Adesso" ---------- */

const NowPanel: React.FC<{
  model: Model;
  group: GroupMember[];
  travelers: Travelers;
  onRoute?: (placeId: string) => void;
  onShowMap?: () => void;
}> = ({ model: m, group, travelers, onRoute, onShowMap }) => {
  const { user, slot, g, slots, allowed } = m;
  const nameOf = (s: string) => travelers.find((t) => t.id === s)?.name ?? s;
  const avatarOf = (s: string) => group.find((x) => x.travelerId === s)?.avatarUrl;

  if (!user || !slot) {
    return (
      <p className="py-4 text-[14.5px] text-[#97a5b9]">
        Il gruppo in tempo reale si attiva quando il profilo è collegato a uno dei 4 posti del viaggio.
      </p>
    );
  }

  const lostOthers = slots.filter((s) => s !== slot && m.statusOf(s).lost);

  return (
    <div className="space-y-6 pt-3">
      {/* Stato urgente: qualcuno ha perso il gruppo */}
      {m.iAmLost && (
        <section style={{ borderLeft: '2px solid #f87171' }} className="pl-3.5 space-y-3" data-testid="lost-panel">
          <div>
            <p className="text-[17px] font-semibold text-[#fca5a5]" style={HEADING_FONT}>Il gruppo sa che li hai persi</p>
            <p className="mt-1 text-[14px] text-[#c3cfdd] leading-snug">
              {g.sharingUntil ? 'Vedono la tua posizione precisa per 2 ore.' : 'La posizione è spenta: avvisa dove sei o vai al punto fisso.'}
            </p>
          </div>
          {m.fixed && <FixedRow m={m.fixed} myUid={user.id} onRoute={onRoute} />}
          <button type="button" onClick={() => clearLost()} style={ACCENT_STYLE} className={`w-full ${btnPrimary}`} data-testid="lost-clear">
            Li ho ritrovati
          </button>
        </section>
      )}

      {lostOthers.map((s) => {
        const st = m.statusOf(s);
        return (
          <section key={s} style={{ borderLeft: '2px solid #f87171' }} className="pl-3.5 space-y-3" data-testid="group-row-lost">
            <div className="flex items-start gap-3">
              <Person name={nameOf(s)} url={avatarOf(s)} dot="lost" />
              <div className="min-w-0 flex-1">
                <p className="text-[16.5px] font-semibold text-[#fca5a5] leading-snug">{nameOf(s)} ha perso il gruppo</p>
                <p className="mt-0.5 text-[13.5px] text-[#c3cfdd] leading-snug">{st.text.replace(/^Ha perso il gruppo · /, '')}</p>
              </div>
            </div>
            <div className={`grid gap-2 ${st.share ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={() => m.waitHere(s)}
                disabled={m.helpBusy === s}
                style={ACCENT_STYLE}
                className={btnPrimary}
                data-testid="wait-here"
              >
                {m.helpBusy === s ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />} Aspettalo qui
              </button>
              {st.share && (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${st.share.lat},${st.share.lng}&travelmode=walking`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={FILL_STYLE}
                  className={btnSecondary}
                  data-testid="go-to-lost"
                >
                  <Navigation className="w-4 h-4 text-[#52d9e6]" /> Vai da lui
                </a>
              )}
            </div>
          </section>
        );
      })}

      {m.helpError && (
        <p className="text-[13.5px] text-[#fbbf24] flex gap-2" role="alert">
          <CircleAlert className="w-4 h-4 shrink-0 mt-0.5" />
          {m.helpError}
        </p>
      )}

      {/* Emergenza: Ho perso il gruppo (sempre immediato in cima alla pagina) */}
      {!m.iAmLost && (
        <section aria-label="Emergenza">
          {m.lostConfirm ? (
            <div style={{ borderLeft: '2px solid #f87171' }} className="pl-3.5 space-y-3" data-testid="lost-confirm">
              <div>
                <p className="text-[16.5px] font-medium text-[#eaf0f6]" style={HEADING_FONT}>Avvisare subito gli altri?</p>
                <p className="mt-0.5 text-[13.5px] text-[#97a5b9]">
                  {allowed ? 'Invia una notifica al gruppo e attiva la posizione per 2 ore.' : 'Invia una notifica al gruppo (posizione spenta).'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => m.setLostConfirm(false)} style={FILL_STYLE} className={btnSecondary}>
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() => {
                    m.setLostConfirm(false);
                    reportLost();
                  }}
                  style={{ borderRadius: 12, background: '#dc2626' }}
                  className={`alloggi-tap min-h-12 text-white text-[14.5px] font-semibold ${FOCUS_RING}`}
                  data-testid="lost-send"
                >
                  Avvisa il gruppo
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => m.setLostConfirm(true)}
              style={{ borderRadius: 12, background: 'rgba(248, 113, 113, 0.10)', border: '1px solid rgba(248, 113, 113, 0.36)' }}
              className={`alloggi-tap w-full min-h-12 px-4 text-[#fca5a5] text-[14.5px] font-semibold flex items-center justify-center gap-2 ${FOCUS_RING}`}
              data-testid="lost-open"
            >
              <LifeBuoy className="w-[18px] h-[18px]" /> Ho perso il gruppo
            </button>
          )}
        </section>
      )}

      {/* Chi è dove: righe piatte */}
      <section>
        <div className="flex items-baseline justify-between gap-2 pb-2">
          <h3 className="ms-h2">Chi è dove</h3>
          {g.sharingUntil && (
            <span className="text-[13px] font-semibold text-[#52d9e6] tabular-nums" data-testid="sharing-badge">
              Attiva fino alle {seoulClock(g.sharingUntil)}
            </span>
          )}
        </div>
        <ul className="divide-y divide-[rgba(234,240,246,0.11)] border-t border-b border-[rgba(234,240,246,0.11)]">
          {slots.map((s) => {
            const st = m.statusOf(s);
            const labelName = s === slot ? 'Tu' : nameOf(s);
            return (
              <li key={s} className="flex items-center gap-3 py-3 min-h-[62px]" data-testid="group-row">
                <Person name={labelName} url={avatarOf(s)} dot={st.kind} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15.5px] font-medium text-[#eaf0f6] truncate">{labelName}</p>
                  <p className={`text-[13.5px] leading-snug ${TEXT[st.kind]}`}>{st.text}</p>
                </div>
                {!st.lost && st.share && s !== slot && onShowMap && (
                  <button
                    type="button"
                    onClick={onShowMap}
                    className={`ms-link !p-0 shrink-0 ${FOCUS_RING}`}
                  >
                    Mappa
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {g.error && (
        <p className="text-[13.5px] text-[#fbbf24]" role="alert">{g.error}</p>
      )}

      {/* La tua posizione */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="min-w-0">
            <h3 className="ms-h2">La tua posizione</h3>
            <p className="mt-0.5 text-[13.5px] text-[#97a5b9]" data-testid="share-allowed-hint">
              {allowed ? 'Pronta da attivare quando serve.' : 'Spenta: nessuno vede dove sei.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={allowed}
            aria-label="Posizione condivisibile"
            onClick={() => setSharingAllowed(!allowed)}
            style={{
              borderRadius: 999,
              background: allowed ? '#52d9e6' : 'rgba(234, 240, 246, 0.22)'
            }}
            className={`relative w-13 h-8 shrink-0 transition-colors ${FOCUS_RING}`}
            data-testid="share-allowed"
          >
            <span
              style={{
                borderRadius: 999,
                background: allowed ? '#04242a' : '#eaf0f6',
                transform: allowed ? 'translateX(20px)' : 'translateX(0px)'
              }}
              className="absolute top-1 left-1 w-6 h-6 transition-transform duration-150"
            />
          </button>
        </div>

        {g.nearHome && !m.iAmHome && (
          <p style={{ borderLeft: '2px solid #52d9e6' }} className="pl-3 text-[14px] text-[#eaf0f6]" data-testid="near-home">
            Sei vicino a {m.homeAcc?.district ?? 'casa'}: segna che sei rientrato.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          {m.iAmHome ? (
            <button type="button" onClick={() => markOut()} style={FILL_STYLE} className={btnSecondary} data-testid="mark-out">
              <Check className="w-[18px] h-[18px] text-[#52d9e6]" /> A casa · esco
            </button>
          ) : (
            <button
              type="button"
              onClick={() => markHome()}
              style={g.nearHome ? ACCENT_STYLE : FILL_STYLE}
              className={g.nearHome ? btnPrimary : btnSecondary}
              data-testid="mark-home"
            >
              <Home className="w-[18px] h-[18px]" /> Sono a casa
            </button>
          )}

          {g.sharingUntil ? (
            <button type="button" onClick={() => stopSharing()} style={FILL_STYLE} className={btnSecondary} data-testid="share-stop">
              <X className="w-[18px] h-[18px]" /> Ferma
            </button>
          ) : (
            <button
              type="button"
              onClick={() => m.setChooser((v) => !v)}
              disabled={!allowed}
              aria-expanded={m.chooser}
              style={FILL_STYLE}
              className={btnSecondary}
              data-testid="share-open"
            >
              <Radio className="w-[18px] h-[18px] text-[#52d9e6]" /> {allowed ? 'Condividi' : 'Spenta'}
            </button>
          )}
        </div>

        {m.suggestShare && m.nextMeetup && (
          <div style={{ borderLeft: '2px solid #52d9e6' }} className="pl-3 flex items-center justify-between gap-3" data-testid="share-suggest">
            <p className="text-[13.5px] text-[#c3cfdd] leading-snug">
              Ritrovo alle {seoulClock(m.nextMeetup.at)}: condividi fino alle {seoulClock(m.meetupUntil)}?
            </p>
            <button
              type="button"
              onClick={() => m.choose(m.meetupUntil)}
              style={ACCENT_STYLE}
              className={`min-h-11 px-3.5 text-[13.5px] font-semibold text-[#04242a] shrink-0 ${FOCUS_RING}`}
              data-testid="share-for-meetup"
            >
              Attiva
            </button>
          </div>
        )}

        {m.chooser && allowed && !g.sharingUntil && (
          <div className="pt-2 border-t border-[rgba(234,240,246,0.11)] space-y-2.5" data-testid="share-chooser">
            <p className="text-[14px] font-medium text-[#eaf0f6]">Durata condivisione</p>
            <div className="grid grid-cols-2 gap-2">
              {m.nextMeetup && (
                <button
                  type="button"
                  onClick={() => m.choose(m.meetupUntil)}
                  style={ACCENT_STYLE}
                  className={`col-span-2 ${btnPrimary}`}
                  data-testid="share-meetup"
                >
                  Fino al ritrovo ({seoulClock(m.meetupUntil)})
                </button>
              )}
              <button type="button" onClick={() => m.choose(Date.now() + 3_600_000)} style={FILL_STYLE} className={btnSecondary} data-testid="share-1h">
                1 ora
              </button>
              <button type="button" onClick={() => m.choose(Date.now() + 3 * 3_600_000)} style={FILL_STYLE} className={btnSecondary}>
                3 ore
              </button>
              <button type="button" onClick={() => m.choose(untilMorning(Date.now()))} style={FILL_STYLE} className={`col-span-2 ${btnSecondary}`}>
                Fino a domattina
              </button>
            </div>
          </div>
        )}

        {g.sharingUntil && (
          <p className="text-[13px] text-[#97a5b9] leading-snug" data-testid="share-mode" data-mode={g.paused ? 'paused' : g.batterySaver ? 'saver' : g.trackMode}>
            {shareModeText(g)}
          </p>
        )}

        {g.notice && (
          <div style={{ borderLeft: '2px solid var(--ms-amber)' }} className="pl-3 flex items-start justify-between gap-2 text-[13.5px] text-[#eaf0f6]" role="status" data-testid="share-notice">
            <span className="py-1">{g.notice}</span>
            <button type="button" onClick={dismissNotice} className="w-11 h-11 -mr-2 grid place-items-center text-[#97a5b9]" aria-label="Chiudi avviso">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {g.gpsError && <p className="text-[13px] text-[#fbbf24]" role="alert">{g.gpsError}</p>}
      </section>

      {/* Ritrovi */}
      <section className="ms-sec !pb-0">
        <h3 className="ms-h2 mb-2">Ritrovi</h3>
        {m.fixed && !m.iAmLost && <FixedRow m={m.fixed} myUid={user.id} onRoute={onRoute} />}
        {m.meetups.map((mt) => (
          <MeetupRow key={mt.id} m={mt} model={m} byName={nameOf} onRoute={onRoute} />
        ))}
        {!m.fixed && m.meetups.length === 0 && (
          <p className="py-2 text-[14px] text-[#97a5b9]">Nessun ritrovo fissato per oggi.</p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => m.setSheet('meetup')} style={FILL_STYLE} className={btnSecondary} data-testid="meetup-new">
            <Plus className="w-[18px] h-[18px] text-[#52d9e6]" /> Fissa ritrovo
          </button>
          <button type="button" onClick={() => m.setSheet('fixed')} style={FILL_STYLE} className={btnSecondary} data-testid="fixed-new">
            <Flag className="w-[18px] h-[18px] text-[#52d9e6]" /> {m.fixed ? 'Cambia fisso' : 'Punto fisso'}
          </button>
        </div>
      </section>

      {m.sheet && <MeetupSheet fixed={m.sheet === 'fixed'} onClose={() => m.setSheet(null)} />}
    </div>
  );
};

/* ---------- Scheda "Persone" ---------- */

const PeoplePanel: React.FC<Pick<Props, 'meId' | 'group' | 'travelers' | 'onOpenMember'>> = ({
  meId,
  group,
  travelers,
  onOpenMember
}) => (
  <div className="pt-2">
    <ul className="divide-y divide-[rgba(234,240,246,0.11)] border-b border-[rgba(234,240,246,0.11)]">
      {travelers.map((slot) => {
        const member = group.find((x) => x.travelerId === slot.id);
        if (!member) {
          return (
            <li key={slot.id} className="min-h-[72px] py-3 flex items-center gap-3 text-[#97a5b9]">
              <span
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                style={{ background: 'var(--ms-fill)' }}
                aria-hidden="true"
              >
                <UserPlus className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[15.5px] font-medium text-[#c3cfdd]">Posto {slot.id.slice(1)} libero</p>
                <p className="text-[13px]">In attesa di registrazione</p>
              </div>
            </li>
          );
        }
        const isMe = member.id === meId;
        const vote = member.accommodationPreference
          ? ACCOMMODATIONS.find((a) => a.id === member.accommodationPreference)
          : null;
        const wa = member.phone.replace(/[^0-9]/g, '');
        const fullName = `${member.firstName} ${member.lastName}`.trim();

        return (
          <li key={slot.id} className="py-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenMember(member.id)}
              aria-label={`Dettagli di ${fullName}`}
              className={`alloggi-tap flex-1 min-w-0 flex items-center gap-3 text-left py-1 ${FOCUS_RING}`}
            >
              <Person name={`${member.firstName[0] ?? ''}${member.lastName[0] ?? ''}`} url={member.avatarUrl} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="text-[16px] font-medium text-[#eaf0f6] leading-snug break-words" style={HEADING_FONT}>
                    {fullName}
                  </span>
                  {isMe && <span className="text-[12px] font-semibold text-[#52d9e6] shrink-0">Tu</span>}
                </span>
                <span className="mt-0.5 block text-[13px] text-[#97a5b9] truncate">
                  {vote ? `Voto casa ${vote.code}` : 'Nessun voto casa'}
                  {member.dietaryPreference ? ` · ${member.dietaryPreference}` : ''}
                </span>
              </span>
              {isMe && <ChevronRight className="w-4 h-4 text-[#97a5b9] shrink-0" aria-hidden="true" />}
            </button>

            {!isMe && (
              <div className="flex items-center gap-1 shrink-0">
                {member.phone && (
                  <a
                    href={`tel:${member.phone}`}
                    aria-label={`Chiama ${member.firstName}`}
                    style={FILL_STYLE}
                    className={`w-11 h-11 text-[#eaf0f6] grid place-items-center ${FOCUS_RING}`}
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                {wa && (
                  <a
                    href={`https://wa.me/${wa}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`WhatsApp ${member.firstName}`}
                    style={FILL_STYLE}
                    className={`w-11 h-11 text-[#52d9e6] grid place-items-center ${FOCUS_RING}`}
                  >
                    <MessageCircle className="w-4 h-4" />
                  </a>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  </div>
);

/* ---------- Scheda "Documenti" ---------- */

const PrepPanel: React.FC<Pick<Props, 'meId' | 'group' | 'travelers' | 'checklists' | 'checklistError' | 'onToggleCheck'>> = ({
  meId,
  group,
  travelers,
  checklists,
  checklistError,
  onToggleCheck
}) => {
  const total = CHECKLIST_ITEMS.length;
  return (
    <div className="pt-4 space-y-6">
      {/* Avanzamento sintetico dei 4 */}
      <section className="space-y-3">
        <h3 className="ms-h2">Avanzamento del gruppo</h3>
        <ul className="space-y-2.5">
          {travelers.map((slot) => {
            const member = group.find((x) => x.travelerId === slot.id);
            const done = member ? countDone(checklists[member.id]) : 0;
            const shortName = member ? (member.id === meId ? 'Tu' : firstNameOf(member.firstName)) : `Posto ${slot.id.slice(1)}`;
            return (
              <li key={slot.id} className="grid grid-cols-[84px_1fr_42px] items-center gap-3">
                <span className="text-[14px] font-medium text-[#eaf0f6] truncate">{shortName}</span>
                <div
                  style={{ height: 4, borderRadius: 2, background: 'var(--ms-line)' }}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={done}
                  aria-label={`Documenti di ${shortName}`}
                >
                  <div
                    style={{
                      width: `${(done / total) * 100}%`,
                      height: '100%',
                      borderRadius: 2,
                      background: '#52d9e6',
                      transition: 'width .25s ease'
                    }}
                  />
                </div>
                <span
                  className={`text-right text-[13px] tabular-nums ${
                    done === total && member ? 'text-[#52d9e6] font-semibold' : 'text-[#97a5b9]'
                  }`}
                >
                  {done}/{total}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Voci documenti piatte stile Guida */}
      <section className="border-t border-[rgba(234,240,246,0.11)] divide-y divide-[rgba(234,240,246,0.11)]">
        {CHECKLIST_ITEMS.map((item) => {
          const myMember = group.find((x) => x.id === meId);
          const myDone = !!(myMember && checklists[myMember.id]?.[item.key]);
          const others = travelers.filter((slot) => {
            const m = group.find((x) => x.travelerId === slot.id);
            return !m || m.id !== meId;
          });

          return (
            <div key={item.key} className="py-3.5 space-y-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={myDone}
                onClick={() => onToggleCheck(item.key)}
                className={`w-full flex items-start gap-3.5 text-left min-h-11 ${FOCUS_RING}`}
              >
                <span className="mt-0.5 flex-none w-[22px] h-[22px] rounded-[7px] grid place-items-center" style={{
                  background: myDone ? '#52d9e6' : 'transparent',
                  border: `1.5px solid ${myDone ? '#52d9e6' : 'var(--ms-line-2)'}`
                }}>
                  {myDone && <Check className="w-3.5 h-3.5 text-[#04242a]" strokeWidth={2.8} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[16px] leading-snug ${myDone ? 'line-through text-[#97a5b9]' : 'text-[#eaf0f6]'}`}>
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-[#97a5b9] leading-snug">{item.hint}</span>
                </span>
              </button>

              {/* Stato degli altri tre con solo nome proprio intero (niente troncamenti a metà) */}
              <div className="pl-9 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
                {others.map((slot) => {
                  const member = group.find((x) => x.travelerId === slot.id);
                  const done = !!member && checklists[member.id]?.[item.key] === true;
                  const label = member ? firstNameOf(member.firstName) : `Posto ${slot.id.slice(1)}`;
                  return (
                    <span
                      key={slot.id}
                      className={`inline-flex items-center gap-1 ${
                        done ? 'text-[#52d9e6] font-semibold' : 'text-[#97a5b9]'
                      }`}
                    >
                      {done ? '✓' : '·'} {label}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {checklistError && <p className="text-[13.5px] text-[#fca5a5]">{checklistError}</p>}
    </div>
  );
};

/* ---------- Pagina principale ---------- */

const PHONE_GROUP_TABS: PhoneTab[] = ['now', 'bookings', 'people', 'prep'];

export const PhoneGroupView: React.FC<Props> = (p) => {
  const [tab, setTab] = useState<PhoneTab>('now');
  const { swipeProps, animClass, animKey } = useSwipeTabs(PHONE_GROUP_TABS, tab, setTab);
  const model = useGroupLiveModel({ onIntent: () => setTab('now') });
  const { unvotedOpenCount } = usePolls(model.slot ?? null);
  const { todoCount: bookingsTodo } = useBookings();
  const anyLost = model.iAmLost || model.slots.some((s) => s !== model.slot && model.statusOf(s).lost);
  const myDone = p.meId ? countDone(p.checklists[p.meId]) : 0;
  const total = CHECKLIST_ITEMS.length;

  const tabs: { id: PhoneTab; label: string; count?: string; alert?: boolean }[] = [
    {
      id: 'now',
      label: 'Adesso',
      alert: anyLost,
      count: !anyLost && unvotedOpenCount > 0 ? String(unvotedOpenCount) : undefined
    },
    {
      id: 'bookings',
      label: 'Prenotazioni',
      count: bookingsTodo > 0 ? String(bookingsTodo) : undefined
    },
    {
      id: 'people',
      label: 'Persone',
      count: String(p.group.length)
    },
    {
      id: 'prep',
      label: 'Documenti',
      count: p.meId && myDone < total ? `${myDone}/${total}` : undefined
    }
  ];

  return (
    <div {...swipeProps} className="pb-6" data-testid="phone-group">
      <div className="ms-seg" role="tablist" aria-label="Sezioni del gruppo">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`pg-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`pg-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 ${FOCUS_RING}`}
            data-testid={`pg-tab-${t.id}`}
          >
            <span>{t.label}</span>
            {t.alert && (
              <span style={{ borderRadius: 999, background: '#f87171' }} className="w-2 h-2 inline-block" aria-label="Allerta attiva" />
            )}
            {t.count && <span className="text-[12.5px] text-[#97a5b9] tabular-nums">{t.count}</span>}
          </button>
        ))}
      </div>

      <div key={animKey} id={`pg-panel-${tab}`} role="tabpanel" aria-labelledby={`pg-tab-${tab}`} className={animClass || 'alloggi-tab-in'}>
        {tab === 'now' && (
          <div className="space-y-6">
            <NowPanel model={model} group={p.group} travelers={p.travelers} onRoute={p.onRoute} onShowMap={p.onShowMap} />
            <GroupPollsPanel />
          </div>
        )}
        {tab === 'bookings' && (
          <div className="pt-3">
            <BookingsPanel />
          </div>
        )}
        {tab === 'people' && (
          <PeoplePanel meId={p.meId} group={p.group} travelers={p.travelers} onOpenMember={p.onOpenMember} />
        )}
        {tab === 'prep' && (
          <PrepPanel
            meId={p.meId}
            group={p.group}
            travelers={p.travelers}
            checklists={p.checklists}
            checklistError={p.checklistError}
            onToggleCheck={p.onToggleCheck}
          />
        )}
      </div>
    </div>
  );
};
