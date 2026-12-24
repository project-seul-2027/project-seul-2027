# Feedback Page, Polls & Ideas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a dedicated `Feedback` page where Participant 1 (`slots/t1`) sends customizable UI/UX & feature polls to all participants with cross-platform push notifications (PWA + Native Android + in-app bell), and all participants can respond, comment, or propose ideas that notify `t1`.

**Architecture:** Single Firestore collection `feedback/{itemId}` storing discriminated `kind: 'poll' | 'idea'` documents with per-slot maps (`responses.{slot}`, `upvotes.{slot}`) for conflict-free updates and one shared `onSnapshot` subscription cached in `localStorage`. Push notifications use a new `POST /feedback-push` endpoint on the existing Cloudflare Worker (`workers/map-search/src/index.ts`), reading real Firestore state via service account and dispatching FCM v1 messages to `pushTokens`.

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4 (canonical flat mobile `--ms-*` system), Firebase Firestore, Cloudflare Workers (FCM v1 + Firestore REST), Node `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-04-feedback-page-design.md`

## Global Constraints

- Mobile `< 1024px` uses flat `#0a1119` surface with `1px var(--ms-line)` dividers, `--ms-fill` controls, `#52d9e6` primary accent, `Outfit` + `Plus Jakarta Sans`, and `useSwipeTabs` horizontal swipe between `Sondaggi` and `Idee`.
- Stay on Firebase Spark plan (no Cloud Functions); all privileged push lookups run in `workers/map-search/src/index.ts`.
- Authoring/modifying `firestore.rules` MUST be delegated to the `firestore-rules-author` specialist subagent.
- Do not commit automatically because the working tree contains uncommitted user changes.

## Review Focus

1. **Corrupted or partial Firestore documents** (missing `responses`, `upvotes`, `comments`, or out-of-range rating values): `parseFeedbackDoc` normalizes defaults or drops invalid docs instead of crashing `FeedbackView`.
2. **Invalid vote values for poll format** (e.g. choice index `9` on a 3-option poll, rating `7`, or unknown verdict): `isValidPollValue` rejects invalid values before writing or counting.
3. **Notification storm on initial app load**: initial `onSnapshot` load records existing timestamps without firing `notifyLocal` for historical responses/ideas/comments, notifying at most once per open unanswered poll via `wasDelivered`.
4. **Phone deep-link `?p=feedback` from system push notification**: `App.tsx` preserves `urlPage === 'feedback'` on mobile startup (alongside `'capsula'`) instead of resetting to `'today'`.
5. **Existing `/meetup-push` regression**: `sendMeetupPush` in `workers/map-search/src/index.ts` queries all `pushTokens` (not filtered to `claims.sub`) so group pushes reach everyone.

---

### Task 1: Shared Feedback Domain Model, Parsing & Push Formatting

**Files:**
- Create: `src/shared/feedback.ts`
- Modify: `src/shared/pushEvents.ts:11`
- Test: `tests/feedback.test.mjs`

**Interfaces:**
- Produces:
  - `FEEDBACK_AREAS: readonly string[]`
  - `VERDICT_OPTIONS: readonly { id: FeedbackVerdict; label: string }[]`
  - `FeedbackPollDoc`, `FeedbackIdeaDoc`, `FeedbackDoc`, `PollFormat`, `IdeaStatus`, `FeedbackPushEvent`
  - `isValidPollValue(poll: Pick<FeedbackPollDoc, 'format' | 'options'>, value: string | number): boolean`
  - `parseFeedbackDoc(id: string, raw: Record<string, unknown>): FeedbackDoc | null`
  - `summarizePoll(poll: FeedbackPollDoc): { total: number; averageRating: number | null; counts: Record<string, number> }`
  - `PushRoute` extended with `'feedback'`

- [x] **Step 1: Write failing unit tests in `tests/feedback.test.mjs`** covering `parseFeedbackDoc`, `isValidPollValue`, `summarizePoll`, and corrupted inputs from Review Focus #1 and #2.
- [x] **Step 2: Run `node --experimental-strip-types --test tests/feedback.test.mjs` and confirm FAIL.**
- [x] **Step 3: Implement `src/shared/feedback.ts` and add `'feedback'` to `PushRoute` in `src/shared/pushEvents.ts`.**
- [x] **Step 4: Run `node --experimental-strip-types --test tests/feedback.test.mjs` and confirm PASS.**

### Task 2: Firestore Security Rules for `feedback/{itemId}`

