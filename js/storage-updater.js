/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — storage-updater.js
 *  ---------------------------------------------------------------------------
 *  Memoria offline (IndexedDB) e aggiornamenti granulari:
 *   - Database "catena-doro-db": store packs, audio, meta
 *   - Registrazione e gestione del Service Worker
 *   - Confronto tra Core App locale e data/catalog.json
 *   - Download / aggiornamento / eliminazione dei singoli pacchetti quiz
 *   - Importazione di pacchetti locali (JSON + MP3 propri)
 *
 *  API pubblica: window.CatenaStorage
 *  Licenza: MIT (vedi LICENSE)
 * ============================================================================
 */

(function (global) {
  'use strict';

  /* DEVE combaciare con CORE_VERSION in sw.js e core.version in data/catalog.json */
  const CORE_VERSION = '1.11.0';

  const DB_NAME = 'catena-doro-db';
  const DB_VERSION = 1;
  const PACKS_CACHE_NAME = 'catena-doro-packs';
  const CATALOG_URL = 'data/catalog.json';
  const AUDIO_EXTENSIONS = ['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.webm'];
  const PHASES = ['ruota', 'catena', 'pacchi', 'ghigliottina', 'musica'];
  const LOCAL_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,39}$/;

  let dbPromise = null;
  const audioUrlCache = new Map();

  const swState = {
    supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    registration: null,
    waiting: null,
    installing: null,
    error: null
  };

  /* --------------------------------------------------------------------------
   *  Utility
   * ------------------------------------------------------------------------ */

  function emit(name, detail) {
    try {
      if (global.document) {
        global.document.dispatchEvent(new global.CustomEvent(name, { detail: detail }));
      }
    } catch (error) {
      /* ambiente senza CustomEvent */
    }
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function errorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) {
      return value + ' B';
    }
    if (value < 1024 * 1024) {
      return Math.round(value / 102.4) / 10 + ' KB';
    }
    return Math.round(value / 1024 / 102.4) / 10 + ' MB';
  }

  function normalizeRelPath(path) {
    return String(path || '')
      .replace(/\\/g, '/')
      .replace(/^(\.\/|\/)+/, '')
      .trim();
  }

  function normalizeAbsUrl(url) {
    try {
      return new URL(url, global.location.href).href;
    } catch (error) {
      return String(url || '');
    }
  }

  /** Confronta due versioni tipo "1.2.3". Ritorna 1, 0 o -1. */
  function compareVersions(a, b) {
    const pa = String(a || '0').split('.').map(function (part) {
      return parseInt(part, 10) || 0;
    });
    const pb = String(b || '0').split('.').map(function (part) {
      return parseInt(part, 10) || 0;
    });
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const x = pa[i] || 0;
      const y = pb[i] || 0;
      if (x !== y) {
        return x > y ? 1 : -1;
      }
    }
    return 0;
  }

  function isOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  /* --------------------------------------------------------------------------
   *  IndexedDB
   * ------------------------------------------------------------------------ */

  function openDb() {
    if (dbPromise) {
      return dbPromise;
    }
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB non disponibile su questo browser'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains('packs')) {
          db.createObjectStore('packs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('audio')) {
          db.createObjectStore('audio', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error || new Error('Errore apertura IndexedDB'));
      };
    });
    dbPromise.catch(function () {
      dbPromise = null;
    });
    return dbPromise;
  }

  async function dbRequest(storeName, mode, executor) {
    const db = await openDb();
    return new Promise(function (resolve, reject) {
      let result;
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      try {
        result = executor(store);
      } catch (error) {
        reject(error);
        return;
      }
      tx.oncomplete = function () {
        resolve(result && result.__req ? result.__req.result : result);
      };
      tx.onerror = function () {
        reject(tx.error || new Error('Errore transazione IndexedDB'));
      };
      tx.onabort = function () {
        reject(tx.error || new Error('Transazione IndexedDB annullata'));
      };
    });
  }

  function requestResult(request) {
    return { __req: request };
  }

  function dbGet(storeName, key) {
    return dbRequest(storeName, 'readonly', function (store) {
      return requestResult(store.get(key));
    });
  }

  function dbPut(storeName, value) {
    return dbRequest(storeName, 'readwrite', function (store) {
      store.put(value);
      return value;
    });
  }

  function dbDelete(storeName, key) {
    return dbRequest(storeName, 'readwrite', function (store) {
      store.delete(key);
      return true;
    });
  }

  function dbGetAll(storeName) {
    return dbRequest(storeName, 'readonly', function (store) {
      return requestResult(store.getAll());
    });
  }

  /* Meta: piccoli valori (impostazioni, cache catalogo, guida PDF) */
  async function getMeta(key) {
    const record = await dbGet('meta', key);
    return record ? record.value : null;
  }

  async function setMeta(key, value) {
    await dbPut('meta', { key: key, value: value, updatedAt: Date.now() });
    return value;
  }

  async function deleteMeta(key) {
    return dbDelete('meta', key);
  }

  /* --------------------------------------------------------------------------
   *  Service Worker
   * ------------------------------------------------------------------------ */

  function getSwState() {
    const reg = swState.registration;
    return {
      supported: swState.supported,
      waiting: Boolean((reg && reg.waiting) || swState.waiting),
      active: Boolean(reg && reg.active),
      error: swState.error
    };
  }

  function syncWaiting(reg) {
    const waiting = reg && reg.waiting ? reg.waiting : null;
    const changed = swState.waiting !== waiting;
    swState.waiting = waiting;
    if (changed) {
      emit('catena:sw-state', getSwState());
    }
  }

  function watchInstalling(worker) {
    swState.installing = worker;
    worker.addEventListener('statechange', function () {
      if (worker.state === 'installed') {
        if (navigator.serviceWorker.controller) {
          swState.waiting = worker;
          emit('catena:sw-state', getSwState());
        }
      }
      if (worker.state === 'redundant' && swState.installing === worker) {
        swState.installing = null;
      }
    });
  }

  async function registerServiceWorker() {
    if (!swState.supported) {
      return null;
    }
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      swState.registration = reg;
      swState.error = null;
      syncWaiting(reg);
      if (reg.installing) {
        watchInstalling(reg.installing);
      }
      reg.addEventListener('updatefound', function () {
        if (reg.installing) {
          watchInstalling(reg.installing);
        }
      });
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        syncWaiting(swState.registration);
        emit('catena:sw-state', getSwState());
      });
      emit('catena:sw-state', getSwState());
      return reg;
    } catch (error) {
      swState.error = errorMessage(error);
      emit('catena:sw-state', getSwState());
      return null;
    }
  }

  /** Invia un messaggio al Service Worker attivo e attende la risposta. */
  function sendSwMessage(type, payload, timeoutMs) {
    payload = payload || {};
    const timeout = timeoutMs || 20000;
    return new Promise(function (resolve, reject) {
      if (!swState.supported) {
        reject(new Error('Service Worker non supportato su questo browser'));
        return;
      }
      const reg = swState.registration;
      const target =
        navigator.serviceWorker.controller || (reg && (reg.active || reg.waiting)) || null;
      if (!target) {
        reject(new Error('Service Worker non ancora attivo'));
        return;
      }
      const channel = new MessageChannel();
      const timer = setTimeout(function () {
        reject(new Error('Timeout nella risposta del Service Worker'));
      }, timeout);
      channel.port1.onmessage = function (event) {
        clearTimeout(timer);
        resolve(event.data);
      };
      const message = Object.assign({}, payload, { type: type });
      target.postMessage(message, [channel.port2]);
    });
  }

  /** Versione del Core installata (dal Service Worker attivo). */
  async function getCoreVersion() {
    if (!swState.supported) {
      return CORE_VERSION;
    }
    try {
      const reply = await sendSwMessage('GET_VERSION', {}, 4000);
      if (reply && reply.ok && reply.coreVersion) {
        return reply.coreVersion;
      }
    } catch (error) {
      /* nessun SW attivo: si usa la versione del file locale */
    }
    return CORE_VERSION;
  }

  /** Attende che un nuovo Service Worker sia in attesa (aggiornamento Core). */
  async function waitForWaiting(reg, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (reg.waiting) {
        swState.waiting = reg.waiting;
        return reg.waiting;
      }
      await delay(250);
    }
    return null;
  }

  /**
   * Applica l'aggiornamento del Core: cerca un nuovo sw.js, attiva il worker
   * in attesa e ricarica la pagina. Lancia un errore se non c'è nulla da
   * aggiornare.
   */
  async function applyCoreUpdate() {
    if (!swState.supported) {
      throw new Error('Service Worker non supportato: aggiornamento del motore non disponibile');
    }
    const reg = swState.registration || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      throw new Error('Service Worker non registrato: ricarica la pagina e riprova');
    }
    let waiting = reg.waiting || swState.waiting;
    if (!waiting) {
      try {
        await reg.update();
      } catch (error) {
        throw new Error('Impossibile controllare il nuovo motore: ' + errorMessage(error));
      }
      waiting = await waitForWaiting(reg, 8000);
    }
    if (!waiting) {
      throw new Error(
        'Nessuna nuova versione del motore disponibile sul server. Riprova più tardi.'
      );
    }
    await new Promise(function (resolve) {
      let done = false;
      const finish = function () {
        if (done) {
          return;
        }
        done = true;
        resolve();
      };
      navigator.serviceWorker.addEventListener('controllerchange', finish, { once: true });
      waiting.postMessage({ type: 'SKIP_WAITING' });
      setTimeout(finish, 2500);
    });
    global.location.reload();
    return { ok: true };
  }

  /* --------------------------------------------------------------------------
   *  Catalogo e aggiornamenti
   * ------------------------------------------------------------------------ */

  function catalogUrl() {
    return new URL(CATALOG_URL, global.location.href).href;
  }

  /** Scarica il catalogo (network-first). Se offline usa l'ultima copia salvata. */
  async function fetchCatalog(options) {
    options = options || {};
    const url = catalogUrl();
    try {
      const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      const catalog = await response.json();
      if (!catalog || !catalog.core || !Array.isArray(catalog.packs)) {
        throw new Error('Formato del catalogo non valido');
      }
      try {
        await setMeta('catalog-cache', { catalog: catalog, savedAt: Date.now() });
      } catch (error) {
        /* la cache del catalogo è facoltativa */
      }
      return catalog;
    } catch (error) {
      if (options.allowCache !== false) {
        try {
          const cached = await getMeta('catalog-cache');
          if (cached && cached.catalog) {
            return cached.catalog;
          }
        } catch (cacheError) {
          /* ignora */
        }
      }
      if (!isOnline()) {
        throw new Error('Sei offline e il catalogo non è ancora in memoria.');
      }
      throw new Error('Catalogo non raggiungibile: ' + errorMessage(error));
    }
  }

  /**
   * Controlla Core e pacchetti. Ritorna:
   * { online, catalog, core: { installed, available, updateAvailable, waiting, ... } }
   */
  async function checkForUpdates() {
    const online = isOnline();
    const catalog = await fetchCatalog();
    const reg = swState.registration;
    if (reg && swState.supported && online) {
      try {
        await reg.update();
      } catch (error) {
        /* non bloccante */
      }
      await delay(350);
      syncWaiting(reg);
    }
    const installed = await getCoreVersion();
    const waiting = Boolean((reg && reg.waiting) || swState.waiting);
    const available = String(catalog.core.version || '0.0.0');
    return {
      online: online,
      catalog: catalog,
      core: {
        installed: installed,
        available: available,
        updateAvailable: compareVersions(available, installed) > 0,
        waiting: waiting,
        notes: catalog.core.notes || '',
        releasedAt: catalog.core.releasedAt || '',
        serviceWorker: swState.supported,
        error: swState.error
      }
    };
  }

  /* --------------------------------------------------------------------------
   *  Validazione dei pacchetti
   * ------------------------------------------------------------------------ */

  function validatePack(pack) {
    const errors = [];
    if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
      return { ok: false, errors: ['Il contenuto non è un oggetto JSON'] };
    }
    if (pack.schema !== undefined && Number(pack.schema) !== 1) {
      errors.push('schema non supportato: ' + pack.schema);
    }
    if (typeof pack.id !== 'string' || !pack.id.trim()) {
      errors.push('campo "id" mancante');
    }
    if (typeof pack.name !== 'string' || !pack.name.trim()) {
      errors.push('campo "name" mancante');
    }
    if (typeof pack.version !== 'string' || !/^\d+\.\d+\.\d+/.test(pack.version)) {
      errors.push('campo "version" mancante o non valido (esempio: 1.0.0)');
    }
    if (!pack.fasi || typeof pack.fasi !== 'object' || Array.isArray(pack.fasi)) {
      errors.push('campo "fasi" mancante');
      return { ok: false, errors: errors };
    }
    const phaseNames = Object.keys(pack.fasi);
    if (!phaseNames.length) {
      errors.push('il pacchetto non contiene fasi');
    }
    const assets = Array.isArray(pack.assets)
      ? pack.assets.map(normalizeRelPath).filter(Boolean)
      : [];
    let setCount = 0;
    phaseNames.forEach(function (phase) {
      if (PHASES.indexOf(phase) === -1) {
        errors.push('fase sconosciuta: ' + phase);
        return;
      }
      const sets = pack.fasi[phase];
      if (!Array.isArray(sets)) {
        errors.push('la fase "' + phase + '" non è un elenco');
        return;
      }
      sets.forEach(function (set, index) {
        if (!set || typeof set !== 'object') {
          errors.push('fase ' + phase + ': set ' + (index + 1) + ' non valido');
          return;
        }
        setCount++;
        const domande = Array.isArray(set.domande) ? set.domande : [];
        domande.forEach(function (domanda) {
          if (domanda && domanda.traccia && domanda.traccia.tipo === 'audio') {
            const file = normalizeRelPath(domanda.traccia.file || '');
            if (!assets.includes(file)) {
              errors.push(
                'fase musica: il file audio "' +
                  (domanda.traccia.file || '?') +
                  '" non è elencato in assets'
              );
            }
          }
        });
      });
    });
    if (setCount === 0) {
      errors.push('il pacchetto non contiene set di gioco');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  /* --------------------------------------------------------------------------
   *  Download e gestione pacchetti
   * ------------------------------------------------------------------------ */

  function audioKey(packId, file) {
    return packId + '::' + normalizeRelPath(file);
  }

  async function saveAudio(packId, file, blob) {
    const record = {
      key: audioKey(packId, file),
      packId: packId,
      file: normalizeRelPath(file),
      blob: blob,
      type: blob.type || '',
      size: blob.size || 0,
      savedAt: Date.now()
    };
    await dbPut('audio', record);
    return record;
  }

  async function getAudioBlob(packId, file) {
    const record = await dbGet('audio', audioKey(packId, file));
    return record ? record.blob : null;
  }

  /** URL (blob:) per riprodurre offline un file audio salvato in IndexedDB. */
  async function getAudioUrl(packId, file) {
    const key = audioKey(packId, file);
    if (audioUrlCache.has(key)) {
      return audioUrlCache.get(key);
    }
    const blob = await getAudioBlob(packId, file);
    if (!blob) {
      throw new Error('File audio non presente nella memoria offline: ' + file);
    }
    const url = URL.createObjectURL(blob);
    audioUrlCache.set(key, url);
    return url;
  }

  function revokeAudioUrls(packId) {
    const prefix = packId + '::';
    Array.from(audioUrlCache.keys()).forEach(function (key) {
      if (key.indexOf(prefix) === 0) {
        try {
          URL.revokeObjectURL(audioUrlCache.get(key));
        } catch (error) {
          /* ignora */
        }
        audioUrlCache.delete(key);
      }
    });
  }

  async function listAudioKeys(packId) {
    const records = await dbGetAll('audio');
    return records
      .filter(function (record) {
        return record.packId === packId;
      })
      .map(function (record) {
        return record.key;
      });
  }

  async function pruneAudio(packId, keepFiles) {
    const keep = new Set((keepFiles || []).map(normalizeRelPath));
    const keys = await listAudioKeys(packId);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const file = key.slice(packId.length + 2);
      if (!keep.has(file)) {
        await dbDelete('audio', key);
      }
    }
    revokeAudioUrls(packId);
  }

  async function deleteAudioForPack(packId) {
    const keys = await listAudioKeys(packId);
    for (let i = 0; i < keys.length; i++) {
      await dbDelete('audio', keys[i]);
    }
    revokeAudioUrls(packId);
  }

  async function fetchPackJson(file, version) {
    const url = new URL(file, global.location.href);
    if (version) {
      url.searchParams.set('v', String(version));
    }
    let response;
    try {
      response = await fetch(url.href, { cache: 'no-store', credentials: 'same-origin' });
    } catch (error) {
      throw new Error('Rete non disponibile: impossibile scaricare il pacchetto');
    }
    if (!response.ok) {
      throw new Error('Download non riuscito (HTTP ' + response.status + ')');
    }
    try {
      return await response.json();
    } catch (error) {
      throw new Error('Il file del pacchetto non è un JSON valido');
    }
  }

  async function fetchAssetBlob(absUrl, preferCache) {
    if (preferCache && typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(PACKS_CACHE_NAME);
        const hit = await cache.match(absUrl, { ignoreSearch: true });
        if (hit) {
          return await hit.blob();
        }
      } catch (error) {
        /* fallback sotto */
      }
    }
    let response;
    try {
      response = await fetch(absUrl, { cache: 'reload', credentials: 'same-origin' });
    } catch (error) {
      throw new Error('Impossibile scaricare la risorsa audio: ' + absUrl.split('/').pop());
    }
    if (!response.ok) {
      throw new Error(
        'Risorsa audio non trovata (HTTP ' + response.status + '): ' + absUrl.split('/').pop()
      );
    }
    return await response.blob();
  }

  /**
   * Scarica un pacchetto del catalogo e lo rende disponibile offline.
   * entry: voce di catalog.packs
   * onProgress({ phase, message, index?, total? })
   */
  async function installPack(entry, onProgress) {
    const report = function (info) {
      if (typeof onProgress === 'function') {
        try {
          onProgress(info);
        } catch (error) {
          /* ignora errori della UI */
        }
      }
    };
    if (!entry || typeof entry !== 'object' || !entry.id || !entry.file) {
      throw new Error('Voce di catalogo non valida');
    }

    report({ phase: 'json', message: 'Scarico il pacchetto JSON...' });

    /* 1) Chiede al Service Worker di aggiornare la cache dinamica del pacchetto */
    if (swState.supported) {
      try {
        await sendSwMessage('CACHE_PACK', { url: entry.file, version: entry.version }, 25000);
      } catch (error) {
        /* il salvataggio in IndexedDB resta comunque possibile */
      }
    }

    /* 2) Scarica e valida il JSON */
    const packData = await fetchPackJson(entry.file, entry.version);
    const check = validatePack(packData);
    if (!check.ok) {
      throw new Error('Pacchetto non valido: ' + check.errors[0]);
    }
    if (packData.id !== entry.id) {
      throw new Error(
        'Il pacchetto scaricato ha id "' + packData.id + '" invece di "' + entry.id + '"'
      );
    }
    if (entry.version && packData.version !== entry.version) {
      throw new Error(
        'Versione scaricata ' +
          packData.version +
          ' diversa da quella del catalogo (' +
          entry.version +
          ')'
      );
    }

    /* 3) Scarica le eventuali risorse audio (MP3 dell\'utente) */
    const assets = Array.isArray(packData.assets)
      ? packData.assets.map(normalizeRelPath).filter(Boolean)
      : [];
    const baseHref = new URL(entry.file, global.location.href).href;
    const assetUrls = assets.map(function (asset) {
      return new URL(asset, baseHref).href;
    });

    if (assets.length) {
      report({
        phase: 'assets',
        message: 'Scarico ' + assets.length + ' risorse audio...',
        index: 0,
        total: assets.length
      });
      let preferCache = false;
      if (swState.supported) {
        try {
          const reply = await sendSwMessage('CACHE_ASSETS', { urls: assetUrls }, 60000);
          if (reply && reply.ok) {
            preferCache = true;
          }
        } catch (error) {
          preferCache = false;
        }
      }
      for (let i = 0; i < assets.length; i++) {
        report({
          phase: 'assets',
          message: 'Scarico ' + assets[i] + ' (' + (i + 1) + '/' + assets.length + ')...',
          index: i,
          total: assets.length
        });
        const blob = await fetchAssetBlob(assetUrls[i], preferCache);
        if (!blob || blob.size === 0) {
          throw new Error('File audio vuoto o non trovato: ' + assets[i]);
        }
        await saveAudio(entry.id, assets[i], blob);
      }
    }

    await pruneAudio(entry.id, assets);

    const record = {
      id: packData.id,
      name: packData.name || entry.name || packData.id,
      version: packData.version || entry.version || '0.0.0',
      source: 'catalogo',
      file: entry.file,
      installedAt: Date.now(),
      updatedAt: Date.now(),
      bytes: 0,
      catalogEntry: entry,
      data: packData
    };
    await dbPut('packs', record);
    emit('catena:packs-changed', { id: record.id, action: 'installed' });
    report({ phase: 'done', message: 'Installazione completata.' });
    return record;
  }

  /** Elimina un pacchetto installato (dati, audio e cache dinamica). */
  async function removePack(packId) {
    const record = await dbGet('packs', packId);
    if (!record) {
      return false;
    }
    const file = (record.catalogEntry && record.catalogEntry.file) || record.file;
    if (file && swState.supported) {
      try {
        await sendSwMessage('DELETE_PACK', { url: file }, 6000);
      } catch (error) {
        /* la cache del SW verrà comunque ignorata perché il pacchetto non è in IndexedDB */
      }
    }
    await deleteAudioForPack(packId);
    await dbDelete('packs', packId);
    emit('catena:packs-changed', { id: packId, action: 'removed' });
    return true;
  }

  /**
   * Importa un pacchetto locale (JSON + eventuali MP3 propri).
   * fileLocali: { jsonFile, audioFiles: File[], onProgress }
   */
  async function importLocalPack(options) {
    options = options || {};
    const jsonFile = options.jsonFile;
    const audioFiles = Array.from(options.audioFiles || []);
    const report = function (info) {
      if (typeof options.onProgress === 'function') {
        try {
          options.onProgress(info);
        } catch (error) {
          /* ignora */
        }
      }
    };
    if (!jsonFile) {
      throw new Error('Seleziona un file JSON del pacchetto');
    }
    const text = await jsonFile.text();
    let packData;
    try {
      packData = JSON.parse(text);
    } catch (error) {
      throw new Error('Il file JSON non è valido: ' + errorMessage(error));
    }
    const check = validatePack(packData);
    if (!check.ok) {
      throw new Error('Pacchetto non valido: ' + check.errors.join('; '));
    }
    const id = String(packData.id);
    if (!LOCAL_ID_PATTERN.test(id)) {
      throw new Error(
        'id del pacchetto non valido: usa minuscole, numeri e trattini (esempio: "musica-mia")'
      );
    }
    const existing = await dbGet('packs', id);
    if (existing && existing.source === 'catalogo') {
      throw new Error(
        'Esiste già il pacchetto di catalogo "' + id + '": scegli un id diverso per il pacchetto locale'
      );
    }

    const assets = Array.isArray(packData.assets)
      ? packData.assets.map(normalizeRelPath).filter(Boolean)
      : [];
    const matched = [];
    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i];
      const baseName = asset.split('/').pop().toLowerCase();
      const found = audioFiles.find(function (file) {
        if (file.name.toLowerCase() === baseName) {
          return true;
        }
        const relative = normalizeRelPath(file.webkitRelativePath || '').toLowerCase();
        return relative && relative.endsWith(asset.toLowerCase());
      });
      if (!found) {
        throw new Error(
          'File audio mancante per l\'asset "' + asset + '": aggiungi un file chiamato ' + baseName
        );
      }
      matched.push({ asset: asset, file: found });
    }

    for (let i = 0; i < matched.length; i++) {
      report({
        phase: 'assets',
        message: 'Salvo ' + matched[i].asset + ' (' + (i + 1) + '/' + matched.length + ')...',
        index: i,
        total: matched.length
      });
      await saveAudio(id, matched[i].asset, matched[i].file);
    }
    await pruneAudio(id, assets);

    const record = {
      id: id,
      name: packData.name || id,
      version: packData.version || '0.0.0',
      source: 'locale',
      file: null,
      installedAt: Date.now(),
      updatedAt: Date.now(),
      bytes: new Blob([text]).size,
      catalogEntry: null,
      data: packData
    };
    await dbPut('packs', record);
    emit('catena:packs-changed', { id: id, action: 'imported' });
    return record;
  }

  async function getPackRecords() {
    try {
      const records = await dbGetAll('packs');
      return records.sort(function (a, b) {
        return String(a.name).localeCompare(String(b.name), 'it');
      });
    } catch (error) {
      return [];
    }
  }

  function getPackRecord(id) {
    return dbGet('packs', id);
  }

  async function getStorageInfo() {
    try {
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        const estimate = await navigator.storage.estimate();
        return { usage: estimate.usage || 0, quota: estimate.quota || 0 };
      }
    } catch (error) {
      /* ignora */
    }
    return null;
  }

  /* --------------------------------------------------------------------------
   *  Inizializzazione e API pubblica
   * ------------------------------------------------------------------------ */

  let initialized = false;

  async function init() {
    if (initialized) {
      return getSwState();
    }
    initialized = true;
    if (global.addEventListener) {
      global.addEventListener('online', function () {
        emit('catena:network-changed', { online: true });
      });
      global.addEventListener('offline', function () {
        emit('catena:network-changed', { online: false });
      });
    }
    try {
      await openDb();
    } catch (error) {
      console.warn('[Storage] IndexedDB non disponibile:', error);
    }
    registerServiceWorker();
    return getSwState();
  }

  global.CatenaStorage = {
    CORE_VERSION: CORE_VERSION,
    DB_NAME: DB_NAME,
    init: init,
    getSwState: getSwState,
    getCoreVersion: getCoreVersion,
    sendSwMessage: sendSwMessage,
    applyCoreUpdate: applyCoreUpdate,
    fetchCatalog: fetchCatalog,
    checkForUpdates: checkForUpdates,
    validatePack: validatePack,
    installPack: installPack,
    removePack: removePack,
    importLocalPack: importLocalPack,
    getPackRecords: getPackRecords,
    getPackRecord: getPackRecord,
    getAudioBlob: getAudioBlob,
    getAudioUrl: getAudioUrl,
    saveAudio: saveAudio,
    deleteAudioForPack: deleteAudioForPack,
    getMeta: getMeta,
    setMeta: setMeta,
    deleteMeta: deleteMeta,
    getStorageInfo: getStorageInfo,
    compareVersions: compareVersions,
    formatBytes: formatBytes,
    isOnline: isOnline
  };
})(typeof window !== 'undefined' ? window : this);
