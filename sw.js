/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — Service Worker
 *  ---------------------------------------------------------------------------
 *  Strategie di cache:
 *   - CORE APP (HTML, CSS, JS, icone, manifest)  -> Cache-First
 *   - CATALOGO (data/catalog.json)               -> Network-First con fallback
 *   - PACCHETTI QUIZ (data/packs/*.json)         -> Cache-First su cache dinamica
 *   - RISORSE DEI PACCHETTI (MP3, OGG, WAV...)   -> Cache-First su cache dinamica
 *   - Navigazione                                -> Cache-First su index.html
 *
 *  Aggiornamenti granulari:
 *   Il Core usa un nome di cache versionato (CORE_CACHE). Quando arriva una
 *   nuova versione, il vecchio Service Worker resta in attesa finché la UI non
 *   invia { type: 'SKIP_WAITING' } dal pannello "Gestione Offline e
 *   Aggiornamenti". I singoli pacchetti quiz si aggiornano o si eliminano con i
 *   messaggi CACHE_PACK / CACHE_ASSETS / DELETE_PACK / CLEAR_PACKS, senza
 *   toccare il Core.
 *
 *  Licenza: MIT (vedi LICENSE). Nessuna dipendenza esterna.
 * ============================================================================
 */

'use strict';

/* ----------------------------------------------------------------------------
 *  Costanti di configurazione
 * -------------------------------------------------------------------------- */

const APP_NAME = 'catena-doro';

/* Versione del Core App: DEVE combaciare con "core.version" in data/catalog.json
 * e con CORE_VERSION in js/storage-updater.js. Cambiandola, il browser installa
 * il nuovo Service Worker e la vecchia cache del Core viene rimossa in activate.
 */
const CORE_VERSION = '1.12.0';

const CACHE_PREFIX = `${APP_NAME}-`;
const CORE_CACHE = `${CACHE_PREFIX}core-${CORE_VERSION}`;
const PACKS_CACHE = `${CACHE_PREFIX}packs`;
const META_CACHE = `${CACHE_PREFIX}meta`;

/* La scope permette di ospitare l'app in una sottocartella, ad esempio
 * https://<utente>.github.io/catena-doro/ su GitHub Pages.
 */
const SCOPE = self.registration.scope;
const resolveUrl = (relative) => new URL(relative, SCOPE).href;

const INDEX_URL = resolveUrl('./index.html');
const CATALOG_URL = resolveUrl('./data/catalog.json');
const CATALOG_PATH = new URL(CATALOG_URL).pathname;
const PACKS_PATH = new URL(resolveUrl('./data/packs/')).pathname;

/* File del Core App da precacheare alla prima installazione.
 * I file mancanti non bloccano l'installazione (vedi precacheCore): il primo
 * fetch successivo, se online, li aggiunge alla cache del Core.
 */
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './js/audio-engine.js',
  './js/storage-updater.js',
  './js/guide-pdf-kit.js',
  './js/guide-pdf.js',
  './js/neura.js',
  './js/app.js',
  './js/network.js',
  './js/game-engine.js',
  './js/game-ui.js',
  './js/lean-qr.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/logo-guide.jpg',
  './compatibilita.html',
  './docs/guida-catena-doro.pdf',
  './docs/guida-rapida.pdf',
  './docs/guida-meta.json'
];

/* Timeout (ms) per le richieste di rete che non devono bloccare l'interfaccia */
const CATALOG_TIMEOUT_MS = 5000;
const PACK_TIMEOUT_MS = 15000;

/* ----------------------------------------------------------------------------
 *  Utility
 * -------------------------------------------------------------------------- */

/** Crea una risposta JSON con status e header corretti. */
function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

