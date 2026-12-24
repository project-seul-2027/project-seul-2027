import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPollValue,
  parseFeedbackDoc,
  summarizePoll
} from '../src/shared/feedback.ts';

test('parseFeedbackDoc normalizes poll and drops malformed entries', () => {
  assert.equal(parseFeedbackDoc('bad1', { kind: 'unknown' }), null);
  assert.equal(parseFeedbackDoc('bad2', { kind: 'poll', question: '', format: 'verdict' }), null);
  assert.equal(parseFeedbackDoc('bad3', { kind: 'poll', question: 'Q?', format: 'choice', options: ['Solo una'] }), null);

  const poll = parseFeedbackDoc('p1', {
    kind: 'poll',
    question: 'Come trovate la nuova scheda Voli?',
    area: 'Voli',
    format: 'rating',
    options: [],
    closed: false,
    createdBy: 'uid1',
    createdBySlot: 't1',
    createdAt: 1000,
    updatedAt: 1200,
    responses: {
      t2: { value: 5, note: 'Super chiara!', uid: 'uid2', updatedAt: 1100 },
      t3: { value: 99, note: 'Voto fuori scala ignorato', uid: 'uid3', updatedAt: 1150 },
      badSlot: { value: 4, note: 'Ignorato', uid: 'uidX', updatedAt: 1150 }
    }
  });

  assert.ok(poll && poll.kind === 'poll');
  assert.equal(poll.id, 'p1');
  assert.equal(poll.responses.t2?.value, 5);
  assert.equal(poll.responses.t3, undefined);
  assert.equal('badSlot' in poll.responses, false);
});

test('isValidPollValue validates choice, rating, and verdict formats strictly', () => {
  const choicePoll = { format: 'choice', options: ['A', 'B', 'C'] };
  assert.equal(isValidPollValue(choicePoll, '0'), true);
  assert.equal(isValidPollValue(choicePoll, '2'), true);
  assert.equal(isValidPollValue(choicePoll, '3'), false);
  assert.equal(isValidPollValue(choicePoll, 1), false);

  const ratingPoll = { format: 'rating', options: [] };
  assert.equal(isValidPollValue(ratingPoll, 1), true);
  assert.equal(isValidPollValue(ratingPoll, 5), true);
  assert.equal(isValidPollValue(ratingPoll, 0), false);
  assert.equal(isValidPollValue(ratingPoll, 6), false);

  const verdictPoll = { format: 'verdict', options: [] };
  assert.equal(isValidPollValue(verdictPoll, 'useful'), true);
  assert.equal(isValidPollValue(verdictPoll, 'meh'), true);
  assert.equal(isValidPollValue(verdictPoll, 'revise'), true);
  assert.equal(isValidPollValue(verdictPoll, 'other'), false);
});

test('summarizePoll computes counts and average rating accurately', () => {
  const poll = parseFeedbackDoc('p2', {
    kind: 'poll',
    question: 'Chiarezza grafici ritardi?',
    area: 'UI/UX',
    format: 'rating',
    options: [],
    closed: false,
    createdBy: 'uid1',
    createdBySlot: 't1',
    createdAt: 1000,
    updatedAt: 2000,
    responses: {
      t1: { value: 5, note: '', uid: 'u1', updatedAt: 1100 },
      t2: { value: 4, note: 'Ottimo', uid: 'u2', updatedAt: 1200 },
      t4: { value: 3, note: '', uid: 'u4', updatedAt: 1300 }
    }
  });
  assert.ok(poll && poll.kind === 'poll');
  const summary = summarizePoll(poll);
  assert.equal(summary.total, 3);
  assert.equal(summary.averageRating, 4);
  assert.equal(summary.counts['5'], 1);
  assert.equal(summary.counts['4'], 1);
  assert.equal(summary.counts['3'], 1);
});

test('parseFeedbackDoc normalizes idea upvotes and comments safely', () => {
  const idea = parseFeedbackDoc('i1', {
    kind: 'idea',
    title: 'Aggiungere filtro metro vicina',
    body: 'Comodo la sera a Hongdae',
    area: 'Mappa',
    status: 'planned',
    createdBy: 'u2',
    createdBySlot: 't2',
    createdAt: 5000,
    updatedAt: 5500,
    upvotes: { t2: true, t3: true, t4: false, unknown: true },
    comments: [
      { id: 'c1', slot: 't1', uid: 'u1', text: 'Bella idea, la metto in lista!', createdAt: 5400 },
      { id: '', slot: 't2', uid: 'u2', text: '', createdAt: 5450 }
    ]
  });

  assert.ok(idea && idea.kind === 'idea');
  assert.equal(idea.status, 'planned');
  assert.deepEqual(idea.upvotes, { t2: true, t3: true });
  assert.equal(idea.comments.length, 1);
  assert.equal(idea.comments[0].slot, 't1');
});
