import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import { firebase, isFirebaseConfigured } from '../firebase/client';
import { notifyLocal } from '../notify/feed';
import { TRAVELER_SLOT_IDS, type TravelerSlotId } from '../shared/travelerProfile';
import {
  isValidPollValue,
  parseFeedbackDoc,
  type FeedbackDoc,
  type FeedbackIdeaComment,
  type FeedbackIdeaDoc,
  type FeedbackPollDoc,
  type FeedbackPushEvent,
  type IdeaStatus,
  type PollFormat
} from '../shared/feedback';

const STORAGE_KEY = 'seul2027:feedback:v1';
const COLLECTION = 'feedback';

function readLocal(): FeedbackDoc[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) =>
        item && typeof item === 'object' && typeof item.id === 'string'
          ? parseFeedbackDoc(item.id, item as Record<string, unknown>)
          : null
      )
      .filter((x): x is FeedbackDoc => x !== null);
  } catch {
    return [];
  }
}

function writeLocal(items: FeedbackDoc[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* storage pieno o disabilitato */
  }
}

let itemsState: FeedbackDoc[] = readLocal();
let readyState = !isFirebaseConfigured;
let errorState: string | null = null;
const listeners = new Set<() => void>();
let firestoreUnsub: (() => void) | null = null;
let initializedSnapshot = false;
let prevDocs = new Map<string, FeedbackDoc>();
let activeViewer: { slot: TravelerSlotId | null; uid: string } = { slot: null, uid: '' };

function emit(): void {
  listeners.forEach((fn) => fn());
}

function setItems(next: FeedbackDoc[]): void {
  itemsState = [...next].sort((a, b) => b.createdAt - a.createdAt);
  writeLocal(itemsState);
  emit();
}

function processRealtimeNotifications(nextDocs: FeedbackDoc[]): void {
  const { slot: mySlot, uid: myUid } = activeViewer;
  const nextMap = new Map(nextDocs.map((d) => [d.id, d]));

  if (!initializedSnapshot) {
    prevDocs = nextMap;
    initializedSnapshot = true;
    if (!myUid) return;
    for (const d of nextDocs) {
      if (d.kind === 'poll' && !d.closed && d.createdBy !== myUid && mySlot && !d.responses[mySlot]) {
        void notifyLocal({
          id: `fb-open-${d.id}`,
          category: 'group',
          route: 'feedback',
          title: d.area ? `Sondaggio aperto · ${d.area}` : 'Sondaggio sull’app',
          body: d.question,
          toast: false
        });
      }
    }
    return;
  }

  if (!myUid) {
    prevDocs = nextMap;
    return;
  }

  for (const d of nextDocs) {
    const prev = prevDocs.get(d.id);

    if (d.kind === 'poll') {
      if (!prev && d.createdBy !== myUid) {
        void notifyLocal({
          id: `fb-open-${d.id}`,
          category: 'group',
          route: 'feedback',
          title: d.area ? `Nuovo sondaggio · ${d.area}` : 'Nuovo sondaggio sull’app',
          body: d.question
        });
      }

      if (mySlot === 't1') {
        const prevPoll = prev?.kind === 'poll' ? prev : null;
        for (const s of TRAVELER_SLOT_IDS) {
          if (s === 't1') continue;
          const resp = d.responses[s];
          if (!resp || resp.uid === myUid) continue;
          const prevAt = prevPoll?.responses[s]?.updatedAt ?? 0;
          if (resp.updatedAt > prevAt) {
            void notifyLocal({
              id: `fb-resp-${d.id}-${s}-${Math.floor(resp.updatedAt / 1000)}`,
              category: 'group',
              route: 'feedback',
              title: 'Nuova risposta al sondaggio',
              body: resp.note ? `“${resp.note}” · ${d.question}` : d.question
            });
          }
        }
      }
    } else if (d.kind === 'idea') {
      const prevIdea = prev?.kind === 'idea' ? prev : null;

      if (!prev && mySlot === 't1' && d.createdBy !== myUid) {
        void notifyLocal({
          id: `fb-idea-${d.id}`,
          category: 'group',
          route: 'feedback',
          title: `Nuova idea proposta${d.area ? ` (${d.area})` : ''}`,
          body: d.title
        });
      }

      const prevCommentsCount = prevIdea?.comments.length ?? 0;
      if (d.comments.length > prevCommentsCount) {
        const added = d.comments.slice(prevCommentsCount);
        for (const c of added) {
          if (c.uid === myUid) continue;
          if (mySlot === 't1') {
            void notifyLocal({
              id: `fb-cmt-${d.id}-${c.id}`,
              category: 'group',
              route: 'feedback',
              title: `Commento su “${d.title}”`,
              body: c.text
            });
          } else if (d.createdBy === myUid) {
            void notifyLocal({
              id: `fb-cmt-${d.id}-${c.id}`,
              category: 'group',
              route: 'feedback',
              title: 'Risposta alla tua idea',
              body: c.text
            });
          }
        }
      }

      if (
        prevIdea &&
        prevIdea.status !== d.status &&
        (d.status === 'planned' || d.status === 'done') &&
        d.createdBy === myUid &&
        mySlot !== 't1'
      ) {
        void notifyLocal({
          id: `fb-st-${d.id}-${d.status}`,
          category: 'group',
          route: 'feedback',
          title: `La tua idea è “${d.status === 'done' ? 'Fatta' : 'In corso'}”`,
          body: d.title
        });
      }
    }
  }

  prevDocs = nextMap;
}