**Files:**
- Modify: `firestore.rules` (via `firestore-rules-author` subagent)

**Interfaces:**
- Consumes: `FeedbackPollDoc` and `FeedbackIdeaDoc` field constraints from `docs/superpowers/specs/2026-12-04-feedback-page-design.md` §5.1.
- Produces: `match /feedback/{itemId}` in `firestore.rules` enforcing `isParticipant()`, `slots/t1` ownership for poll CRUD & idea `status` changes, per-slot `responses.<mySlot>` updates when `!closed`, and open idea creation/upvoting/commenting (`<= 20` comments).

- [x] **Step 1: Delegate `match /feedback/{itemId}` rules authoring to `firestore-rules-author` subagent.**
- [x] **Step 2: Verify `firestore.rules` syntax and alignment with client payload shapes.**

### Task 3: Cloudflare Worker `POST /feedback-push` & `/meetup-push` Fix

**Files:**
- Modify: `workers/map-search/src/index.ts`

**Interfaces:**
- Consumes: `FeedbackPushPayload`: `{ itemId: string; event: 'new_poll' | 'poll_response' | 'new_idea' | 'idea_comment' | 'idea_status'; slot?: string; commentId?: string }`
- Produces: `POST /feedback-push` JSON `{ sent: number; accepted: number; total: number }` and restored all-participant query in `sendMeetupPush`.

- [x] **Step 1: Remove `where` filter on `claims.sub` in `sendMeetupPush` (`workers/map-search/src/index.ts:190`).**
- [x] **Step 2: Implement `sendFeedbackPush(env, claims, body)` and wire `pathname === '/feedback-push'` in `workers/map-search/src/index.ts`.**
- [x] **Step 3: Verify Worker TypeScript types compile cleanly.**

### Task 4: Client `feedbackService.ts` & Real-Time In-App Notifications

**Files:**
- Create: `src/services/feedbackService.ts`

**Interfaces:**
- Consumes: `src/shared/feedback.ts`, `src/firebase/client.ts`, `src/notify/feed.ts`
- Produces:
  - `useFeedback(mySlot: TravelerSlotId | null, myUid: string): { polls: FeedbackPollDoc[]; ideas: FeedbackIdeaDoc[]; unansweredCount: number; ready: boolean; error: string | null }`
  - `createFeedbackPoll(...)`, `submitPollResponse(...)`, `setFeedbackPollClosed(...)`, `removeFeedbackItem(...)`
  - `createFeedbackIdea(...)`, `toggleIdeaUpvote(...)`, `addIdeaComment(...)`, `setFeedbackIdeaStatus(...)`

- [x] **Step 1: Implement `src/services/feedbackService.ts` with single shared `onSnapshot`, `localStorage` cache (`seul2027:feedback:v1`), `notifyLocal` integration (suppressing historical replay on initial snapshot per Review Focus #3), and fire-and-forget `POST /feedback-push` trigger.**

### Task 5: `FeedbackView.tsx` UI & App Navigation Wiring

**Files:**
- Create: `src/components/FeedbackView.tsx`
- Modify: `src/components/mobile/sections.ts`
- Modify: `src/components/desktop/DesktopSidebar.tsx`
- Modify: `src/components/desktop/DesktopPageHero.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `useFeedback` and actions from `src/services/feedbackService.ts`, `useSwipeTabs` from `src/utils/useSwipeTabs.ts`.
- Produces: Section `'feedback'` wired across mobile nav/search, desktop sidebar/hero, URL deep-link `?p=feedback` (including phone startup per Review Focus #4), and background notification watcher mounted in `App.tsx`.

- [x] **Step 1: Build `src/components/FeedbackView.tsx` with swipeable `Sondaggi` and `Idee` tabs, `t1` poll composer with templates + 3 formats, inline voting + optional note, and idea submission/`+1`/comments/status controls.**
- [x] **Step 2: Register `'feedback'` in `sections.ts`, `DesktopSidebar.tsx`, `DesktopPageHero.tsx`, and `App.tsx` (including background `useFeedback` subscription so `t1` and participants receive live in-app bell alerts on any screen).**

### Task 6: Verification & Review

- [x] **Step 1: Run `node --experimental-strip-types --test tests/feedback.test.mjs`, `npm run test:native`, and `npm run test:changelog`.**
- [x] **Step 2: Run `npm run lint` and `npm run build` and confirm 0 errors.**
