import { TRAVELER_SLOT_IDS, type TravelerSlotId } from './travelerProfile.ts';

export const FEEDBACK_AREAS = [
  'Generale',
  'UI/UX',
  'Oggi',
  'Itinerario',
  'Mappa',
  'Voli',
  'Alloggi',
  'Spese',
  'Gruppo',
  'Valigia'
] as const;

export type PollFormat = 'choice' | 'rating' | 'verdict';
export type FeedbackVerdict = 'useful' | 'meh' | 'revise';
export type IdeaStatus = 'open' | 'planned' | 'done';

export type FeedbackPushEvent =
  | 'new_poll'
  | 'poll_response'
  | 'new_idea'
  | 'idea_comment'
  | 'idea_status';

export const VERDICT_OPTIONS: readonly { id: FeedbackVerdict; label: string }[] = [
  { id: 'useful', label: 'Utile' },
  { id: 'meh', label: 'Così così' },
  { id: 'revise', label: 'Da rivedere' }
];

export const IDEA_STATUS_META: Record<IdeaStatus, { label: string; color: string }> = {
  open: { label: 'Proposta', color: '#97a5b9' },
  planned: { label: 'In corso', color: '#fbbf24' },
  done: { label: 'Fatta', color: '#52d9e6' }
};

export interface PollResponseEntry {
  value: string | number;
  note: string;
  uid: string;
  updatedAt: number;
}

export interface FeedbackPollDoc {
  id: string;
  kind: 'poll';
  question: string;
  area: string;
  format: PollFormat;
  options: string[];
  minLabel: string;
  maxLabel: string;
  closed: boolean;
  createdBy: string;
  createdBySlot: 't1';
  createdAt: number;
  updatedAt: number;
  responses: Partial<Record<TravelerSlotId, PollResponseEntry>>;
}

export interface FeedbackIdeaComment {
  id: string;
  slot: TravelerSlotId;
  uid: string;
  text: string;
  createdAt: number;
}

export interface FeedbackIdeaDoc {
  id: string;
  kind: 'idea';
  title: string;
  body: string;
  area: string;
  status: IdeaStatus;
  createdBy: string;
  createdBySlot: TravelerSlotId;
  createdAt: number;
  updatedAt: number;
  upvotes: Partial<Record<TravelerSlotId, boolean>>;
  comments: FeedbackIdeaComment[];
}

export type FeedbackDoc = FeedbackPollDoc | FeedbackIdeaDoc;

const isSlotId = (v: unknown): v is TravelerSlotId =>
  typeof v === 'string' && (TRAVELER_SLOT_IDS as readonly string[]).includes(v);

const cleanStr = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const cleanMs = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;

export function isValidPollValue(
  poll: Pick<FeedbackPollDoc, 'format' | 'options'>,
  value: unknown
): value is string | number {
  if (poll.format === 'choice') {
    if (typeof value !== 'string' || !/^[0-4]$/.test(value)) return false;
    const idx = Number(value);
    return idx >= 0 && idx < poll.options.length;
  }
  if (poll.format === 'rating') {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
  }
  if (poll.format === 'verdict') {
    return value === 'useful' || value === 'meh' || value === 'revise';
  }
  return false;
}

export function formatPollResponseLabel(poll: FeedbackPollDoc, value: string | number): string {
  if (poll.format === 'choice') {
    const idx = Number(value);
    return poll.options[idx] ?? `Opzione ${idx + 1}`;
  }
  if (poll.format === 'rating') {
    return `${value}/5`;
  }
  const found = VERDICT_OPTIONS.find((o) => o.id === value);
  return found ? found.label : String(value);
}