function ensureSubscribed(): void {
  if (firestoreUnsub || !isFirebaseConfigured) return;
  try {
    const { db } = firebase();
    const q = query(collection(db, COLLECTION), orderBy('createdAt', 'desc'), limit(100));
    firestoreUnsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => parseFeedbackDoc(d.id, d.data() as Record<string, unknown>))
          .filter((x): x is FeedbackDoc => x !== null);
        readyState = true;
        errorState = null;
        processRealtimeNotifications(list);
        setItems(list);
      },
      (err) => {
        readyState = true;
        const code = (err as { code?: string })?.code;
        errorState =
          code === 'permission-denied'
            ? 'Permessi Firestore mancanti per Feedback: pubblica le regole aggiornate.'
            : null;
        emit();
      }
    );
  } catch {
    readyState = true;
  }
}

async function triggerFeedbackPush(payload: {
  itemId: string;
  event: FeedbackPushEvent;
  slot?: TravelerSlotId;
  commentId?: string;
}): Promise<void> {
  if (!isFirebaseConfigured) return;
  const endpoint = import.meta.env.VITE_MAP_SEARCH_URL?.trim().replace(/\/$/, '');
  const user = firebase().auth.currentUser;
  if (!endpoint || !user) return;
  try {
    await fetch(`${endpoint}/feedback-push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000)
    });
  } catch {
    /* Non blocca l'operazione locale se la rete o il Worker non rispondono */
  }
}

export function useFeedback(mySlot: TravelerSlotId | null, myUid = '') {
  if (myUid) {
    activeViewer = { slot: mySlot, uid: myUid };
  }
  const [, setTick] = useState(0);

  useEffect(() => {
    ensureSubscribed();
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  const polls = itemsState.filter((d): d is FeedbackPollDoc => d.kind === 'poll');
  const ideas = itemsState
    .filter((d): d is FeedbackIdeaDoc => d.kind === 'idea')
    .sort((a, b) => {
      const rank = (s: IdeaStatus) => (s === 'done' ? 1 : 0);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      const upA = Object.keys(a.upvotes).length;
      const upB = Object.keys(b.upvotes).length;
      if (upB !== upA) return upB - upA;
      return b.createdAt - a.createdAt;
    });

  const unansweredCount = mySlot
    ? polls.filter((p) => !p.closed && !p.responses[mySlot]).length
    : 0;

  return {
    polls,
    ideas,
    unansweredCount,
    ready: readyState,
    error: errorState
  };
}

export async function createFeedbackPoll(
  input: {
    question: string;
    area: string;
    format: PollFormat;
    options?: string[];
    minLabel?: string;
    maxLabel?: string;
  },
  uid: string
): Promise<string> {
  const qText = input.question.trim().slice(0, 160);
  if (!qText) throw new Error('Scrivi la domanda del sondaggio.');
  const opts =
    input.format === 'choice'
      ? (input.options ?? []).map((o) => o.trim().slice(0, 80)).filter(Boolean).slice(0, 5)
      : [];
  if (input.format === 'choice' && opts.length < 2) {
    throw new Error('Inserisci almeno 2 opzioni.');
  }

  const now = Date.now();
  const id = `fbp_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const pollPayload = {
    kind: 'poll' as const,
    question: qText,
    area: input.area.trim().slice(0, 40),
    format: input.format,
    options: opts,
    minLabel: (input.minLabel ?? '').trim().slice(0, 40) || 'Da rivedere',
    maxLabel: (input.maxLabel ?? '').trim().slice(0, 40) || 'Ottima',
    closed: false,
    createdBy: uid,
    createdBySlot: 't1' as const,
    createdAt: now,
    updatedAt: now,
    responses: {}
  };

  const localDoc = parseFeedbackDoc(id, pollPayload);
  if (localDoc) setItems([localDoc, ...itemsState]);

  if (isFirebaseConfigured) {
    const { db } = firebase();
    await setDoc(doc(db, COLLECTION, id), pollPayload);
    void triggerFeedbackPush({ itemId: id, event: 'new_poll' });
  }
  return id;
}

export async function submitPollResponse(
  poll: FeedbackPollDoc,
  slot: TravelerSlotId,
  uid: string,
  value: string | number,
  note: string
): Promise<void> {
  if (poll.closed) return;
  if (!isValidPollValue(poll, value)) throw new Error('Risposta non valida.');
  const now = Date.now();
  const entry = {
    value,
    note: note.trim().slice(0, 280),
    uid,
    updatedAt: now
  };

  setItems(
    itemsState.map((d) =>
      d.id === poll.id && d.kind === 'poll'
        ? { ...d, updatedAt: now, responses: { ...d.responses, [slot]: entry } }
        : d
    )
  );

  if (isFirebaseConfigured) {
    const { db } = firebase();
    await updateDoc(doc(db, COLLECTION, poll.id), {
      [`responses.${slot}`]: entry,
      updatedAt: now
    });
    void triggerFeedbackPush({ itemId: poll.id, event: 'poll_response', slot });
  }
}

export async function setFeedbackPollClosed(pollId: string, closed: boolean): Promise<void> {
  const now = Date.now();
  setItems(
    itemsState.map((d) => (d.id === pollId && d.kind === 'poll' ? { ...d, closed, updatedAt: now } : d))
  );
  if (isFirebaseConfigured) {
    const { db } = firebase();
    await updateDoc(doc(db, COLLECTION, pollId), { closed, updatedAt: now });
  }
}

export async function createFeedbackIdea(
  input: { title: string; body: string; area: string },
  uid: string,
  slot: TravelerSlotId
): Promise<string> {
  const title = input.title.trim().slice(0, 100);
  if (!title) throw new Error('Scrivi un titolo breve per l’idea.');
  const now = Date.now();
  const id = `fbi_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const payload = {
    kind: 'idea' as const,
    title,
    body: input.body.trim().slice(0, 500),
    area: input.area.trim().slice(0, 40),
    status: 'open' as const,
    createdBy: uid,
    createdBySlot: slot,
    createdAt: now,
    updatedAt: now,
    upvotes: { [slot]: true },
    comments: []
  };

  const localDoc = parseFeedbackDoc(id, payload);
  if (localDoc) setItems([localDoc, ...itemsState]);

  if (isFirebaseConfigured) {
    const { db } = firebase();
    await setDoc(doc(db, COLLECTION, id), payload);
    void triggerFeedbackPush({ itemId: id, event: 'new_idea' });
  }
  return id;
}

export async function toggleIdeaUpvote(
  idea: FeedbackIdeaDoc,
  slot: TravelerSlotId
): Promise<void> {
  const hasVoted = idea.upvotes[slot] === true;
  const now = Date.now();
  const nextUpvotes = { ...idea.upvotes };
  if (hasVoted) delete nextUpvotes[slot];
  else nextUpvotes[slot] = true;

  setItems(
    itemsState.map((d) =>
      d.id === idea.id && d.kind === 'idea' ? { ...d, upvotes: nextUpvotes, updatedAt: now } : d
    )
  );

  if (isFirebaseConfigured) {
    const { db } = firebase();
    await updateDoc(doc(db, COLLECTION, idea.id), {
      [`upvotes.${slot}`]: hasVoted ? deleteField() : true,
      updatedAt: now
    });
  }
}

export async function addIdeaComment(
  idea: FeedbackIdeaDoc,
  slot: TravelerSlotId,
  uid: string,
  text: string
): Promise<void> {
  const clean = text.trim().slice(0, 280);
  if (!clean) return;
  if (idea.comments.length >= 20) throw new Error('Limite di 20 commenti raggiunto per questa idea.');
  const now = Date.now();
  const comment: FeedbackIdeaComment = {
    id: `c_${now}_${Math.random().toString(36).slice(2, 6)}`,
    slot,
    uid,
    text: clean,
    createdAt: now
  };
  const nextComments = [...idea.comments, comment];

  setItems(
    itemsState.map((d) =>
      d.id === idea.id && d.kind === 'idea' ? { ...d, comments: nextComments, updatedAt: now } : d
    )
  );

  if (isFirebaseConfigured) {
    const { db } = firebase();
    await updateDoc(doc(db, COLLECTION, idea.id), {
      comments: nextComments,
      updatedAt: now
    });
    void triggerFeedbackPush({ itemId: idea.id, event: 'idea_comment', commentId: comment.id });
  }
}

export async function setFeedbackIdeaStatus(ideaId: string, status: IdeaStatus): Promise<void> {
  const now = Date.now();
  setItems(
    itemsState.map((d) => (d.id === ideaId && d.kind === 'idea' ? { ...d, status, updatedAt: now } : d))
  );
  if (isFirebaseConfigured) {
    const { db } = firebase();
    await updateDoc(doc(db, COLLECTION, ideaId), { status, updatedAt: now });
    if (status === 'planned' || status === 'done') {
      void triggerFeedbackPush({ itemId: ideaId, event: 'idea_status' });
    }
  }
}

export async function removeFeedbackItem(id: string): Promise<void> {
  setItems(itemsState.filter((d) => d.id !== id));
  if (isFirebaseConfigured) {
    const { db } = firebase();
    await deleteDoc(doc(db, COLLECTION, id));
  }
}
