import { kakaoBusRoutes } from './kakaoBusRoutes';
import { googleBusTimetable } from './googleBusTimetable';
import { wttrBackup } from './weatherFallback';
interface Env {
  FIREBASE_PROJECT_ID: string;
  APP_ORIGINS: string;
  SITE_URL: string;
  ALLOWED_EMAILS: string;
  GOOGLE_ROUTES_API_KEY?: string;
  KAKAO_REST_API_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  GEMINI_API_KEY?: string;
}

type Precision = 'place' | 'address' | 'street' | 'area' | 'unknown';
type Hit = { id: string; title: string; address: string; lat: number; lng: number; source: 'kakao' | 'openstreetmap'; precision: Precision; distance?: number };

/** Bisogni da cercare vicino a un punto: codice categoria Kakao oppure parola chiave coreana. */
const NEEDS: Record<string, { code?: string; keyword?: string }> = {
  toilet: { keyword: '화장실' },
  pharmacy: { code: 'PM9' },
  convenience: { code: 'CS2' },
  atm: { keyword: 'ATM' },
  cafe: { code: 'CE7' }
};

async function kakaoNearby(need: { code?: string; keyword?: string }, lat: number, lng: number, key: string): Promise<Hit[]> {
  const common = { x: String(lng), y: String(lat), radius: '800', sort: 'distance', size: '8' };
  const url = need.code
    ? `https://dapi.kakao.com/v2/local/search/category.json?${new URLSearchParams({ ...common, category_group_code: need.code })}`
    : `https://dapi.kakao.com/v2/local/search/keyword.json?${new URLSearchParams({ ...common, query: need.keyword ?? '' })}`;
  const response = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new ProviderError(`kakao:${response.status}`);
  const data = await response.json() as { documents?: Array<Record<string, unknown>> };
  return (data.documents ?? []).flatMap((doc) => {
    const hitLat = Number(doc.y), hitLng = Number(doc.x);
    if (!Number.isFinite(hitLat) || !Number.isFinite(hitLng)) return [];
    const distance = Number(doc.distance);
    return [{
      id: `kakao:${String(doc.id || `${hitLat},${hitLng}`)}`,
      title: String(doc.place_name || ''),
      address: String(doc.road_address_name || doc.address_name || ''),
      lat: hitLat, lng: hitLng, source: 'kakao' as const, precision: 'place' as const,
      ...(Number.isFinite(distance) ? { distance } : {})
    }];
  }).filter((hit) => hit.title);
}
type Claims = { aud: string; iss: string; sub: string; exp: number; iat: number; email?: string; email_verified?: boolean; firebase?: { sign_in_provider?: string } };

type FirebaseJwk = JsonWebKey & { kid?: string };
let cachedKeys: { expiresAt: number; keys: FirebaseJwk[] } | null = null;
const windows = new Map<string, { start: number; count: number }>();
let cachedGoogleToken: { value: string; expiresAt: number } | null = null;
const corsHeaders = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin'
});
const json = (body: unknown, status: number, origin: string) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8' } });

type ServiceAccount = { client_email: string; private_key: string; project_id?: string };
type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};
type FirestoreDocument = { name: string; fields?: Record<string, FirestoreValue> };

function base64Url(value: string | ArrayBuffer): string {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function googleAccessToken(raw: string): Promise<string> {
  if (cachedGoogleToken && cachedGoogleToken.expiresAt > Date.now() + 60_000) return cachedGoogleToken.value;
  const account = JSON.parse(raw) as ServiceAccount;
  if (!account.client_email || !account.private_key) throw new Error('service-account');
  const now = Math.floor(Date.now() / 1000);
  const encodedHeader = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const encodedClaims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const keyBytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const unsigned = `${encodedHeader}.${encodedClaims}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${base64Url(signature)}` })
  });
  if (!response.ok) throw new Error(`oauth:${response.status}`);
  const result = await response.json() as { access_token?: string; expires_in?: number };
  if (!result.access_token) throw new Error('oauth-token');
  cachedGoogleToken = { value: result.access_token, expiresAt: Date.now() + (result.expires_in ?? 3600) * 1000 };
  return result.access_token;
}