/** fetch con timeout tramite AbortController. */
async function fetchWithTimeout(url, options = {}, timeoutMs = CATALOG_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Controlla che l'URL sia sulla stessa origine e sotto data/packs/. */
function assertPackPath(rawUrl) {
  const target = new URL(rawUrl, SCOPE);
  if (target.origin !== self.location.origin) {
    throw new Error('Risorsa non valida: origine diversa da quella dell\'app');
  }
  if (!target.pathname.startsWith(PACKS_PATH)) {
    throw new Error('Risorsa non valida: deve trovarsi in data/packs/');
  }
  return target;
}

/** Normalizza l'URL di un pacchetto JSON: stessa origine, senza query string. */
function normalizePackUrl(rawUrl) {
  const target = assertPackPath(rawUrl);
  if (!target.pathname.endsWith('.json')) {
    throw new Error('Pacchetto non valido: estensione .json richiesta');
  }
  return `${target.origin}${target.pathname}`;
}

/** Normalizza l'URL di una risorsa di un pacchetto (JSON, MP3, OGG, WAV...). */
function normalizePackAssetUrl(rawUrl) {
  const target = assertPackPath(rawUrl);
  const consentite = ['.json', '.mp3', '.ogg', '.wav', '.m4a', '.aac', '.webm'];
  const percorso = target.pathname.toLowerCase();
  if (!consentite.some((ext) => percorso.endsWith(ext))) {
    throw new Error('Risorsa non valida: estensione non consentita');
  }
  return `${target.origin}${target.pathname}`;
}

/** Invia una risposta alla porta (MessageChannel) se presente. */
function replyToPort(ports, payload) {
  if (ports && ports[0]) {
    ports[0].postMessage(payload);
  }
}

/** Precachea i file del Core senza bloccare l'installazione se un file manca. */
async function precacheCore() {
  const cache = await caches.open(CORE_CACHE);
  const results = await Promise.all(
    CORE_ASSETS.map(async (relative) => {
      const url = resolveUrl(relative);
      try {
        const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
        if (response && response.ok) {
          await cache.put(url, response.clone());
          return true;
        }
        console.warn(`[SW] Precache salta ${relative}: HTTP ${response ? response.status : '???'}`);
        return false;
      } catch (error) {
        console.warn(`[SW] Precache salta ${relative}:`, error && error.message ? error.message : error);
        return false;
      }
    })
  );
  return results.filter(Boolean).length;
}

/* ----------------------------------------------------------------------------
 *  Ciclo di vita
 * -------------------------------------------------------------------------- */

self.addEventListener('install', (event) => {
  event.waitUntil(precacheCore());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      /* Rimuove solo le vecchie cache del Core. Le cache dei pacchetti quiz
       * (PACKS_CACHE) e dei metadati (META_CACHE) restano intatte, così gli
       * aggiornamenti del Core non costringono a riscaricare i quiz.
       */
      const names = await caches.keys();
      await Promise.all(
        names.map((name) => {
          if (name.startsWith(`${CACHE_PREFIX}core-`) && name !== CORE_CACHE) {
            return caches.delete(name);
          }
          return Promise.resolve(false);
        })
      );
      await self.clients.claim();
    })()
  );
});

/* ----------------------------------------------------------------------------
 *  Strategie di fetch
 * -------------------------------------------------------------------------- */

