/*
 * Service worker di Seul 2027: rende il sito installabile e lo apre anche senza rete.
 *
 * - Pagine (navigazione): prima la rete, saltando la cache HTTP del browser (GitHub Pages la tiene 10 minuti),
 *   così ogni push si vede subito; senza rete, l'ultima versione salvata.
 * - File della build (/assets/nome-HASH.js|css): in cache per sempre (il nome cambia a ogni versione).
 * - Altri file del sito (icone, PDF, immagini): subito dalla cache, aggiornati in background.
 * - Font Google e CSS di Leaflet: come sopra.
 * - Pacchetto offline (pulsante "Scarica per l'offline"): letto se il file non è già nella cache normale.
 * - Sfondo della mappa (pulsante "Scarica lo sfondo della mappa"): riquadri OpenFreeMap letti dalla cache se scaricati.
 * - Firebase, Google Maps, meteo e ogni altra API: mai toccati dal service worker.
 */
const SHELL_CACHE = 'seul2027-shell-v2';
const ASSET_CACHE = 'seul2027-assets-v2';
const EXT_CACHE = 'seul2027-ext-v2';
// Pacchetto scaricato con il pulsante "Scarica per l'offline": lo gestisce la pagina, il service worker lo legge soltanto
const OFFLINE_CACHE = 'seul2027-offline-v1';
// Sfondo della mappa per l'offline (riquadri OpenFreeMap), scaricato con il suo pulsante
const MAP_CACHE = 'seul2027-maptiles-v1';
const MAP_HOST = 'tiles.openfreemap.org';
const KEEP = [SHELL_CACHE, ASSET_CACHE, EXT_CACHE, OFFLINE_CACHE, MAP_CACHE];
const MAX_ASSETS = 120;
const WORKER_BUILD = new URL(self.location.href).searchParams.get('build') || 'unknown';

const SHELL_FILES = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/badge-96.png', './icons/apple-touch-icon.png'];
const HASHED_ASSET = /\/assets\/[^/]+-[\w-]{8,}\.(?:js|css|woff2?|svg|png|jpe?g|webp|json)$/;
const EXTERNAL_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('seul2027-') && !k.startsWith(OFFLINE_CACHE + '-') && !k.startsWith(MAP_CACHE + '-') && !KEEP.includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

async function offlineMatch(request) {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const marker = await cache.match(new URL('__active_pack__', self.registration.scope).href);
    if (!marker) return await cache.match(request);
    const { name } = await marker.json();
    return await caches.match(request, { cacheName: name });
  } catch {
    return undefined;
  }
}

// Riquadri, caratteri e icone della mappa: dalla cache se scaricati, altrimenti dalla rete (senza salvarli: lo fa solo il pulsante)
async function mapAsset(request) {
  try {
    const cache = await caches.open(MAP_CACHE);
    const marker = await cache.match(new URL('offline-map/style-dark.json?active', self.registration.scope).href);
    const active = marker ? await caches.open(await marker.text()) : cache;
    const hit = await active.match(request.url, { ignoreVary: true });
    if (hit) return hit;
  } catch {
    /* cache non disponibile */
  }
  try {
    return await fetch(request);
  } catch {
    return Response.error();
  }
}

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirstPage(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    // cache: 'reload' ignora la cache HTTP: altrimenti per 10 minuti dopo un deploy arriva l'index.html vecchio
    const response = await fetch(request.url, { cache: 'reload', credentials: 'same-origin', signal: controller.signal });
    clearTimeout(timer);
    if (response.ok) cache.put('./', response.clone());
    return response;
  } catch {
    // Le pagine con ?tab=... non sono in cache: l'app è una sola pagina, basta quella iniziale
    return (
      (await cache.match('./')) ||
      (await cache.match(request)) ||
      (await offlineMatch(self.registration.scope)) ||
      Response.error()
    );
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = (await cache.match(request)) || (await offlineMatch(request));
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
      trimCache(cacheName, MAX_ASSETS);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  const hit = (await cache.match(request)) || (await offlineMatch(request));
  const update = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  if (hit) {
    event.waitUntil(update);
    return hit;
  }
  return (await update) || Response.error();
}

// Notifiche push (Firebase Cloud Messaging): messaggi "solo dati" con title, body, url, tag e critical.
// Su iPhone ogni push deve mostrare un avviso, quindi lo mostriamo sempre.
// "critical" = emergenza (es. qualcuno ha perso il gruppo): resta sullo schermo finché non la tocchi e vibra.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { data: { body: event.data ? event.data.text() : '' } };
  }
  const d = Object.assign({}, payload.data || {}, payload.notification || {});
  const critical = d.critical === '1' || d.critical === true;
  const options = {
    body: d.body || '',
    icon: './icons/icon-192.png',
    // icona monocromatica della barra di stato (Android): senza, il telefono mostra un quadrato bianco
    badge: './icons/badge-96.png',
    tag: d.tag || 'seul2027',
    renotify: true,
    requireInteraction: critical,
    vibrate: critical ? [300, 120, 300, 120, 300] : [120],
    timestamp: Date.now(),
    // la pagina da aprire toccando l'avviso (es. ?p=group)
    data: { url: d.url || './' }
  };
  const receipt = {
    id: String(d.tag || payload.fcmMessageId || `push-${Date.now()}`).slice(0, 120),
    receivedAt: Date.now(),
    title: String(d.title || 'Seul 2027').slice(0, 120),
    workerBuild: WORKER_BUILD
  };
  const saveReceipt = new Promise((resolve) => {
    const request = indexedDB.open('seul2027-push', 1);
    request.onerror = () => resolve();
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('receipts')) db.createObjectStore('receipts', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const tx = request.result.transaction('receipts', 'readwrite');
      tx.objectStore('receipts').put(receipt);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    };
  });
  event.waitUntil(Promise.all([self.registration.showNotification(d.title || 'Seul 2027', options), saveReceipt]));
});

// Toccando l'avviso: se l'app è già aperta la si porta davanti e le si dice quale pagina mostrare
// (senza ricaricarla); se è chiusa, si apre direttamente sulla pagina giusta.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
          try {
            client.postMessage({ type: 'open-page', url: target });
          } catch {
            /* la pagina potrebbe essere in chiusura */
          }
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith('/sw.js') || url.pathname.endsWith('/version.json')) return;
    // I video usano richieste a intervalli (206): li gestisce direttamente il browser
    if (/\.(mp4|webm)$/i.test(url.pathname)) return;
    if (HASHED_ASSET.test(url.pathname)) event.respondWith(cacheFirst(request, ASSET_CACHE));
    else event.respondWith(staleWhileRevalidate(request, ASSET_CACHE, event));
    return;
  }
  if (url.hostname === MAP_HOST) {
    event.respondWith(mapAsset(request));
    return;
  }
  if (EXTERNAL_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request, EXT_CACHE, event));
  }
  // Tutto il resto (Firebase, Google, mappe, meteo…) passa direttamente alla rete
});