const firestoreBase = (projectId: string) => `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
const fieldString = (doc: FirestoreDocument, name: string) => doc.fields?.[name]?.stringValue ?? '';
const fieldNumber = (doc: FirestoreDocument, name: string) => Number(doc.fields?.[name]?.integerValue ?? doc.fields?.[name]?.doubleValue ?? 0);
const fieldBoolean = (doc: FirestoreDocument, name: string) => doc.fields?.[name]?.booleanValue === true;
const documentId = (doc: FirestoreDocument) => doc.name.split('/').pop() ?? '';

async function authorizedJson(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
}

async function preparePushTest(env: Env, claims: Claims, registration: string, deviceId: string) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error('push-not-configured');
  const accessToken = await googleAccessToken(env.FIREBASE_SERVICE_ACCOUNT);
  const id = encodeURIComponent(claims.sub + '_' + registration);
  const res = await authorizedJson(`${firestoreBase(env.FIREBASE_PROJECT_ID)}/pushTokens/${id}`, accessToken);
  if (!res.ok) return null;
  const record = await res.json() as FirestoreDocument;
  const token = fieldString(record, 'token');
  if (!token || fieldString(record, 'uid') !== claims.sub || fieldString(record, 'deviceId') !== deviceId) return null;
  const testId = `push-test-${crypto.randomUUID()}`;
  const title = 'Test notifica Seul 2027';
  const body = 'Questa è una vera notifica inviata dal server al tuo dispositivo.';
  const url = `${env.SITE_URL.replace(/\/?$/, '/')}?p=today`;
  const tag = testId;
  async function send() {
    const response = await authorizedJson(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ message: {
        token,
        android: { priority: 'high', ttl: '300s', notification: { tag } },
        notification: { title, body },
        data: { title, body, url, tag, critical: '0' },
        webpush: { headers: { TTL: '300', Urgency: 'high' }, fcm_options: { link: url } }
      } })
    });
    return { accepted: Number(response.ok), total: 1, testId };
  }
  return { send, testId };
}

async function sendMeetupPush(env: Env, claims: Claims, meetupId: string): Promise<{ sent: number; accepted: number; total: number }> {
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(meetupId)) throw new Error('meetup-id');
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error('push-not-configured');
  const accessToken = await googleAccessToken(env.FIREBASE_SERVICE_ACCOUNT);
  const meetupResponse = await authorizedJson(`${firestoreBase(env.FIREBASE_PROJECT_ID)}/meetups/${encodeURIComponent(meetupId)}`, accessToken);
  if (!meetupResponse.ok) throw new Error(`meetup:${meetupResponse.status}`);
  const meetup = await meetupResponse.json() as FirestoreDocument;
  const authorUid = fieldString(meetup, 'createdBy');
  const createdAt = Date.parse(meetup.fields?.createdAt?.timestampValue ?? '');
  if (authorUid !== claims.sub || !Number.isFinite(createdAt) || createdAt < Date.now() - 10 * 60_000) throw new Error('meetup-owner');

  const logKey = `m-${meetupId}`;
  const logUrl = `${firestoreBase(env.FIREBASE_PROJECT_ID)}/pushLog/${encodeURIComponent(logKey)}`;
  const oldLogResponse = await authorizedJson(logUrl, accessToken);
  const oldLog = oldLogResponse.ok ? await oldLogResponse.json() as FirestoreDocument : null;
  const accepted = new Set((oldLog?.fields?.acceptedIds?.arrayValue?.values ?? []).map((value) => value.stringValue ?? '').filter(Boolean));

  const tokenResponse = await authorizedJson(`${firestoreBase(env.FIREBASE_PROJECT_ID)}:runQuery`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'pushTokens' }],
        select: { fields: [{ fieldPath: 'uid' }, { fieldPath: 'token' }] }
      }
    })
  });
  if (!tokenResponse.ok) throw new Error(`tokens:${tokenResponse.status}`);
  const tokenRows = await tokenResponse.json() as Array<{ document?: FirestoreDocument }>;
  const unique = new Map<string, { id: string; uid: string; token: string }>();
  for (const row of tokenRows) {
    if (!row.document) continue;
    const token = fieldString(row.document, 'token');
    if (token && !unique.has(token)) unique.set(token, { id: documentId(row.document), uid: fieldString(row.document, 'uid'), token });
  }
  const activeIds = new Set([...unique.values()].map((entry) => entry.id));
  for (const id of accepted) if (!activeIds.has(id)) accepted.delete(id);

  const label = fieldString(meetup, 'label') || 'Punto indicato nell’app';
  const at = fieldNumber(meetup, 'at');
  const fixed = fieldBoolean(meetup, 'fixed');
  const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).format(new Date(at));
  const appUrl = `${env.SITE_URL.replace(/\/?$/, '/')}?p=group`;
  const ttl = fixed ? 86_400 : Math.min(86_400, Math.max(3_600, Math.floor((at - Date.now()) / 1000) + 7_200));
  let sentNow = 0;
  const removed = new Set<string>();
  for (const entry of unique.values()) {
    if (accepted.has(entry.id)) continue;
    const author = entry.uid === authorUid;
    const title = author ? 'Ritrovo inviato al gruppo' : fixed ? 'Nuovo punto fisso urgente' : 'Nuovo ritrovo urgente';
    const body = author
      ? `${label}${fixed ? '' : ` alle ${time}`}: gli altri partecipanti sono stati avvisati.`
      : fixed ? label : `${label} alle ${time}`;
    const response = await authorizedJson(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ message: {
        token: entry.token,
        notification: { title, body },
        data: { title, body, url: appUrl, tag: author ? `${logKey}-confirm` : logKey, critical: author ? '0' : '1' },
        android: { priority: 'HIGH' },
        webpush: { headers: { TTL: String(ttl), Urgency: 'high' }, fcm_options: { link: appUrl } }
      } })
    });
    if (response.ok) {
      accepted.add(entry.id);
      sentNow += 1;
    } else {
      const detail = await response.text();
      const dead = response.status === 404 || detail.includes('UNREGISTERED') || detail.includes('INVALID_ARGUMENT');
      if (dead) {
        removed.add(entry.id);
        await authorizedJson(`${firestoreBase(env.FIREBASE_PROJECT_ID)}/pushTokens/${encodeURIComponent(entry.id)}`, accessToken, { method: 'DELETE' }).catch(() => undefined);
      }
      console.warn('Meetup push rejected by FCM', { status: response.status, author, deadToken: dead });
    }
  }

  const values = [...accepted].map((id) => ({ stringValue: id }));
  const logResponse = await authorizedJson(logUrl, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ fields: {
      at: { integerValue: String(Date.now()) },
      via: { stringValue: 'cloudflare-worker' },
      acceptedIds: { arrayValue: { values } },
      sent: { integerValue: String(accepted.size) },
      total: { integerValue: String(unique.size - removed.size) }
    } })
  });
  if (!logResponse.ok) throw new Error(`push-log:${logResponse.status}`);
  return { sent: sentNow, accepted: accepted.size, total: unique.size - removed.size };
}

async function sendFeedbackPush(
  env: Env,
  claims: Claims,
  body: Record<string, unknown>
): Promise<{ sent: number; accepted: number; total: number }> {
  const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
  const event = typeof body.event === 'string' ? body.event : '';
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(itemId)) throw new Error('feedback-id');
  if (!['new_poll', 'poll_response', 'new_idea', 'idea_comment', 'idea_status'].includes(event)) {
    throw new Error('feedback-event');
  }
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error('push-not-configured');

  const accessToken = await googleAccessToken(env.FIREBASE_SERVICE_ACCOUNT);
  const base = firestoreBase(env.FIREBASE_PROJECT_ID);

  const [slot1Res, fbRes, profileRes] = await Promise.all([
    authorizedJson(`${base}/slots/t1`, accessToken),
    authorizedJson(`${base}/feedback/${encodeURIComponent(itemId)}`, accessToken),
    authorizedJson(`${base}/profiles/${encodeURIComponent(claims.sub)}`, accessToken)
  ]);

  if (!slot1Res.ok) throw new Error(`slot1:${slot1Res.status}`);
  if (!fbRes.ok) throw new Error(`feedback:${fbRes.status}`);

  const slot1Doc = (await slot1Res.json()) as FirestoreDocument;
  const fbDoc = (await fbRes.json()) as FirestoreDocument;
  const profileDoc = profileRes.ok ? ((await profileRes.json()) as FirestoreDocument) : null;

  const t1Uid = fieldString(slot1Doc, 'uid');
  if (!t1Uid) throw new Error('slot1-empty');

  const senderName =
    (profileDoc && (fieldString(profileDoc, 'firstName') || fieldString(profileDoc, 'displayName'))) ||
    (claims.email ? claims.email.split('@')[0] : 'Un partecipante');

  const kind = fieldString(fbDoc, 'kind');
  const now = Date.now();
  const recentFloor = now - 10 * 60_000;

  let title = '';
  let pushBody = '';
  let logKey = '';
  let tag = '';
  let singleTargetUid: string | null = null;
  let allExceptUid: string | null = null;

  if (event === 'new_poll') {
    const createdBy = fieldString(fbDoc, 'createdBy');
    const createdAt = fieldNumber(fbDoc, 'createdAt');
    if (kind !== 'poll' || createdBy !== claims.sub || claims.sub !== t1Uid || createdAt < recentFloor) {
      throw new Error('feedback-poll-owner');
    }
    const area = fieldString(fbDoc, 'area');
    const question = fieldString(fbDoc, 'question');
    title = area ? `Nuovo sondaggio · ${area}` : 'Nuovo sondaggio sull’app';
    pushBody = question.slice(0, 120) || 'Apri Feedback per rispondere.';
    logKey = `fb-poll-new-${itemId}`;
    tag = `fb-poll-${itemId}`;
    allExceptUid = claims.sub;
  } else if (event === 'poll_response') {
    const slot = typeof body.slot === 'string' ? body.slot : '';
    if (kind !== 'poll' || !['t1', 't2', 't3', 't4'].includes(slot)) throw new Error('feedback-slot');
    const respFields = fbDoc.fields?.responses?.mapValue?.fields?.[slot]?.mapValue?.fields;
    const respUid = respFields?.uid?.stringValue ?? '';
    const respAt = Number(respFields?.updatedAt?.integerValue ?? respFields?.updatedAt?.doubleValue ?? 0);
    if (respUid !== claims.sub || respAt < recentFloor) throw new Error('feedback-resp-owner');
    if (claims.sub === t1Uid) return { sent: 0, accepted: 0, total: 0 };

    const question = fieldString(fbDoc, 'question');
    const note = (respFields?.note?.stringValue ?? '').trim();
    title = `${senderName} ha risposto al sondaggio`;
    pushBody = note ? `“${note.slice(0, 80)}” · ${question.slice(0, 50)}` : question.slice(0, 120);
    logKey = `fb-resp-${itemId}-${slot}-${Math.floor(respAt / 1000)}`;
    tag = `fb-poll-${itemId}`;
    singleTargetUid = t1Uid;
  } else if (event === 'new_idea') {
    const createdBy = fieldString(fbDoc, 'createdBy');
    const createdAt = fieldNumber(fbDoc, 'createdAt');
    if (kind !== 'idea' || createdBy !== claims.sub || createdAt < recentFloor) {
      throw new Error('feedback-idea-owner');
    }
    if (claims.sub === t1Uid) return { sent: 0, accepted: 0, total: 0 };
    const area = fieldString(fbDoc, 'area');
    title = `${senderName} ha proposto un’idea${area ? ` (${area})` : ''}`;
    pushBody = fieldString(fbDoc, 'title').slice(0, 120);
    logKey = `fb-idea-${itemId}`;
    tag = `fb-idea-${itemId}`;
    singleTargetUid = t1Uid;
  } else if (event === 'idea_comment') {
    const commentId = typeof body.commentId === 'string' ? body.commentId.trim() : '';
    if (kind !== 'idea' || !commentId) throw new Error('feedback-comment');
    const list = fbDoc.fields?.comments?.arrayValue?.values ?? [];
    const found = list.find((v) => v.mapValue?.fields?.id?.stringValue === commentId)?.mapValue?.fields;
    const cUid = found?.uid?.stringValue ?? '';
    const cAt = Number(found?.createdAt?.integerValue ?? found?.createdAt?.doubleValue ?? 0);
    const cText = (found?.text?.stringValue ?? '').trim();
    if (!found || cUid !== claims.sub || cAt < recentFloor) throw new Error('feedback-comment-owner');

    const ideaAuthor = fieldString(fbDoc, 'createdBy');
    const ideaTitle = fieldString(fbDoc, 'title');
    if (claims.sub !== t1Uid) {
      singleTargetUid = t1Uid;
      title = `${senderName} ha commentato “${ideaTitle.slice(0, 40)}”`;
    } else if (ideaAuthor && ideaAuthor !== t1Uid) {
      singleTargetUid = ideaAuthor;
      title = `${senderName} ha risposto alla tua idea`;
    } else {
      return { sent: 0, accepted: 0, total: 0 };
    }
    pushBody = cText.slice(0, 120);
    logKey = `fb-cmt-${itemId}-${commentId}`;
    tag = `fb-idea-${itemId}`;
  } else if (event === 'idea_status') {
    const updatedAt = fieldNumber(fbDoc, 'updatedAt');
    const status = fieldString(fbDoc, 'status');
    const ideaAuthor = fieldString(fbDoc, 'createdBy');
    if (kind !== 'idea' || claims.sub !== t1Uid || updatedAt < recentFloor) {
      throw new Error('feedback-status-owner');
    }
    if (!ideaAuthor || ideaAuthor === t1Uid || (status !== 'planned' && status !== 'done')) {
      return { sent: 0, accepted: 0, total: 0 };
    }
    const statusLabel = status === 'done' ? 'Fatta' : 'In corso';
    title = `La tua idea è “${statusLabel}”`;
    pushBody = fieldString(fbDoc, 'title').slice(0, 120);
    logKey = `fb-st-${itemId}-${status}`;
    tag = `fb-idea-${itemId}`;
    singleTargetUid = ideaAuthor;
  }

  const logUrl = `${base}/pushLog/${encodeURIComponent(logKey)}`;
  const oldLogRes = await authorizedJson(logUrl, accessToken);
  const oldLog = oldLogRes.ok ? ((await oldLogRes.json()) as FirestoreDocument) : null;
  const accepted = new Set(
    (oldLog?.fields?.acceptedIds?.arrayValue?.values ?? []).map((v) => v.stringValue ?? '').filter(Boolean)
  );

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'pushTokens' }],
    select: { fields: [{ fieldPath: 'uid' }, { fieldPath: 'token' }, { fieldPath: 'prefs' }] }
  };
  if (singleTargetUid) {
    structuredQuery.where = {
      fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: singleTargetUid } }
    };
  }

  const tokenRes = await authorizedJson(`${base}:runQuery`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ structuredQuery })
  });
  if (!tokenRes.ok) throw new Error(`tokens:${tokenRes.status}`);
  const tokenRows = (await tokenRes.json()) as Array<{ document?: FirestoreDocument }>;
  const unique = new Map<string, { id: string; uid: string; token: string }>();

  for (const row of tokenRows) {
    if (!row.document) continue;
    const uid = fieldString(row.document, 'uid');
    if (!uid) continue;
    if (allExceptUid && uid === allExceptUid) continue;
    if (singleTargetUid && uid !== singleTargetUid) continue;
    const groupPref = row.document.fields?.prefs?.mapValue?.fields?.group?.booleanValue;
    if (groupPref === false) continue;
    const token = fieldString(row.document, 'token');
    if (token && !unique.has(token)) {
      unique.set(token, { id: documentId(row.document), uid, token });
    }
  }

  const activeIds = new Set([...unique.values()].map((e) => e.id));
  for (const id of accepted) if (!activeIds.has(id)) accepted.delete(id);

  const appUrl = `${env.SITE_URL.replace(/\/?$/, '/')}?p=feedback`;
  let sentNow = 0;
  const removed = new Set<string>();

  for (const entry of unique.values()) {
    if (accepted.has(entry.id)) continue;
    const response = await authorizedJson(
      `https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          message: {
            token: entry.token,
            notification: { title, body: pushBody },
            data: { title, body: pushBody, url: appUrl, tag, critical: '0' },
            android: { priority: 'HIGH' },
            webpush: { headers: { TTL: '86400', Urgency: 'high' }, fcm_options: { link: appUrl } }
          }
        })
      }
    );
    if (response.ok) {
      accepted.add(entry.id);
      sentNow += 1;
    } else {
      const detail = await response.text();
      const dead = response.status === 404 || detail.includes('UNREGISTERED') || detail.includes('INVALID_ARGUMENT');
      if (dead) {
        removed.add(entry.id);
        await authorizedJson(`${base}/pushTokens/${encodeURIComponent(entry.id)}`, accessToken, {
          method: 'DELETE'
        }).catch(() => undefined);
      }
    }
  }

  const values = [...accepted].map((id) => ({ stringValue: id }));
  await authorizedJson(logUrl, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({
      fields: {
        at: { integerValue: String(now) },
        via: { stringValue: 'cloudflare-worker-feedback' },
        acceptedIds: { arrayValue: { values } },
        sent: { integerValue: String(accepted.size) },
        total: { integerValue: String(unique.size - removed.size) }
      }
    })
  });

  return { sent: sentNow, accepted: accepted.size, total: unique.size - removed.size };
}

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
}