/** Navigazione: Cache-First su index.html (fallback rete, poi pagina offline). */
async function handleNavigation(request) {
  const core = await caches.open(CORE_CACHE);
  const cached =
    (await core.match(request, { ignoreSearch: true })) ||
    (await core.match(INDEX_URL, { ignoreSearch: true }));

  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      core.put(INDEX_URL, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return new Response(
      '<!doctype html><html lang="it"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Catena d\'Oro — Offline</title>' +
        '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
        'background:#070b18;color:#f7d76a;font-family:system-ui,sans-serif;text-align:center;padding:24px}' +
        'h1{font-size:2rem;margin:0 0 12px}p{color:#e8ecf8;margin:0 0 8px;line-height:1.5}</style></head>' +
        '<body><div><h1>App non ancora in cache</h1>' +
        '<p>Apri Catena d\'Oro almeno una volta con internet attivo.</p>' +
        '<p>Poi l\'app funzionerà anche in modalità aereo.</p></div></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

/** File del Core: Cache-First, poi rete e popolamento della cache. */
async function handleCoreAsset(request) {
  const core = await caches.open(CORE_CACHE);
  const cached = await core.match(request, { ignoreSearch: true });
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      core.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return new Response('Risorsa non disponibile offline.', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

/** Catalogo: Network-First (dati sempre freschi online), fallback alla copia in cache. */
async function handleCatalog(request) {
  const meta = await caches.open(META_CACHE);

  try {
    const response = await fetchWithTimeout(
      new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }),
      {},
      CATALOG_TIMEOUT_MS
    );
    if (response && response.ok) {
      meta.put(CATALOG_URL, response.clone()).catch(() => {});
      return response;
    }
    throw new Error(`HTTP ${response ? response.status : '???'}`);
  } catch (error) {
    const cached = await meta.match(CATALOG_URL, { ignoreSearch: true });
    if (cached) {
      return cached;
    }
    return jsonResponse({ error: 'catalogo_non_disponibile', offline: true }, 503);
  }
}

/** Pacchetti quiz: Cache-First sulla cache dinamica, poi rete. */
async function handlePack(request) {
  const packs = await caches.open(PACKS_CACHE);
  const cached = await packs.match(request, { ignoreSearch: true });
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      packs.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return jsonResponse({ error: 'pacchetto_non_in_cache', offline: true }, 503);
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }

  /* Le richieste cross-origin (broker PeerJS, STUN/TURN, ecc.) non vengono
   * intercettate: passano direttamente alla rete.
   */
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  if (url.pathname === CATALOG_PATH) {
    event.respondWith(handleCatalog(request));
    return;
  }

  if (url.pathname.startsWith(PACKS_PATH)) {
    event.respondWith(handlePack(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  event.respondWith(handleCoreAsset(request));
});

/* ----------------------------------------------------------------------------
 *  Messaggi dal client (pannello "Gestione Offline e Aggiornamenti")
 *  Formato: { type: '...', ... } con eventuale MessagePort in event.ports[0].
 * -------------------------------------------------------------------------- */

/** Applica subito il Service Worker in attesa (aggiornamento del Core). */
async function handleSkipWaiting(ports) {
  await self.skipWaiting();
  replyToPort(ports, { ok: true, type: 'SKIP_WAITING', coreVersion: CORE_VERSION });
}

/** Restituisce versione del Core e stato delle cache. */
async function handleGetVersion(ports) {
  try {
    const cacheNames = await caches.keys();
    const packs = await caches.open(PACKS_CACHE);
    const keys = await packs.keys();
    replyToPort(ports, {
      ok: true,
      type: 'GET_VERSION',
      coreVersion: CORE_VERSION,
      caches: cacheNames,
      cachedPacks: keys.map((request) => new URL(request.url).pathname)
    });
  } catch (error) {
    replyToPort(ports, { ok: false, type: 'GET_VERSION', error: String(error) });
  }
}

/** Scarica (forzando la rete) un pacchetto quiz e lo mette in PACKS_CACHE. */
async function handleCachePack(data, ports) {
  try {
    const packUrl = normalizePackUrl(data.url);
    const response = await fetchWithTimeout(
      new Request(packUrl, { cache: 'reload', credentials: 'same-origin' }),
      {},
      PACK_TIMEOUT_MS
    );
    if (!response || !response.ok) {
      throw new Error(`Download fallito: HTTP ${response ? response.status : '???'}`);
    }

    /* Valida il JSON prima di metterlo in cache: un file corrotto non deve
     * rompere il gioco offline.
     */
    const payload = await response.clone().json();
    if (!payload || typeof payload !== 'object') {
      throw new Error('Pacchetto non valido: contenuto JSON inatteso');
    }

    const packs = await caches.open(PACKS_CACHE);
    await packs.put(packUrl, response.clone());

    replyToPort(ports, {
      ok: true,
      type: 'CACHE_PACK',
      url: packUrl,
      id: payload.id || null,
      version: payload.version || null
    });
  } catch (error) {
    replyToPort(ports, {
      ok: false,
      type: 'CACHE_PACK',
      url: data && data.url ? String(data.url) : null,
      error: error && error.message ? error.message : String(error)
    });
  }
}

/** Scarica (forzando la rete) le risorse di un pacchetto (es. MP3) e le mette in PACKS_CACHE. */
async function handleCacheAssets(data, ports) {
  const urls = Array.isArray(data.urls) ? data.urls.slice(0, 64) : [];
  const results = [];
  try {
    const packs = await caches.open(PACKS_CACHE);
    for (const rawUrl of urls) {
      try {
        const assetUrl = normalizePackAssetUrl(rawUrl);
        const response = await fetchWithTimeout(
          new Request(assetUrl, { cache: 'reload', credentials: 'same-origin' }),
          {},
          PACK_TIMEOUT_MS
        );
        if (!response || !response.ok) {
          throw new Error(`HTTP ${response ? response.status : '???'}`);
        }
        await packs.put(assetUrl, response.clone());
        results.push({ url: assetUrl, ok: true });
      } catch (error) {
        results.push({
          url: String(rawUrl),
          ok: false,
          error: error && error.message ? error.message : String(error)
        });
      }
    }
    replyToPort(ports, { ok: results.every((item) => item.ok), type: 'CACHE_ASSETS', results });
  } catch (error) {
    replyToPort(ports, {
      ok: false,
      type: 'CACHE_ASSETS',
      results,
      error: error && error.message ? error.message : String(error)
    });
  }
}

/** Elimina un singolo pacchetto quiz dalla cache dinamica. */
async function handleDeletePack(data, ports) {
  try {
    const packUrl = normalizePackUrl(data.url);
    const packs = await caches.open(PACKS_CACHE);
    const removed = await packs.delete(packUrl);
    replyToPort(ports, { ok: true, type: 'DELETE_PACK', url: packUrl, removed });
  } catch (error) {
    replyToPort(ports, {
      ok: false,
      type: 'DELETE_PACK',
      url: data && data.url ? String(data.url) : null,
      error: error && error.message ? error.message : String(error)
    });
  }
}

/** Svuota completamente la cache dei pacchetti quiz. */
async function handleClearPacks(ports) {
  try {
    await caches.delete(PACKS_CACHE);
    replyToPort(ports, { ok: true, type: 'CLEAR_PACKS' });
  } catch (error) {
    replyToPort(ports, { ok: false, type: 'CLEAR_PACKS', error: String(error) });
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
    return;
  }
  const ports = event.ports || [];

  switch (data.type) {
    case 'SKIP_WAITING':
      event.waitUntil(handleSkipWaiting(ports));
      break;
    case 'GET_VERSION':
      event.waitUntil(handleGetVersion(ports));
      break;
    case 'CACHE_PACK':
      event.waitUntil(handleCachePack(data, ports));
      break;
    case 'CACHE_ASSETS':
      event.waitUntil(handleCacheAssets(data, ports));
      break;
    case 'DELETE_PACK':
      event.waitUntil(handleDeletePack(data, ports));
      break;
    case 'CLEAR_PACKS':
      event.waitUntil(handleClearPacks(ports));
      break;
    default:
      /* Messaggio sconosciuto: ignorato senza errori. */
      break;
  }
});