export function parseFeedbackDoc(id: string, raw: Record<string, unknown> | null | undefined): FeedbackDoc | null {
  if (!id || !raw || typeof raw !== 'object') return null;

  if (raw.kind === 'poll') {
    const question = cleanStr(raw.question, 160);
    const format = raw.format;
    if (!question || (format !== 'choice' && format !== 'rating' && format !== 'verdict')) return null;

    const options =
      format === 'choice' && Array.isArray(raw.options)
        ? raw.options.map((o) => cleanStr(o, 80)).filter(Boolean).slice(0, 5)
        : [];
    if (format === 'choice' && options.length < 2) return null;

    const createdBy = cleanStr(raw.createdBy, 128);
    if (!createdBy) return null;

    const createdAt = cleanMs(raw.createdAt, 0);
    const updatedAt = cleanMs(raw.updatedAt, createdAt);

    const responses: Partial<Record<TravelerSlotId, PollResponseEntry>> = {};
    if (raw.responses && typeof raw.responses === 'object') {
      const respObj = raw.responses as Record<string, unknown>;
      for (const slot of TRAVELER_SLOT_IDS) {
        const entry = respObj[slot];
        if (!entry || typeof entry !== 'object') continue;
        const r = entry as Record<string, unknown>;
        if (!isValidPollValue({ format, options }, r.value)) continue;
        const uid = cleanStr(r.uid, 128);
        if (!uid) continue;
        responses[slot] = {
          value: r.value,
          note: cleanStr(r.note, 280),
          uid,
          updatedAt: cleanMs(r.updatedAt, updatedAt)
        };
      }
    }

    return {
      id,
      kind: 'poll',
      question,
      area: cleanStr(raw.area, 40),
      format,
      options,
      minLabel: cleanStr(raw.minLabel, 40) || 'Da rivedere',
      maxLabel: cleanStr(raw.maxLabel, 40) || 'Ottima',
      closed: raw.closed === true,
      createdBy,
      createdBySlot: 't1',
      createdAt,
      updatedAt,
      responses
    };
  }

  if (raw.kind === 'idea') {
    const title = cleanStr(raw.title, 100);
    const createdBy = cleanStr(raw.createdBy, 128);
    const createdBySlot = isSlotId(raw.createdBySlot) ? raw.createdBySlot : null;
    if (!title || !createdBy || !createdBySlot) return null;

    const status: IdeaStatus =
      raw.status === 'planned' || raw.status === 'done' ? raw.status : 'open';
    const createdAt = cleanMs(raw.createdAt, 0);
    const updatedAt = cleanMs(raw.updatedAt, createdAt);

    const upvotes: Partial<Record<TravelerSlotId, boolean>> = {};
    if (raw.upvotes && typeof raw.upvotes === 'object') {
      const upObj = raw.upvotes as Record<string, unknown>;
      for (const slot of TRAVELER_SLOT_IDS) {
        if (upObj[slot] === true) upvotes[slot] = true;
      }
    }

    const comments: FeedbackIdeaComment[] = [];
    if (Array.isArray(raw.comments)) {
      for (const item of raw.comments.slice(0, 20)) {
        if (!item || typeof item !== 'object') continue;
        const c = item as Record<string, unknown>;
        const cid = cleanStr(c.id, 60);
        const text = cleanStr(c.text, 280);
        const uid = cleanStr(c.uid, 128);
        const slot = isSlotId(c.slot) ? c.slot : null;
        if (!cid || !text || !uid || !slot) continue;
        comments.push({
          id: cid,
          slot,
          uid,
          text,
          createdAt: cleanMs(c.createdAt, createdAt)
        });
      }
    }

    return {
      id,
      kind: 'idea',
      title,
      body: cleanStr(raw.body, 500),
      area: cleanStr(raw.area, 40),
      status,
      createdBy,
      createdBySlot,
      createdAt,
      updatedAt,
      upvotes,
      comments
    };
  }

  return null;
}

export function summarizePoll(poll: FeedbackPollDoc): {
  total: number;
  averageRating: number | null;
  counts: Record<string, number>;
} {
  const counts: Record<string, number> = {};
  let total = 0;
  let ratingSum = 0;

  for (const slot of TRAVELER_SLOT_IDS) {
    const r = poll.responses[slot];
    if (!r) continue;
    total += 1;
    const key = String(r.value);
    counts[key] = (counts[key] ?? 0) + 1;
    if (poll.format === 'rating' && typeof r.value === 'number') {
      ratingSum += r.value;
    }
  }

  const averageRating =
    poll.format === 'rating' && total > 0 ? Math.round((ratingSum / total) * 10) / 10 : null;

  return { total, averageRating, counts };
}