async function firebaseClaims(token: string, projectId: string): Promise<Claims> {
  const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');
  if (!encodedHeader || !encodedPayload || !encodedSignature) throw new Error('token');
  const header = decodePart(encodedHeader) as { alg?: string; kid?: string };
  if (header.alg !== 'RS256' || !header.kid) throw new Error('token');
  if (!cachedKeys || cachedKeys.expiresAt < Date.now()) {
    const response = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    if (!response.ok) throw new Error('keys');
    const data = await response.json() as { keys: FirebaseJwk[] };
    cachedKeys = { keys: data.keys, expiresAt: Date.now() + 50 * 60_000 };
  }
  const jwk = cachedKeys.keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error('key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const data = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
  const signature = Uint8Array.from(atob(encodedSignature.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data)) throw new Error('signature');
  const claims = decodePart(encodedPayload) as unknown as Claims;
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}` || !claims.sub || claims.sub.length > 128 || claims.exp <= now || claims.iat > now + 60) throw new Error('claims');
  if (!claims.email || claims.email_verified !== true || claims.firebase?.sign_in_provider !== 'google.com') throw new Error('account');
  return claims;
}

function variants(query: string): string[] {
  const romanized = query.replace(/([a-z])dong-(gil|ro)\b/gi, '$1-dong-$2');
  return [...new Set([query, romanized])];
}
/** Indirizzo stradale: romanizzato ("110 Sejong-daero") o coreano ("세종대로 110", "서울 중구 세종대로 110"), oppure a lotto ("동교동 160-1"). */
function addressQuery(q: string) {
  return (
    /^\d+(?:-\d+)?\s+.+-[a-z]*(?:ro|gil)\b/i.test(q) ||
    /(?:로|길)\s*\d+(?:-\d+)?(?:\s|$)/.test(q) ||
    /(?:동|리|가)\s+\d+(?:-\d+)?(?:\s|$)/.test(q)
  );
}
function kakaoHits(data: { documents?: Array<Record<string, unknown>> }, q: string, isAddress: boolean): Hit[] {
  return (data.documents ?? []).flatMap((doc) => {
    const lat = Number(doc.y), lng = Number(doc.x);
    const road = doc.road_address as Record<string, unknown> | null;
    const number = road?.main_building_no ? `${road.main_building_no}${road.sub_building_no && road.sub_building_no !== '0' ? `-${road.sub_building_no}` : ''}` : '';
    const requested = q.match(/(?:^|\s)(\d+(?:-\d+)?)(?=\s|$)/)?.[1];
    const precision: Precision = !isAddress ? 'place' : requested && number === requested ? 'address' : doc.address_type === 'ROAD_ADDR' ? 'street' : 'area';
    const address = String(road?.address_name || doc.address_name || '');
    const title = String(doc.place_name || road?.building_name || address || q);
    if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    return [{ id: `kakao:${String(doc.id || `${lat},${lng}`)}`, title, address, lat, lng, source: 'kakao' as const, precision }];
  });
}
/** Errore del fornitore: il messaggio è solo stato e tipo (es. "kakao:403:NotAuthorizedError"), mai la query o la chiave. */
class ProviderError extends Error {}
const AUTH_ERRORS = new Set(['token', 'keys', 'key', 'signature', 'claims', 'account']);

async function kakaoSearch(q: string, key: string, isAddress: boolean): Promise<Hit[]> {
  const endpoint = isAddress ? 'address' : 'keyword';
  const response = await fetch(`https://dapi.kakao.com/v2/local/search/${endpoint}.json?${new URLSearchParams({ query: q, size: '5' })}`, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(7000) });
  if (!response.ok) {
    // Kakao returns a small JSON error object (usually `code` and `msg`).
    // Log only those fields: never log the search query or request headers/key.
    let providerCode: number | string | undefined;
    let providerMessage: string | undefined;
    try {
      const body = await response.text();
      const detail = JSON.parse(body) as { code?: unknown; msg?: unknown; errorType?: unknown; message?: unknown };
      if (typeof detail.code === 'number') providerCode = detail.code;
      else if (typeof detail.errorType === 'string') providerCode = detail.errorType.slice(0, 60);
      const text = typeof detail.msg === 'string' ? detail.msg : typeof detail.message === 'string' ? detail.message : undefined;
      // Con una chiave sbagliata Kakao la ripete nel messaggio ("appKey(…) does not exist"): la si oscura sempre
      if (text) providerMessage = text.replace(/appKey\([^)]*\)/gi, 'appKey(***)').replace(/[0-9a-f]{32}/gi, '***').slice(0, 160);
    } catch {
      // A non-JSON provider response still leaves status as useful diagnostic data.
    }
    console.warn('Map search provider returned HTTP error', {
      provider: 'kakao',
      status: response.status,
      ...(providerCode === undefined ? {} : { providerCode }),
      ...(providerMessage === undefined ? {} : { providerMessage })
    });
    throw new ProviderError(`kakao:${response.status}${providerCode !== undefined ? `:${providerCode}` : ''}`);
  }
  return kakaoHits(await response.json() as { documents?: Array<Record<string, unknown>> }, q, isAddress);
}
const GEMINI_MODEL = 'gemini-2.5-flash';
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LEN = 2_000_000;

interface VisionGroupProfile {
  name: string;
  diet: string;
  allergies: string;
}

const MENU_SCHEMA = {
  type: 'OBJECT',
  properties: {
    restaurantHint: { type: 'STRING' },
    currency: { type: 'STRING', enum: ['KRW', 'CNY', 'EUR'] },
    notes: { type: 'STRING' },
    dishes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          original: { type: 'STRING' },
          italian: { type: 'STRING' },
          description: { type: 'STRING' },
          price: { type: 'NUMBER' },
          spicy: { type: 'STRING', enum: ['none', 'mild', 'hot'] },
          allergens: { type: 'ARRAY', items: { type: 'STRING' } },
          warnings: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                person: { type: 'STRING' },
                reason: { type: 'STRING' },
                severity: { type: 'STRING', enum: ['high', 'medium'] }
              },
              required: ['person', 'reason', 'severity']
            }
          }
        },
        required: ['original', 'italian', 'description', 'allergens', 'warnings']
      }
    }
  },
  required: ['dishes']
};

const RECEIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    amount: { type: 'NUMBER' },
    currency: { type: 'STRING', enum: ['KRW', 'CNY', 'EUR'] },
    category: { type: 'STRING', enum: ['food', 'transport', 'activity', 'shopping', 'accommodation', 'other'] },
    date: { type: 'STRING' },
    itemsSummary: { type: 'STRING' },
    confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] }
  },
  required: ['title', 'amount', 'currency', 'category', 'confidence']
};

async function callGeminiVision(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
  prompt: string,
  schema: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: imageBase64 } }
            ]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature: 0.1
        }
      }),
      signal: AbortSignal.timeout(24_000)
    }
  );
  if (!response.ok) {
    console.warn('Gemini vision returned HTTP error', { status: response.status });
    throw new ProviderError(`gemini:${response.status}`);
  }
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new ProviderError('gemini:empty');
  return JSON.parse(rawText) as Record<string, unknown>;
}

async function handleVisionScan(env: Env, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('vision-not-configured');
  const kind = body.kind === 'menu' || body.kind === 'receipt' ? body.kind : null;
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' && ALLOWED_MIME.has(body.mimeType) ? body.mimeType : '';
  if (!kind || !imageBase64 || !mimeType) throw new Error('vision-bad-request');
  if (imageBase64.length > MAX_BASE64_LEN) throw new Error('vision-too-large');

  if (kind === 'menu') {
    const lang = body.lang === 'zh' ? 'zh' : 'ko';
    const rawProfiles = Array.isArray(body.groupProfiles) ? body.groupProfiles : [];
    const cleanPromptField = (v: unknown, max: number) => String(v ?? '').replace(/[\r\n\t"]+/g, ' ').trim().slice(0, max);
    const profiles: VisionGroupProfile[] = rawProfiles
      .slice(0, 6)
      .map((item) => {
        const p = item as Record<string, unknown>;
        return {
          name: cleanPromptField(p?.name, 40),
          diet: cleanPromptField(p?.diet, 80),
          allergies: cleanPromptField(p?.allergies, 160)
        };
      })
      .filter((p) => p.name);
    const profilesText = profiles.length
      ? profiles
          .map((p) => `- ${p.name}: dieta="${p.diet || 'nessuna'}", allergie="${p.allergies || 'nessuna'}"`)
          .join('\n')
      : '- Nessuna restrizione specificata';
    const langName = lang === 'zh' ? 'cinese semplificato (Pechino)' : 'coreano (Seul)';
    const prompt = [
      `Sei un assistente culinario per un gruppo di amici italiani in viaggio. Analizza la foto di questo menu in ${langName}.`,
      'Estrai fino a 20 piatti principali leggibili. Per ciascun piatto fornisci:',
      '- original: testo originale esatto dal menu (senza prezzo)',
      '- italian: nome chiaro in italiano',
      '- description: una breve frase in italiano che spiega cos’è e gli ingredienti tipici (inclusi brodi/salse nascoste come brodo di acciughe, strutto, salsa di soia o d’ostrica)',
      '- price: numero intero o decimale se leggibile (es. 14000 per ₩14,000), altrimenti ometti',
      '- spicy: "none", "mild" o "hot"',
      '- allergens: elenco breve di allergeni tipici in italiano (es. "glutine", "soia", "pesce", "crostacei", "arachidi", "sesamo", "uova", "latte", "maiale")',
      '- warnings: incrocia il piatto con questi profili del gruppo e segnala SOLO i conflitti reali o probabili (severity "high" per allergie o ingredienti certi, "medium" per possibili tracce/brodi):',
      profilesText,
      'Rispondi solo con il JSON richiesto. Tutto il testo descrittivo deve essere in italiano naturale.'
    ].join('\n');

    const data = await callGeminiVision(apiKey, imageBase64, mimeType, prompt, MENU_SCHEMA);
    const dishes = Array.isArray(data.dishes) ? data.dishes : [];
    return {
      kind: 'menu',
      lang,
      ...(typeof data.restaurantHint === 'string' && data.restaurantHint.trim() ? { restaurantHint: data.restaurantHint.trim().slice(0, 80) } : {}),
      ...(data.currency === 'KRW' || data.currency === 'CNY' || data.currency === 'EUR' ? { currency: data.currency } : { currency: lang === 'zh' ? 'CNY' : 'KRW' }),
      ...(typeof data.notes === 'string' && data.notes.trim() ? { notes: data.notes.trim().slice(0, 240) } : {}),
      dishes: dishes.slice(0, 24)
    };
  }

  const defaultDate = typeof body.defaultDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate) ? body.defaultDate : '';
  const currencyHint = body.currencyHint === 'KRW' || body.currencyHint === 'CNY' || body.currencyHint === 'EUR' ? body.currencyHint : 'KRW';
  const prompt = [
    'Estrai i dati principali da questo scontrino o ricevuta di pagamento per registrare una spesa di viaggio.',
    `Valuta probabile se non esplicita: ${currencyHint}. Data di riferimento se non leggibile: ${defaultDate || 'non indicata'}.`,
    'Regole:',
    '- title: nome breve e leggibile del negozio/ristorante o tipo di spesa in italiano (es. "GS25 Minimarket", "BBQ Hongdae", "Taxi Pechino"), max 50 caratteri.',
    '- amount: totale FINALE pagato come numero positivo (attenzione ai separatori delle migliaia in Corea: 48,500 KRW = 48500).',
    '- currency: "KRW" (won coreani, ₩/원), "CNY" (yuan cinesi, ¥/元/RMB), o "EUR" (€).',
    '- category: scegli una tra "food", "transport", "activity", "shopping", "accommodation", "other".',
    '- date: formato "YYYY-MM-DD" solo se chiaramente leggibile sullo scontrino, altrimenti stringa vuota.',
    '- itemsSummary: breve riepilogo in italiano delle voci principali (max 120 caratteri), se leggibili.',
    '- confidence: "high" se totale e valuta sono chiarissimi, "medium" se parzialmente sfocato, "low" se incerto.',
    'Rispondi solo con il JSON richiesto.'
  ].join('\n');

  const data = await callGeminiVision(apiKey, imageBase64, mimeType, prompt, RECEIPT_SCHEMA);
  const amount = Number(data.amount);
  const currency = data.currency === 'KRW' || data.currency === 'CNY' || data.currency === 'EUR' ? data.currency : currencyHint;
  const validCats = new Set(['food', 'transport', 'activity', 'shopping', 'accommodation', 'other']);
  const category = typeof data.category === 'string' && validCats.has(data.category) ? data.category : 'other';
  const rawDate = typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date.trim()) ? data.date.trim() : undefined;
  const confidence = data.confidence === 'high' || data.confidence === 'medium' || data.confidence === 'low' ? data.confidence : 'medium';

  return {
    kind: 'receipt',
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim().slice(0, 60) : 'Spesa da scontrino',
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    currency,
    category,
    ...(rawDate ? { date: rawDate } : {}),
    ...(typeof data.itemsSummary === 'string' && data.itemsSummary.trim() ? { itemsSummary: data.itemsSummary.trim().slice(0, 140) } : {}),
    confidence
  };
}

type ExecutionContextLike = { waitUntil(promise: Promise<unknown>): void };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    const origin = request.headers.get('Origin') || '';
    const origins = env.APP_ORIGINS.split(',').map((item) => item.trim());
    if (!origins.includes(origin)) {
      console.warn('Map search request rejected: origin is not allowlisted');
      return new Response('Origin not allowed', { status: 403 });
    }
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);
    try {
      const authorization = request.headers.get('Authorization') || '';
      const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
      const claims = await firebaseClaims(token, env.FIREBASE_PROJECT_ID);
      const allowed = (env.ALLOWED_EMAILS || '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
      const email = claims.email!.toLowerCase();
      if (!allowed.length || !allowed.includes(email)) return json({ error: 'Not a trip participant' }, 403, origin);
      const now = Date.now(), window = windows.get(claims.sub);
      if (windows.size > 100) {
        for (const [k, v] of windows) {
          if (now - v.start >= 60_000) windows.delete(k);
        }
      }
      if (window && now - window.start < 60_000 && window.count >= 12) return json({ error: 'Rate limit' }, 429, origin);
      windows.set(claims.sub, !window || now - window.start >= 60_000 ? { start: now, count: 1 } : { ...window, count: window.count + 1 });
      const body = await request.json() as Record<string, unknown>;
      if (new URL(request.url).pathname === '/weather-fallback') {
        if (typeof body.locationId !== 'string' || !['seoul', 'incheon', 'suwon', 'beijing'].includes(body.locationId)) {
          return json({ error: 'Unknown weather location' }, 400, origin);
        }
        try {
          const data = await wttrBackup(body.locationId, request.url);
          return json({ data, source: 'wttr.in' }, 200, origin);
        } catch {
          return json({ error: 'Weather backup unavailable' }, 502, origin);
        }
      }
      if (new URL(request.url).pathname === '/bus-timetable') {
        if (!env.GOOGLE_ROUTES_API_KEY) return json({ error: 'Orari Google non configurati' }, 503, origin);
        const { a, b, c, d, pref, time, arrive } = body;
        const coordinate = (value: unknown, min: number, max: number) =>
          typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
        if (!coordinate(a, 33, 39) || !coordinate(c, 33, 39) ||
            !coordinate(b, 124, 132) || !coordinate(d, 124, 132) ||
            !['', 'LESS_WALKING', 'FEWER_TRANSFERS'].includes(pref as string) ||
            typeof time !== 'number' || !Number.isFinite(time) ||
            time < Date.now() - 7 * 86400000 || time > Date.now() + 100 * 86400000 ||
            typeof arrive !== 'boolean') return json({ error: 'Richiesta non valida' }, 400, origin);
        try {
          const options = await googleBusTimetable(env.GOOGLE_ROUTES_API_KEY, { lat: a as number, lng: b as number },
            { lat: c as number, lng: d as number }, time, arrive, pref as '' | 'LESS_WALKING' | 'FEWER_TRANSFERS');
          return json({ options, source: 'Google Routes', realtime: false }, 200, origin);
        } catch (error) {
          console.warn('Bus timetable provider unavailable', { message: error instanceof Error ? error.message : 'Unknown error' });
          return json({ error: 'Orari bus non disponibili' }, 502, origin);
        }
      }
      if (new URL(request.url).pathname === '/bus-routes') {
        const { a, b, c, d, pref } = body;
        const valid = (n: unknown, min: number, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
        if (!valid(a, 33, 39) || !valid(c, 33, 39) || !valid(b, 124, 132) || !valid(d, 124, 132) ||
            !['', 'LESS_WALKING', 'FEWER_TRANSFERS'].includes(String(pref))) return json({ error: 'Invalid route' }, 400, origin);
        if (body.provider === 'kakao') {
          if (!env.KAKAO_REST_API_KEY) return json({ error: 'Kakao unavailable' }, 503, origin);
          const query = new URLSearchParams({start_x:String(b), start_y:String(a), end_x:String(d), end_y:String(c)});
          const result = await kakaoBusRoutes(env.KAKAO_REST_API_KEY, query);
          return json(result.body, result.status, origin);
        }
        return json({error:'Unknown provider'},400,origin);
      }
      if (new URL(request.url).pathname.endsWith('/tts')) {
        const text = typeof body.text === 'string' ? body.text.trim().slice(0, 200) : '';
        const tl = body.lang === 'zh' ? 'zh-CN' : 'ko';
        if (!text) return json({ error: 'Bad request' }, 400, origin);
        const upstream = await fetch(
          `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`,
          { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8_000) }
        );
        if (!upstream.ok) return json({ error: 'TTS failed' }, 502, origin);
        return new Response(upstream.body, {
          status: 200,
          headers: { ...corsHeaders(origin), 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' }
        });
      }
      if (new URL(request.url).pathname.endsWith('/vision-scan')) {
        const result = await handleVisionScan(env, body);
        console.info('Vision scan completed', { kind: result.kind });
        return json(result, 200, origin);
      }
      const path = new URL(request.url).pathname;
      if (path === '/push-test' || path === '/device-push-test') {
        // Legacy clients omit both identifiers. Never guess which phone made the request.
        if (path === '/push-test' && !body.registration && !body.deviceId) {
          return json({ error: 'Update required', code: 'CLIENT_UPDATE_REQUIRED' }, 426, origin);
        }
        if (typeof body.registration !== 'string' || !/^[a-f0-9]{32}$/.test(body.registration)
          || typeof body.deviceId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(body.deviceId)) {
          return json({ error: 'Device required' }, 400, origin);
        }
        const target = await preparePushTest(env, claims, body.registration, body.deviceId);
        if (!target) return json({ error: 'Device unavailable' }, 409, origin);
        const delaySeconds = Math.min(10, Math.max(0, Number(body.delaySeconds) || 0));
        if (delaySeconds > 0) {
          const { testId } = target;
          ctx.waitUntil((async () => {
            await new Promise((resolve) => setTimeout(resolve, delaySeconds * 1000));
            const result = await target.send();
            console.info('Delayed push test completed', { acceptedDevices: result.accepted, registeredDevices: result.total });
          })());
          return json({ accepted: 0, total: 1, testId, scheduled: true }, 202, origin);
        }
        const result = await target.send();
        console.info('Push test completed', { acceptedDevices: result.accepted, registeredDevices: result.total });
        return json(result, result.accepted === result.total && result.total > 0 ? 200 : 503, origin);
      }
      if (new URL(request.url).pathname.endsWith('/meetup-push')) {
        if (typeof body.meetupId !== 'string') return json({ error: 'Bad request' }, 400, origin);
        const result = await sendMeetupPush(env, claims, body.meetupId);
        console.info('Meetup push completed', { sentNow: result.sent, acceptedDevices: result.accepted, registeredDevices: result.total });
        return json(result, result.accepted === result.total ? 200 : 503, origin);
      }
      if (new URL(request.url).pathname.endsWith('/feedback-push')) {
        const result = await sendFeedbackPush(env, claims, body);
        console.info('Feedback push completed', { sentNow: result.sent, acceptedDevices: result.accepted, registeredDevices: result.total });
        return json(result, 200, origin);
      }
      if (typeof body.need === 'string') {
        // Ricerca per bisogno: solo punti in Corea, solo bisogni dell'elenco
        const need = NEEDS[body.need];
        const lat = Number(body.lat), lng = Number(body.lng);
        if (!need || !(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) return json({ error: 'Bad request' }, 400, origin);
        const nearbyKey = env.KAKAO_REST_API_KEY?.trim();
        if (!nearbyKey) return json({ hits: [], providers: [], providerConfigured: false, providerErrors: [] }, 200, origin);
        try {
          const found = await kakaoNearby(need, lat, lng, nearbyKey);
          console.info('Map nearby request completed', { need: body.need, resultCount: found.length });
          return json({ hits: found, providers: found.length ? ['kakao'] : [], providerConfigured: true, providerErrors: [] }, 200, origin);
        } catch (error) {
          const reason = error instanceof ProviderError ? error.message : 'kakao:network';
          console.warn('Map nearby request failed', { reason });
          return json({ hits: [], providers: [], providerConfigured: true, providerErrors: [reason] }, 200, origin);
        }
      }
      const query = typeof body.query === 'string' ? body.query.normalize('NFKC').replace(/[‐‑‒–—]/g, '-').replace(/[\s,]+/g, ' ').trim().slice(0, 160) : '';
      if (query.length < 3) return json({ error: 'Enter at least 3 characters' }, 400, origin);
      const isAddress = addressQuery(query);
      const key = env.KAKAO_REST_API_KEY?.trim();
      const searches = key
        ? [
            ...(isAddress ? variants(query).map((q) => kakaoSearch(q, key, true)) : []),
            kakaoSearch(query, key, false)
          ]
        : [];
      const sets = await Promise.allSettled(searches);
      const hits = sets.flatMap((set) => set.status === 'fulfilled' ? set.value : []);
      const providerErrors = [...new Set(sets.flatMap((set) => set.status === 'rejected' ? [set.reason instanceof ProviderError ? set.reason.message : 'kakao:network'] : []))];
      console.info('Map search request completed', {
        providerConfigured: Boolean(env.KAKAO_REST_API_KEY),
        queryKind: isAddress ? 'road-address' : 'place',
        providerRequests: searches.length,
        successfulRequests: sets.filter((set) => set.status === 'fulfilled').length,
        resultCount: hits.length,
        ...(providerErrors.length ? { providerErrors } : {})
      });
      const unique: Hit[] = [];
      for (const hit of hits) {
        const index = unique.findIndex((item) => Math.hypot((item.lat - hit.lat) * 111320, (item.lng - hit.lng) * 88000) < 25);
        if (index < 0) unique.push(hit);
        else if (hit.precision === 'address' && unique[index].precision !== 'address') unique[index] = hit;
      }
      // providerErrors e providerConfigured aiutano l'app (e chi fa debug) a capire perché Kakao non risponde
      return json({ hits: unique.slice(0, 10), providers: [...new Set(hits.map((hit) => hit.source))], providerConfigured: Boolean(key), providerErrors }, 200, origin);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown';
      console.warn('Map search request rejected or failed', { reason });
      if (AUTH_ERRORS.has(reason)) return json({ error: 'Not signed in' }, 401, origin);
      if (reason === 'meetup-id' || reason === 'meetup-owner') return json({ error: 'Meetup not available' }, 403, origin);
      if (reason === 'push-not-configured' || reason === 'service-account') return json({ error: 'Push service not configured' }, 503, origin);
      if (reason === 'vision-not-configured') return json({ error: 'vision-not-configured' }, 503, origin);
      if (reason === 'vision-too-large') return json({ error: 'Image too large' }, 413, origin);
      if (reason === 'vision-bad-request') return json({ error: 'Bad request' }, 400, origin);
      if (error instanceof ProviderError) return json({ error: 'Upstream AI error' }, 502, origin);
      if (error instanceof SyntaxError) return json({ error: 'Bad request' }, 400, origin);
      return json({ error: 'Search failed' }, 500, origin);
    }
  }
};
