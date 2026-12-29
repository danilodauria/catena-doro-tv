/* ============================================================================
 *  CATENA D'ORO: TV Party Edition — js/app.js
 *  ---------------------------------------------------------------------------
 *  Interfaccia dello STEP 2:
 *   - scelta del ruolo (TV Host, Telecomando, Tavolo unico)
 *   - sala d'attesa TV con pacchetti installati e prova audio
 *   - pannello "Gestione Offline": aggiornamenti del Motore e dei pacchetti,
 *     import locale di quiz/MP3, volume, effetti sonori, spazio usato
 *   - pannello "Guida PDF": libretto completo e guida rapida generati al volo
 *     e rigenerati in automatico quando cambiano Motore o pacchetti
 *  Il collegamento in rete e il motore di gioco arrivano con lo STEP 3.
 *  Licenza: MIT (vedi LICENSE)
 * ========================================================================== */

(function () {
  'use strict';

  const Audio = window.CatenaAudio;
  const Storage = window.CatenaStorage;
  const Guide = window.CatenaGuide;
  const Net = window.CatenaNetwork;
  const Game = window.CatenaGame;
  const GameUi = window.CatenaGameUi;
  const Neura = window.CatenaNeura;
  const AUTHOR = "Danilo D'Auria";
  const EDITION = "CATENA D'ORO: TV Party Edition";
  /* Partita in corso salvata sul dispositivo per riprenderla dopo un ricaricamento. */
  const TOURNAMENT_KEY = 'catena-doro-torneo';
  const TOURNAMENT_MAX_HISTORY = 20;
  const RESUME_KEY = 'catena-doro-partita';
  const RESUME_VERSION = 1;
  const RESUME_MAX_AGE = 24 * 60 * 60 * 1000;
  /* Sessione del telefono salvata per rientrare da solo dopo un ricaricamento. */
  const PHONE_KEY = 'catena-doro-telefono';
  const PHONE_MAX_AGE = 24 * 60 * 60 * 1000;
  const PHONE_MAX_ATTEMPTS = 15;

  const PHASE_LABELS = {
    ruota: 'La Ruota',
    catena: "L'Intesa a Catena",
    pacchi: 'I Pacchi',
    ghigliottina: "L'Ultima Ghigliottina",
    musica: "Il Giradischi d'Oro"
  };

  const ROLE_SCREENS = {
    home: 'screen-home',
    host: 'screen-host',
    controller: 'screen-controller',
    table: 'screen-table'
  };

  const state = {
    role: 'home',
    catalog: null,
    records: [],
    catalogError: null,
    sw: null,
    updateReport: null,
    installing: {},
    preparing: null,
    tournament: null,
    offlineOpen: false,
    guideOpen: false,
    audioHandle: null,
    audioPlayingLabel: '',
    audioOptions: [],
    booted: false,
    hostNet: null,
    hostNetStatus: null,
    hostPlayers: [],
    packChoices: { host: {}, table: {} },
    hostCounters: { playerSeq: 0 },
    connectOpen: false,
    connectWasFullscreen: false,
    hostSession: null,
    client: null,
    clientState: null,
    clientPrivate: null,
    clientKey: null,
    clientPromptKey: '',
    clientAlertTimer: null,
    wakeLock: null,
    wakeLockWanted: false,
    tableSession: null,
    hostPreferredRoom: null,
    reconnectTimer: null,
    reconnectAttempts: 0,
    reconnectWanted: false,
    lastFocus: null
  };

  let resumeLastWrite = 0;

  /* --------------------------------------------------------------------------
   *  Utility DOM
   * ------------------------------------------------------------------------ */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (Storage && typeof Storage.formatBytes === 'function') {
      return Storage.formatBytes(bytes);
    }
    return String(bytes) + ' B';
  }

  function formatDate(value) {
    if (!value) {
      return '—';
    }
    const date = new Date(value);
    if (isNaN(date.getTime())) {
      return String(value);
    }
    try {
      return date.toLocaleString('it-IT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return date.toISOString();
    }
  }

  function toast(message, type) {
    const host = $('#toasts');
    if (!host) {
      return;
    }
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast--' + type : '');
    el.setAttribute('role', 'status');
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(function () {
        if (el.parentNode) {
          el.parentNode.removeChild(el);
        }
      }, 280);
    }, 4200);
  }

  function sfx(name) {
    if (Audio) {
      try {
        Audio.playSfx(name);
      } catch (error) {
        /* ignora */
      }
    }
  }

  /* --------------------------------------------------------------------------
   *  Navigazione tra schermate e ruoli
   * ------------------------------------------------------------------------ */

  function roleFromUrl() {
    try {
      const role = new URLSearchParams(window.location.search).get('role');
      return ROLE_SCREENS[role] ? role : 'home';
    } catch (error) {
      return 'home';
    }
  }

  function updateUrlRole(role) {
    try {
      const url = new URL(window.location.href);
      if (role === 'home') {
        url.searchParams.delete('role');
      } else {
        url.searchParams.set('role', role);
      }
      window.history.replaceState({ role: role }, '', url.pathname + url.search + url.hash);
    } catch (error) {
      /* ignora */
    }
  }

  function showRole(role) {
    if (!ROLE_SCREENS[role]) {
      role = 'home';
    }
    const prevRole = state.role;
    state.role = role;
    document.body.setAttribute('data-role', role);
    $$('.screen').forEach(function (screen) {
      screen.hidden = screen.id !== ROLE_SCREENS[role];
    });
    const active = document.getElementById(ROLE_SCREENS[role]);
    if (active) {
      active.classList.add('is-active');
    }
    updateUrlRole(role);
    if (state.connectOpen && role !== 'host') {
      closeConnectScreen({ noFocus: true });
    }
    if (role !== 'controller') {
      stopReconnect();
      if (prevRole === 'controller') {
        clearPhoneSession();
      }
      if (state.client) {
        /* Uscendo dal ruolo telecomando si lascia la stanza (la TV rimuove il giocatore). */
        try {
          state.client.leave();
        } catch (error) {
          /* ignora */
        }
        state.client = null;
        resetClientView();
      }
    }
    if (role === 'host') {
      renderHostPacks();
      buildHostAudioOptions();
      ensureHostLobby();
    } else if (state.hostNet || state.hostSession) {
      closeHost();
    }
    if (role === 'table') {
      prepareTableLobby();
    } else if (state.tableSession) {
      closeTable();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    focusRoleScreen(role);
  }

  /* --------------------------------------------------------------------------
   *  Stato di rete, audio e installazione
   * ------------------------------------------------------------------------ */

  function renderOnlinePill() {
    const pill = $('#pill-online');
    const text = $('#pill-online-text');
    if (!pill || !text) {
      return;
    }
    const online = navigator.onLine !== false;
    pill.setAttribute('data-state', online ? 'online' : 'offline');
    text.textContent = online ? 'Online' : 'Offline';
    pill.title = online ? 'Connesso: puoi controllare aggiornamenti e scaricare quiz' : 'Offline: il gioco funziona con i contenuti già installati';
  }

  function renderAudioPill() {
    const stateAudio = Audio ? Audio.getState() : null;
    const pill = $('#pill-audio');
    const text = $('#pill-audio-text');
    if (!pill || !text) {
      return;
    }
    if (!stateAudio || !stateAudio.supported) {
      text.textContent = 'Audio non supportato';
      pill.classList.remove('pill--on');
      pill.classList.add('pill--muted');
      return;
    }
    if (stateAudio.muted) {
      text.textContent = 'Audio mutato';
      pill.classList.remove('pill--on');
      pill.classList.add('pill--muted');
    } else if (!stateAudio.unlocked) {
      text.textContent = 'Audio: tocca per attivare';
      pill.classList.remove('pill--on');
      pill.classList.add('pill--muted');
    } else {
      text.textContent = 'Audio attivo ' + Math.round(stateAudio.volume * 100) + '%';
      pill.classList.add('pill--on');
      pill.classList.remove('pill--muted');
    }
    const muteBtn = $('#offline-mute');
    if (muteBtn) {
      muteBtn.textContent = stateAudio.muted ? 'Riattiva audio' : 'Silenzia';
    }
    const volume = $('#offline-volume');
    if (volume && document.activeElement !== volume) {
      volume.value = String(Math.round(stateAudio.volume * 100));
    }
    const audioState = $('#offline-audio-state');
    if (audioState) {
      audioState.textContent = stateAudio.supported
        ? (stateAudio.unlocked ? 'Attivo' : 'Da sbloccare con un tocco') + (stateAudio.muted ? ' · mutato' : '')
        : 'Non supportato';
    }
  }

  function setupInstallPrompt() {
    const button = $('#btn-install');
    if (!button) {
      return;
    }
    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      window.__catenaInstallPrompt = event;
      button.hidden = false;
    });
    window.addEventListener('appinstalled', function () {
      window.__catenaInstallPrompt = null;
      button.hidden = true;
      toast("App installata: ora puoi aprirla anche senza connessione.", 'success');
    });
    button.addEventListener('click', function () {
      const prompt = window.__catenaInstallPrompt;
      if (!prompt) {
        button.hidden = true;
        return;
      }
      prompt.prompt();
      if (prompt.userChoice && typeof prompt.userChoice.then === 'function') {
        prompt.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted') {
            button.hidden = true;
          }
          window.__catenaInstallPrompt = null;
        });
      }
    });
  }

  /* --------------------------------------------------------------------------
   *  Dati: catalogo e pacchetti
   * ------------------------------------------------------------------------ */

  async function loadData() {
    try {
      state.catalog = await Storage.fetchCatalog();
      state.catalogError = null;
    } catch (error) {
      state.catalogError = error && error.message ? error.message : String(error);
    }
    try {
      state.records = await Storage.getPackRecords();
    } catch (error) {
      state.records = [];
    }
    renderVersions();
    renderHostPacks();
    renderPackChoice('host');
    renderPackChoice('table');
    updatePackReminder();
    buildHostAudioOptions();
    renderPrepareButtons();
    if (state.offlineOpen) {
      await renderOfflinePanel();
    }
  }

  function installedCoreVersion() {
    return Storage.CORE_VERSION || '1.13.0';
  }

  function renderVersions() {
    const version = installedCoreVersion();
    const label = 'Motore v' + version;
    ['#home-core-version', '#host-core-badge', '#footer-version'].forEach(function (selector) {
      const el = $(selector);
      if (el) {
        el.textContent = label;
      }
    });
    /* Riga di credito fissa e automatica: nome progetto, Motore, autore, licenze */
    const author = $('#footer-author');
    if (author) {
      author.textContent = AUTHOR;
    }
    const credit = $('#footer-credit');
    if (credit) {
      credit.textContent = EDITION + ' · ' + label + ' · di ' + AUTHOR + ' · cod. MIT · quiz CC BY-SA 4.0';
    }
  }

  function packPhaseLabels(pack) {
    if (!pack || !pack.fasi) {
      return [];
    }
    return Object.keys(pack.fasi).map(function (key) {
      return PHASE_LABELS[key] || key;
    });
  }

  function packSetCount(pack) {
    if (!pack || !pack.fasi) {
      return 0;
    }
    return Object.keys(pack.fasi).reduce(function (total, key) {
      return total + (Array.isArray(pack.fasi[key]) ? pack.fasi[key].length : 0);
    }, 0);
  }

  /* --------------------------------------------------------------------------
   *  Schermata HOST: pacchetti e prova audio
   * ------------------------------------------------------------------------ */

  function renderHostPacks() {
    const host = $('#host-packs');
    if (!host) {
      return;
    }
    const records = state.records || [];
    if (!records.length) {
      host.innerHTML =
        '<div class="empty-state">' +
        '<p>Nessun pacchetto quiz installato su questo dispositivo. Premi <strong>Prepara il gioco</strong> (o apri <strong>Gestione Offline</strong>) e scarica i pacchetti gratuiti del catalogo: bastano pochi secondi.</p>' +
        '<button class="btn btn--primary btn--sm" type="button" data-host-action="open-offline">Installa i pacchetti</button>' +
        '</div>';
      return;
    }
    host.innerHTML = records
      .map(function (record) {
        const phases = packPhaseLabels(record.data);
        const sets = packSetCount(record.data);
        const source = record.source === 'locale' ? 'Importato da file' : 'Catalogo';
        return (
          '<div class="pack-item">' +
          '<div class="pack-item__main">' +
          '<div class="pack-item__title">' +
          escapeHtml(record.name || record.id) +
          '<span class="badge badge--muted">v' + escapeHtml(record.version || '—') + '</span>' +
          '<span class="badge badge--green">Pronto</span>' +
          '</div>' +
          '<div class="pack-item__meta">' +
          escapeHtml(source) +
          ' · ' + sets + ' set · ' +
          phases.map(function (label) {
            return '<span class="tag">' + escapeHtml(label) + '</span>';
          }).join(' ') +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  /* Promemoria sulla TV: invita a installare i pacchetti prima di giocare. */
  function updatePackReminder() {
    const missing = packsForGame().length === 0;
    ['#host-pack-alert', '#table-pack-alert'].forEach(function (selector) {
      const box = $(selector);
      if (box) {
        box.hidden = !missing;
      }
    });
  }

  function demoTraccia() {
    return {
      tipo: 'sintesi',
      bpm: 108,
      strumento: 'synth',
      melodia: [
        ['C5', 1], ['E5', 1], ['G5', 1], ['E5', 1],
        ['A4', 1], ['C5', 1], ['E5', 1], ['D5', 1],
        ['F5', 1], ['A5', 1], ['G5', 1], ['E5', 1],
        ['C5', 1.5], ['E5', 0.5], ['G5', 1], ['C5', 1]
      ],
      basso: [
        ['C3', 2], ['A2', 2], ['F2', 2], ['G2', 2],
        ['C3', 2], ['A2', 2], ['F2', 2], ['G2', 2]
      ]
    };
  }

  function collectAudioOptions() {
    const options = [
      { key: 'demo', label: 'Melodia dimostrativa originale (sintetizzata)', traccia: demoTraccia() }
    ];
    (state.records || []).forEach(function (record) {
      const pack = record.data;
      if (!pack || !pack.fasi) {
        return;
      }
      const musicaSets = Array.isArray(pack.fasi.musica) ? pack.fasi.musica : [];
      musicaSets.forEach(function (set) {
        (set.domande || []).forEach(function (domanda, qIndex) {
          const traccia = domanda.traccia;
          if (!traccia || traccia.tipo !== 'sintesi') {
            return;
          }
          const titolo = traccia.titolo || domanda.titolo || 'Brano';
          const artista = traccia.artista || domanda.artista || '';
          options.push({
            key: record.id + '|' + (set.id || '') + '|' + qIndex,
            label: (set.decennio ? '[' + set.decennio + '] ' : '') + titolo + (artista ? ' — ' + artista : ''),
            traccia: traccia
          });
        });
      });
      const assets = Array.isArray(pack.assets) ? pack.assets : [];
      assets.forEach(function (asset) {
        options.push({
          key: 'audio|' + record.id + '|' + asset,
          label: (record.name || record.id) + ' — ' + asset + ' (MP3 personale)',
          traccia: { tipo: 'audio', file: asset, titolo: asset.split('/').pop() },
          packId: record.id
        });
      });
    });
    return options;
  }

  function buildHostAudioOptions() {
    const select = $('#host-audio-select');
    if (!select) {
      return;
    }
    const previous = select.value;
    state.audioOptions = collectAudioOptions();
    select.innerHTML = state.audioOptions
      .map(function (option) {
        return '<option value="' + escapeHtml(option.key) + '">' + escapeHtml(option.label) + '</option>';
      })
      .join('');
    if (previous && state.audioOptions.some(function (option) { return option.key === previous; })) {
      select.value = previous;
    }
  }

  function stopHostAudio(message) {
    if (state.audioHandle) {
      try {
        state.audioHandle.stop();
      } catch (error) {
        /* ignora */
      }
      state.audioHandle = null;
    }
    const status = $('#host-audio-status');
    if (status) {
      status.classList.remove('is-playing');
      status.textContent = message || '';
    }
    state.audioPlayingLabel = '';
  }

  async function playSelectedAudio() {
    const select = $('#host-audio-select');
    const status = $('#host-audio-status');
    if (!select || !status) {
      return;
    }
    stopHostAudio('');
    const option = state.audioOptions.find(function (item) {
      return item.key === select.value;
    });
    if (!option) {
      status.textContent = 'Scegli un brano dall\'elenco.';
      return;
    }
    if (!Audio) {
      status.textContent = 'Motore audio non disponibile.';
      return;
    }
    await Audio.unlock();
    const playOptions = {};
    if (option.packId) {
      playOptions.packId = option.packId;
      playOptions.resolveAudio = function (file) {
        return Storage.getAudioUrl(option.packId, file);
      };
    }
    const handle = Audio.playTraccia(option.traccia, playOptions);
    state.audioHandle = handle;
    state.audioPlayingLabel = option.label;
    status.classList.add('is-playing');
    status.textContent = 'In riproduzione: ' + option.label;
    handle.finished.then(function (result) {
      if (state.audioHandle !== handle) {
        return;
      }
      state.audioHandle = null;
      status.classList.remove('is-playing');
      if (result && result.ok) {
        status.textContent = 'Fine del brano: ' + option.label;
      } else {
        status.textContent = 'Impossibile riprodurre il brano' + (result && result.error ? ': ' + result.error : '.');
      }
    });
  }

  /* --------------------------------------------------------------------------
   *  Prepara il gioco: scarica in sequenza i quiz mancanti o da aggiornare
   * ------------------------------------------------------------------------ */

  function packsToPrepare() {
    const entries = state.catalog && Array.isArray(state.catalog.packs) ? state.catalog.packs : [];
    return entries.filter(function (entry) {
      const status = catalogPackStatus(entry);
      return status.key === 'missing' || status.key === 'update';
    });
  }

  function renderPrepareButtons() {
    const busy = Boolean(state.preparing);
    const todo = packsToPrepare();
    $$('[data-prepare-packs]').forEach(function (button) {
      if (busy) {
        button.disabled = true;
        button.textContent = 'Preparazione ' + state.preparing.done + '/' + state.preparing.total +
          (state.preparing.current ? ' · ' + state.preparing.current : '');
      } else {
        button.disabled = todo.length === 0 || !state.catalog;
        button.textContent = !state.catalog
          ? 'Prepara il gioco'
          : todo.length
            ? 'Prepara il gioco (' + todo.length + ' quiz)'
            : 'Quiz già pronti';
      }
    });
  }

  async function prepareAllPacks() {
    if (state.preparing) {
      return;
    }
    if (!state.catalog) {
      toast('Catalogo non disponibile: collegati a internet e riprova.', 'error');
      return;
    }
    const todo = packsToPrepare();
    if (!todo.length) {
      toast('Tutti i quiz sono già pronti sul dispositivo.', 'success');
      renderPrepareButtons();
      return;
    }
    if (navigator.onLine === false) {
      toast('Sei offline: collegati a internet per scaricare i quiz.', 'error');
      return;
    }
    state.preparing = { done: 0, total: todo.length, current: '' };
    let currentId = null;
    renderPrepareButtons();
    sfx('click');
    try {
      for (let i = 0; i < todo.length; i++) {
        const entry = todo[i];
        currentId = entry.id;
        state.preparing.current = entry.name || entry.id;
        state.installing[entry.id] = 'Preparazione del download…';
        renderPrepareButtons();
        if (state.offlineOpen) {
          renderOfflinePacks();
        }
        await Storage.installPack(entry, function (progress) {
          state.installing[entry.id] = (progress && progress.message) || 'Download in corso…';
          renderPrepareButtons();
          if (state.offlineOpen) {
            renderOfflinePacks();
          }
        });
        delete state.installing[entry.id];
        currentId = null;
        state.preparing.done = i + 1;
        renderPrepareButtons();
        if (state.offlineOpen) {
          renderOfflinePacks();
        }
      }
      await loadData();
      toast('Quiz pronti: ' + todo.length + ' pacchetti installati. Ora puoi giocare anche senza internet.', 'success');
      sfx('correct');
      if (state.offlineOpen) {
        await renderOfflinePanel();
      }
    } catch (error) {
      if (currentId) {
        delete state.installing[currentId];
      }
      await loadData();
      toast('Download interrotto: ' + (error && error.message ? error.message : String(error)) + '. Premi di nuovo «Prepara il gioco» per riprovare.', 'error');
      sfx('wrong');
    } finally {
      state.preparing = null;
      renderPrepareButtons();
      if (state.offlineOpen) {
        renderOfflinePacks();
      }
    }
  }

  /* --------------------------------------------------------------------------
   *  Torneo: punti cumulativi su più partite (salvati sul dispositivo)
   * ------------------------------------------------------------------------ */

  function loadTournament() {
    try {
      if (!window.localStorage) {
        return null;
      }
      const raw = window.localStorage.getItem(TOURNAMENT_KEY);
      if (!raw) {
        return null;
      }
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || typeof data.name !== 'string' || !data.name.trim() || !Array.isArray(data.players)) {
        window.localStorage.removeItem(TOURNAMENT_KEY);
        return null;
      }
      return {
        v: 1,
        name: data.name.trim(),
        createdAt: data.createdAt || Date.now(),
        updatedAt: data.updatedAt || Date.now(),
        players: data.players
          .filter(function (p) { return p && typeof p.name === 'string'; })
          .map(function (p) {
            return { name: p.name, points: Math.max(0, Number(p.points) || 0), games: Math.max(0, Number(p.games) || 0) };
          }),
        history: Array.isArray(data.history) ? data.history.slice(0, TOURNAMENT_MAX_HISTORY) : []
      };
    } catch (error) {
      return null;
    }
  }

  function saveTournament() {
    try {
      if (window.localStorage && state.tournament) {
        window.localStorage.setItem(TOURNAMENT_KEY, JSON.stringify(state.tournament));
      }
    } catch (error) {
      /* memoria piena: il torneo resta valido per questa sessione */
    }
  }

  function removeTournament() {
    state.tournament = null;
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(TOURNAMENT_KEY);
      }
    } catch (error) {
      /* ignora */
    }
  }

  function renderTorneoButtons() {
    const t = state.tournament;
    const label = t ? 'Torneo: ' + (t.name.length > 18 ? t.name.slice(0, 17) + '…' : t.name) : 'Torneo';
    $$('[data-open-torneo]').forEach(function (button) {
      button.textContent = label;
    });
  }

  function recordTournamentGame(players, mode) {
    if (!state.tournament || !Array.isArray(players) || !players.length) {
      return;
    }
    const t = state.tournament;
    const scores = players.map(function (p) {
      return {
        name: String((p && p.name) || '').trim() || 'Giocatore',
        score: Math.max(0, Number(p && p.score) || 0)
      };
    });
    scores.forEach(function (item) {
      let row = t.players.find(function (p) {
        return p.name.toLowerCase() === item.name.toLowerCase();
      });
      if (!row) {
        row = { name: item.name, points: 0, games: 0 };
        t.players.push(row);
      }
      row.points += item.score;
      row.games += 1;
    });
    t.history = [{
      at: Date.now(),
      mode: mode === 'table' ? 'Tavolo unico' : 'TV + telefoni',
      scores: scores.slice().sort(function (a, b) { return b.score - a.score; })
    }].concat(t.history).slice(0, TOURNAMENT_MAX_HISTORY);
    t.updatedAt = Date.now();
    saveTournament();
    renderTorneoButtons();
    const modal = $('#modal-torneo');
    if (modal && !modal.hidden) {
      renderTorneoPanel();
    }
    toast('Torneo «' + t.name + '»: punti aggiornati.', 'success');
  }

  function renderTorneoPanel() {
    const body = $('#torneo-body');
    if (!body) {
      return;
    }
    const t = state.tournament;
    if (!t) {
      body.innerHTML =
        '<p class="panel__text">Il torneo somma i punti di più partite sullo stesso dispositivo. Scrivi un nome, gioca una partita (TV + telefoni oppure Tavolo unico) e alla premiazione i punti si aggiungono da soli ai giocatori o alle squadre con lo stesso nome. Nessun account, nessun server: resta tutto in questo browser.</p>' +
        '<div class="controller-form torneo-setup">' +
        '<label for="torneo-nome">Nome del torneo</label>' +
        '<input class="field-input" id="torneo-nome" type="text" maxlength="30" placeholder="Es. Serata del venerdì" autocomplete="off" aria-describedby="torneo-help">' +
        '</div>' +
        '<div class="row"><button class="btn btn--primary" type="button" data-torneo-action="start">Inizia torneo</button></div>' +
        '<p class="fineprint" id="torneo-help" style="margin-top: 10px;">Puoi iniziare il torneo prima o durante una partita: i punti della partita in corso contano se il torneo è attivo quando la partita finisce.</p>';
      return;
    }
    const ranking = t.players.slice().sort(function (a, b) {
      return b.points - a.points || a.name.localeCompare(b.name);
    });
    const standings = ranking.length
      ? '<ol class="torneo-standings">' + ranking.map(function (p, index) {
          return '<li class="torneo-row"' + (index === 0 ? ' is-first' : '') + '>' +
            '<span class="torneo-row__pos">' + (index + 1) + '°</span>' +
            '<span class="torneo-row__name">' + escapeHtml(p.name) + '</span>' +
            '<span class="torneo-row__meta">' + p.games + (p.games === 1 ? ' partita' : ' partite') + '</span>' +
            '<strong class="torneo-row__pts">' + p.points + ' punti</strong>' +
            '</li>';
        }).join('') + '</ol>'
      : '<p class="panel__text">Nessuna partita registrata. Inizia una partita: al termine i punti compariranno qui.</p>';
    const recent = t.history.slice(0, 4).map(function (game) {
      return '<li><span class="fineprint">' + formatDate(game.at) + ' · ' + escapeHtml(game.mode) + '</span><br>' +
        game.scores.map(function (s) { return escapeHtml(s.name) + ' ' + s.score; }).join(' · ') + '</li>';
    }).join('');
    body.innerHTML =
      '<div class="torneo-head">' +
      '<span class="badge badge--green">In corso</span>' +
      '<strong>' + escapeHtml(t.name) + '</strong>' +
      '<span class="fineprint">' + t.history.length + (t.history.length === 1 ? ' partita' : ' partite') + ' · aggiornato ' + formatDate(t.updatedAt) + '</span>' +
      '</div>' +
      standings +
      (recent ? '<div class="torneo-history"><h3>Ultime partite</h3><ul>' + recent + '</ul></div>' : '') +
      '<div class="row torneo-actions">' +
      '<button class="btn btn--ghost btn--sm" type="button" data-torneo-action="reset">Azzera punti</button>' +
      '<button class="btn btn--danger btn--sm" type="button" data-torneo-action="close">Chiudi torneo</button>' +
      '</div>';
  }

  /* --------------------------------------------------------------------------
   *  Modale Gestione Offline
   * ------------------------------------------------------------------------ */

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) {
      return;
    }
    if (!openDialog()) {
      state.lastFocus = document.activeElement;
    }
    modal.hidden = false;
    document.body.classList.add('modal-open');
    const panel = $('.modal__panel', modal);
    if (panel) {
      panel.focus({ preventScroll: true });
    }
    if (id === 'modal-offline') {
      state.offlineOpen = true;
      renderOfflinePanel();
    }
    if (id === 'modal-guide') {
      state.guideOpen = true;
      renderGuidePanel();
      if (Guide) {
        Guide.ensureFresh({}).then(renderGuidePanel);
      }
    }
    if (id === 'modal-torneo') {
      renderTorneoPanel();
    }
    sfx('nav');
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) {
      return;
    }
    modal.hidden = true;
    if (id === 'modal-keyboard') {
      kbTarget = null;
    }
    if (id === 'modal-offline') {
      state.offlineOpen = false;
    }
    if (id === 'modal-guide') {
      state.guideOpen = false;
    }
    const anyOpen = $$('.modal').some(function (item) {
      return !item.hidden;
    });
    if (!anyOpen) {
      document.body.classList.remove('modal-open');
    }
    const restore = state.lastFocus;
    state.lastFocus = null;
    if (!anyOpen && restore && typeof restore.focus === 'function' && isVisibleElement(restore)) {
      restore.focus({ preventScroll: true });
    } else if (!anyOpen) {
      focusRoleScreen(state.role);
    }
    sfx('click');
  }

  function catalogPackStatus(entry) {
    const record = (state.records || []).find(function (item) {
      return item.id === entry.id;
    });
    const coreVersion = installedCoreVersion();
    if (entry.minCoreVersion && Storage.compareVersions(coreVersion, entry.minCoreVersion) < 0) {
      return { key: 'incompatible', label: 'Richiede Motore ' + entry.minCoreVersion, record: record };
    }
    if (!record) {
      return { key: 'missing', label: 'Non installato', record: null };
    }
    const delta = Storage.compareVersions(entry.version || '0.0.0', record.version || '0.0.0');
    if (delta > 0) {
      return { key: 'update', label: 'Aggiornamento disponibile', record: record };
    }
    return { key: 'installed', label: 'Installato', record: record };
  }

  function packMetaHtml(pack, entry, record) {
    const items = [];
    if (entry && entry.description) {
      items.push(escapeHtml(entry.description));
    } else if (pack && pack.description) {
      items.push(escapeHtml(pack.description));
    }
    return items.join(' ');
  }

  function packFacetsHtml(pack, entry) {
    const sets = entry && entry.sets ? entry.sets : null;
    let html = '';
    if (sets) {
      html = Object.keys(sets)
        .map(function (phase) {
          return '<span class="tag">' + escapeHtml(PHASE_LABELS[phase] || phase) + ' · ' + escapeHtml(sets[phase]) + ' set</span>';
        })
        .join(' ');
    } else if (pack) {
      html = packPhaseLabels(pack)
        .map(function (label) {
          return '<span class="tag">' + escapeHtml(label) + '</span>';
        })
        .join(' ');
    }
    return html;
  }

  function renderOfflinePacks() {
    const host = $('#offline-packs');
    const count = $('#offline-packs-count');
    if (!host) {
      return;
    }
    const catalog = state.catalog;
    const entries = catalog && Array.isArray(catalog.packs) ? catalog.packs : [];
    const catalogIds = entries.map(function (entry) {
      return entry.id;
    });
    const localPacks = (state.records || []).filter(function (record) {
      return record.source === 'locale' || catalogIds.indexOf(record.id) === -1;
    });

    let html = '';
    if (!entries.length) {
      html +=
        '<div class="empty-state">' +
        '<p>Catalogo non disponibile' + (state.catalogError ? ': ' + escapeHtml(state.catalogError) : '') + '. Controlla la connessione e tocca «Controlla aggiornamenti».</p>' +
        '</div>';
    }

    entries.forEach(function (entry) {
      const status = catalogPackStatus(entry);
      const record = status.record;
      const busy = state.installing[entry.id];
      const packData = record ? record.data : null;
      const canInstall = status.key === 'missing' || status.key === 'update';
      let actions = '';
      if (status.key === 'missing') {
        actions += '<button class="btn btn--primary btn--sm" type="button" data-pack-action="install" data-pack-id="' + escapeHtml(entry.id) + '"' + (busy ? ' disabled' : '') + '>Installa</button>';
      } else if (status.key === 'update') {
        actions += '<button class="btn btn--primary btn--sm" type="button" data-pack-action="install" data-pack-id="' + escapeHtml(entry.id) + '"' + (busy ? ' disabled' : '') + '>Aggiorna a v' + escapeHtml(entry.version) + '</button>';
      } else if (status.key === 'installed') {
        actions += '<button class="btn btn--ghost btn--sm" type="button" data-pack-action="install" data-pack-id="' + escapeHtml(entry.id) + '"' + (busy ? ' disabled' : '') + '>Reinstalla</button>';
      }
      if (record) {
        actions += '<button class="btn btn--danger btn--sm" type="button" data-pack-action="remove" data-pack-id="' + escapeHtml(entry.id) + '"' + (busy ? ' disabled' : '') + '>Rimuovi</button>';
      }

      html +=
        '<article class="offline-card" data-pack-card="' + escapeHtml(entry.id) + '">' +
        '<div class="offline-card__main">' +
        '<div class="offline-card__title">' +
        '<h3>' + escapeHtml(entry.name || entry.id) + '</h3>' +
        '<span class="badge badge--muted">v' + escapeHtml(entry.version || '—') + '</span>' +
        (entry.license ? '<span class="tag">' + escapeHtml(entry.license) + '</span>' : '') +
        '</div>' +
        '<p class="offline-card__desc">' + packMetaHtml(packData, entry, record) + '</p>' +
        '<ul class="offline-card__meta">' +
        '<li>' + packFacetsHtml(packData, entry) + '</li>' +
        '<li>Dimensione: ' + formatBytes(entry.bytes || (record && record.bytes) || 0) + '</li>' +
        (record ? '<li>Installato: ' + formatDate(record.installedAt) + '</li>' : '') +
        '</ul>' +
        '</div>' +
        '<div class="offline-card__side">' +
        '<span class="status-badge" data-status="' + status.key + '">' + escapeHtml(status.label) + '</span>' +
        '<div class="offline-card__actions">' + actions + '</div>' +
        '</div>' +
        (busy
          ? '<div class="progress-row">' +
            '<div class="progress progress--indeterminate"><div class="progress__bar"></div></div>' +
            '<span class="progress-row__text">' + escapeHtml(busy) + '</span>' +
            '</div>'
          : '') +
        '</article>';
    });

    localPacks.forEach(function (record) {
      const busy = state.installing[record.id];
      const assets = record.data && Array.isArray(record.data.assets) ? record.data.assets.length : 0;
      html +=
        '<article class="offline-card" data-pack-card="' + escapeHtml(record.id) + '">' +
        '<div class="offline-card__main">' +
        '<div class="offline-card__title">' +
        '<h3>' + escapeHtml(record.name || record.id) + '</h3>' +
        '<span class="badge badge--muted">v' + escapeHtml(record.version || '—') + '</span>' +
        '<span class="badge badge--blue">Importato da file</span>' +
        '</div>' +
        '<p class="offline-card__desc">' + escapeHtml((record.data && record.data.description) || 'Pacchetto locale non presente nel catalogo.') + '</p>' +
        '<ul class="offline-card__meta">' +
        '<li>' + packFacetsHtml(record.data, null) + '</li>' +
        '<li>File audio: ' + assets + '</li>' +
        '<li>Importato: ' + formatDate(record.installedAt) + '</li>' +
        '</ul>' +
        '</div>' +
        '<div class="offline-card__side">' +
        '<span class="status-badge" data-status="local">Locale</span>' +
        '<div class="offline-card__actions">' +
        '<button class="btn btn--danger btn--sm" type="button" data-pack-action="remove" data-pack-id="' + escapeHtml(record.id) + '"' + (busy ? ' disabled' : '') + '>Rimuovi</button>' +
        '</div>' +
        '</div>' +
        '</article>';
    });

    host.innerHTML = html;

    if (count) {
      const installedCount = (state.records || []).filter(function (record) {
        return catalogIds.indexOf(record.id) !== -1;
      }).length;
      count.textContent = installedCount + ' / ' + entries.length + ' installati' + (localPacks.length ? ' · ' + localPacks.length + ' locali' : '');
    }
  }

  async function renderOfflinePanel() {
    const coreVersion = await Storage.getCoreVersion();
    const sw = Storage.getSwState();
    state.sw = sw;
    const catalogCore = state.catalog && state.catalog.core ? state.catalog.core : null;
    const stCore = $('#st-core');
    if (stCore) {
      stCore.textContent = 'v' + coreVersion;
    }
    const stSw = $('#st-sw');
    if (stSw) {
      stSw.textContent = sw.supported ? (sw.waiting ? 'Aggiornamento pronto' : 'Attivo') : 'Non supportato';
    }
    const stCatalog = $('#st-catalog');
    if (stCatalog) {
      stCatalog.textContent = state.catalog ? 'v' + (catalogCore ? catalogCore.version : '—') : 'Non disponibile';
    }
    const storageInfo = await Storage.getStorageInfo();
    const stStorage = $('#st-storage');
    if (stStorage) {
      stStorage.textContent = storageInfo ? formatBytes(storageInfo.usage) + ' / ' + formatBytes(storageInfo.quota) : 'Non disponibile';
    }
    const rowCore = $('#row-core-update');
    const coreButton = $('#btn-core-update');
    const coreNote = $('#core-update-note');
    const updateAvailable = Boolean(catalogCore && Storage.compareVersions(catalogCore.version, coreVersion) > 0);
    if (rowCore && coreButton && coreNote) {
      if (updateAvailable || sw.waiting) {
        rowCore.hidden = false;
        coreButton.disabled = !(updateAvailable || sw.waiting);
        coreButton.textContent = sw.waiting ? 'Attiva il nuovo Motore' : 'Aggiorna il Motore a v' + catalogCore.version;
        coreNote.textContent = (catalogCore && catalogCore.notes) || 'Nuova versione del Motore disponibile.';
      } else {
        rowCore.hidden = true;
      }
    }
    renderOnlinePill();
    renderOfflinePacks();
    renderAudioPill();
  }

  function packEntryById(id) {
    if (!state.catalog || !Array.isArray(state.catalog.packs)) {
      return null;
    }
    return state.catalog.packs.find(function (entry) {
      return entry.id === id;
    }) || null;
  }

  async function installPackById(id) {
    const entry = packEntryById(id);
    if (!entry || state.installing[id]) {
      return;
    }
    state.installing[id] = 'Preparazione del download…';
    renderOfflinePacks();
    sfx('click');
    try {
      await Storage.installPack(entry, function (progress) {
        state.installing[id] = (progress && progress.message) || 'Download in corso…';
        renderOfflinePacks();
      });
      delete state.installing[id];
      await loadData();
      toast('Pacchetto «' + (entry.name || entry.id) + '» installato: ora funziona anche offline.', 'success');
      sfx('correct');
      if (state.offlineOpen) {
        await renderOfflinePanel();
      }
    } catch (error) {
      delete state.installing[id];
      renderOfflinePacks();
      toast('Installazione non riuscita: ' + (error && error.message ? error.message : String(error)), 'error');
      sfx('wrong');
    }
  }

  async function removePackById(id) {
    const record = (state.records || []).find(function (item) {
      return item.id === id;
    });
    const name = record ? record.name || record.id : id;
    if (!window.confirm('Rimuovere il pacchetto «' + name + '»? Potrai reinstallarlo dal catalogo se è un pacchetto ufficiale (i quiz importati da file andranno persi).')) {
      return;
    }
    try {
      await Storage.removePack(id);
      await loadData();
      toast('Pacchetto «' + name + '» rimosso: spazio liberato.', 'success');
      if (state.role === 'host') {
        stopHostAudio('');
      }
      if (state.offlineOpen) {
        await renderOfflinePanel();
      }
    } catch (error) {
      toast('Rimozione non riuscita: ' + (error && error.message ? error.message : String(error)), 'error');
    }
  }

  async function checkUpdates() {
    const button = $('#btn-check-updates');
    const message = $('#offline-msg');
    if (button) {
      button.disabled = true;
      button.textContent = 'Controllo in corso…';
    }
    if (message) {
      message.textContent = 'Controllo del catalogo e del Motore…';
    }
    try {
      const report = await Storage.checkForUpdates();
      state.catalog = report.catalog;
      state.updateReport = report;
      state.records = await Storage.getPackRecords();
      renderPrepareButtons();
      const updates = (report.catalog.packs || []).filter(function (entry) {
        const status = catalogPackStatus(entry);
        return status.key === 'update' || status.key === 'missing';
      });
      const coreNeeds = report.core.updateAvailable || report.core.waiting;
      if (message) {
        message.textContent = coreNeeds
          ? 'Motore: nuova versione v' + report.core.available + ' disponibile. ' + report.core.notes
          : 'Motore aggiornato (v' + report.core.installed + '). ' +
            (updates.length
              ? updates.length + ' pacchetti da installare o aggiornare.'
              : 'Tutti i pacchetti del catalogo sono già aggiornati.');
      }
      toast(coreNeeds || updates.length ? 'Ci sono aggiornamenti disponibili.' : 'Tutto aggiornato: nessuna novità.', 'success');
      if (state.offlineOpen) {
        await renderOfflinePanel();
      }
    } catch (error) {
      if (message) {
        message.textContent = 'Controllo non riuscito: ' + (error && error.message ? error.message : String(error));
      }
      toast('Impossibile controllare gli aggiornamenti: ' + (error && error.message ? error.message : String(error)), 'error');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Controlla aggiornamenti';
      }
    }
  }

  async function applyCoreUpdateFromUi() {
    const button = $('#btn-core-update');
    if (button) {
      button.disabled = true;
      button.textContent = 'Aggiornamento in corso…';
    }
    try {
      await Storage.applyCoreUpdate();
      toast('Nuovo Motore attivato: la pagina si ricarica.', 'success');
    } catch (error) {
      toast('Aggiornamento del Motore non riuscito: ' + (error && error.message ? error.message : String(error)), 'error');
      if (button) {
        button.disabled = false;
        button.textContent = 'Riprova aggiornamento Motore';
      }
    }
  }

  async function importLocalFromUi() {
    const jsonInput = $('#import-json');
    const audioInput = $('#import-audio');
    const log = $('#import-log');
    const button = $('#btn-import');
    const jsonFile = jsonInput && jsonInput.files && jsonInput.files[0];
    if (!jsonFile) {
      if (log) {
        log.textContent = 'Seleziona prima il file JSON del pacchetto.';
      }
      toast('Seleziona il file JSON del pacchetto da importare.', 'error');
      return;
    }
    if (button) {
      button.disabled = true;
    }
    if (log) {
      log.textContent = 'Importazione in corso…';
    }
    try {
      const record = await Storage.importLocalPack({
        jsonFile: jsonFile,
        audioFiles: audioInput && audioInput.files ? Array.from(audioInput.files) : [],
        onProgress: function (info) {
          if (log) {
            log.textContent = (info && info.message) || 'Importazione…';
          }
        }
      });
      await loadData();
      if (jsonInput) {
        jsonInput.value = '';
      }
      if (audioInput) {
        audioInput.value = '';
      }
      if (log) {
        log.textContent = 'Importato: ' + (record.name || record.id) + ' v' + record.version + '.';
      }
      toast('Pacchetto locale importato: disponibile anche offline.', 'success');
      sfx('correct');
      if (state.offlineOpen) {
        await renderOfflinePanel();
      }
    } catch (error) {
      const text = error && error.message ? error.message : String(error);
      if (log) {
        log.textContent = 'Errore: ' + text;
      }
      toast('Importazione non riuscita: ' + text, 'error');
      sfx('wrong');
    } finally {
      if (button) {
        button.disabled = false;
      }
    }
  }

  /* --------------------------------------------------------------------------
   *  Modale Guida PDF
   * ------------------------------------------------------------------------ */

  function renderGuidePanel() {
    if (!Guide) {
      return;
    }
    const info = Guide.getState ? Guide.getState() : null;
    const statusBox = $('#guide-status');
    const statusText = $('#guide-status-text');
    const coreEl = $('#guide-core');
    const generatedEl = $('#guide-generated');
    if (!info) {
      return;
    }
    if (statusBox) {
      statusBox.setAttribute('data-state', info.status || 'idle');
    }
    if (statusText) {
      if (info.status === 'ready') {
        statusText.textContent = 'Guida aggiornata e pronta';
      } else if (info.status === 'building' || info.busy) {
        statusText.textContent = 'Composizione della guida in corso…';
      } else if (info.status === 'error') {
        statusText.textContent = 'Errore nella generazione: ' + (info.error || 'sconosciuto');
      } else {
        statusText.textContent = 'Preparazione della guida…';
      }
    }
    if (coreEl) {
      coreEl.textContent = 'v' + (info.coreVersion || installedCoreVersion());
    }
    if (generatedEl) {
      generatedEl.textContent = info.generatedAt ? formatDate(info.generatedAt) : '—';
    }
    ['completa', 'rapida'].forEach(function (variant) {
      const meta = $('[data-guide-meta="' + variant + '"]');
      const variantInfo = info.variants ? info.variants[variant] : null;
      if (meta) {
        if (variantInfo) {
          meta.textContent = variantInfo.pages + ' pagine · ' + formatBytes(variantInfo.bytes) + ' · pronta per visione, download e stampa';
        } else if (info.status === 'error') {
          meta.textContent = 'Non disponibile: ' + (info.error || 'errore');
        } else {
          meta.textContent = 'In preparazione…';
        }
      }
      $$('[data-guide-action][data-variant="' + variant + '"]').forEach(function (button) {
        button.disabled = !variantInfo;
      });
    });
    const regen = $('#btn-guide-regen');
    if (regen) {
      regen.disabled = Boolean(info.busy);
      regen.textContent = info.busy ? 'Rigenerazione in corso…' : 'Rigenera ora';
    }
    const core = state.catalog && state.catalog.core ? state.catalog.core : null;
    const newsVersion = $('#news-version');
    if (newsVersion) {
      newsVersion.textContent = core && core.version ? 'v' + core.version : '—';
    }
    const newsNotes = $('#news-notes');
    if (newsNotes) {
      newsNotes.textContent = (core && core.notes) || 'Nessuna nota per questa versione.';
    }
  }

  function guideAction(action, variant) {
    if (!Guide) {
      return;
    }
    const info = Guide.getState ? Guide.getState() : null;
    if (!info || !info.variants || !info.variants[variant]) {
      toast('La guida è ancora in preparazione: riprova tra un istante.', 'error');
      return;
    }
    if (action === 'open') {
      const opened = Guide.open(variant);
      toast(opened ? 'Guida aperta in una nuova scheda: puoi leggerla o stamparla dal lettore PDF.' : 'Il browser ha bloccato la nuova scheda: scarico il PDF.', 'success');
    } else if (action === 'download') {
      const name = Guide.download(variant);
      if (name) {
        toast('Download avviato: ' + name + '.', 'success');
      }
    }
  }

  /* --------------------------------------------------------------------------
   *  Modalità TV: navigazione con il telecomando, schermo intero
   * ------------------------------------------------------------------------ */

  const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function isVisibleElement(el) {
    if (!el || el.hidden) {
      return false;
    }
    if (el.closest && el.closest('[hidden]')) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  }

  function openDialog() {
    return $$('.modal').find(function (modal) {
      return !modal.hidden;
    }) || null;
  }

  function focusablesIn(scope) {
    if (!scope) {
      return [];
    }
    return $$(FOCUSABLE_SELECTOR, scope).filter(isVisibleElement);
  }

  /* Sposta il focus (riquadro dorato) nella direzione del tasto freccia:
   * sceglie l'elemento visibile più vicino in quella direzione. */
  function moveFocus(direction) {
    const candidates = focusablesIn(openDialog() || document.body);
    if (!candidates.length) {
      return false;
    }
    const current = document.activeElement;
    if (candidates.indexOf(current) === -1) {
      candidates[0].focus({ preventScroll: true });
      candidates[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return true;
    }
    const from = current.getBoundingClientRect();
    const fx = from.left + from.width / 2;
    const fy = from.top + from.height / 2;
    let best = null;
    let bestScore = Infinity;
    candidates.forEach(function (el) {
      if (el === current) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const dx = rect.left + rect.width / 2 - fx;
      const dy = rect.top + rect.height / 2 - fy;
      let primary;
      let secondary;
      if (direction === 'left') {
        if (dx >= -1) { return; }
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (direction === 'right') {
        if (dx <= 1) { return; }
        primary = dx;
        secondary = Math.abs(dy);
      } else if (direction === 'up') {
        if (dy >= -1) { return; }
        primary = -dy;
        secondary = Math.abs(dx);
      } else {
        if (dy <= 1) { return; }
        primary = dy;
        secondary = Math.abs(dx);
      }
      const score = primary + secondary * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    if (!best) {
      return false;
    }
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  /* --------------------------------------------------------------------------
   *  Tastiera interna a grandi tasti (telecomando TV)
   *  Si apre premendo OK/Invio su un campo di testo: codice stanza, nome,
   *  nomi delle squadre, soluzione della Ruota, Parola Finale.
   * ------------------------------------------------------------------------ */

  const KB_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const KB_DIGITS = '1234567890'.split('');
  let kbTarget = null;
  let pointerDownAt = 0;

  function isKeyboardOpen() {
    const modal = document.getElementById('modal-keyboard');
    return Boolean(modal && !modal.hidden);
  }

  function isTextField(el) {
    if (!el || !el.tagName) {
      return false;
    }
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea') {
      return true;
    }
    if (tag !== 'input') {
      return false;
    }
    const type = String(el.type || 'text').toLowerCase();
    return ['text', 'search', 'email', 'url', 'tel', 'password'].indexOf(type) !== -1;
  }

  function kbIsCode(input) {
    return Boolean(input && input.id === 'join-code');
  }

  function kbMaxLength(input) {
    const max = Number(input && input.getAttribute ? input.getAttribute('maxlength') : 0);
    return max > 0 ? max : 60;
  }

  function kbClean(input, raw) {
    let value = String(raw === undefined || raw === null ? '' : raw);
    if (kbIsCode(input)) {
      value = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    }
    return value.slice(0, kbMaxLength(input));
  }

  function kbFieldLabel(input) {
    if (input.labels && input.labels.length) {
      const raw = String(input.labels[0].textContent || '').trim();
      const clean = raw.replace(/\s*\(.*?\)\s*/g, ' ').trim();
      if (clean) {
        return clean;
      }
    }
    return input.getAttribute('aria-label') || input.placeholder || 'Testo';
  }

  function kbUpdateDisplay() {
    const display = $('#kb-display');
    if (!display) {
      return;
    }
    const value = kbTarget ? String(kbTarget.value || '') : '';
    display.textContent = value || '—';
    display.classList.toggle('kb-display--empty', !value);
  }

  function kbBuildKeys(input) {
    const host = $('#kb-keys');
    if (!host) {
      return;
    }
    const codeMode = kbIsCode(input);
    host.innerHTML = '';
    function addKey(label, value, options) {
      const opts = options || {};
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'kb-key' + (opts.action ? ' kb-key--action' : '');
      button.textContent = label;
      button.setAttribute('data-kb-key', value);
      if (opts.aria) {
        button.setAttribute('aria-label', opts.aria);
      }
      if (opts.span) {
        button.style.gridColumn = 'span ' + opts.span;
      }
      host.appendChild(button);
    }
    KB_DIGITS.forEach(function (ch) { addKey(ch, ch); });
    KB_LETTERS.forEach(function (ch) { addKey(ch, ch); });
    addKey('⌫ Cancella', 'backspace', { action: true, span: 2, aria: 'Cancella l\'ultimo carattere' });
    if (!codeMode) {
      addKey('Spazio', 'space', { action: true, span: 2, aria: 'Inserisci uno spazio' });
    }
    addKey('Pulisci', 'clear', { action: true, span: 2, aria: 'Cancella tutto il testo' });
    addKey('✓ Fatto', 'done', { action: true, span: codeMode ? 4 : 2, aria: 'Chiudi la tastiera e torna al campo' });
  }

  function kbPress(key) {
    const input = kbTarget;
    if (!input) {
      return;
    }
    if (key === 'done') {
      sfx('click');
      closeModal('modal-keyboard');
      return;
    }
    let value = kbClean(input, input.value);
    if (key === 'backspace') {
      value = Array.from(value).slice(0, -1).join('');
      sfx('click');
    } else if (key === 'clear') {
      value = '';
      sfx('click');
    } else if (key === 'space') {
      if (!kbIsCode(input)) {
        value = value + ' ';
      }
    } else if (typeof key === 'string' && key.length === 1) {
      value = value + key;
    }
    input.value = kbClean(input, value);
    kbUpdateDisplay();
  }

  function openKeyboard(input) {
    if (!input || input.disabled || input.readOnly) {
      return;
    }
    const modal = document.getElementById('modal-keyboard');
    if (!modal) {
      input.focus();
      return;
    }
    kbTarget = input;
    input.value = kbClean(input, input.value);
    const title = $('#keyboard-title');
    if (title) {
      title.textContent = 'Scrivi: ' + kbFieldLabel(input);
    }
    kbBuildKeys(input);
    kbUpdateDisplay();
    if (!isKeyboardOpen()) {
      openModal('modal-keyboard');
    }
    const first = $('#kb-keys .kb-key');
    if (first) {
      first.focus({ preventScroll: true });
    }
  }

  /* Tasto Indietro del telecomando: chiude il pannello o torna alla Home. */
  function remoteBack() {
    if (state.connectOpen) {
      sfx('click');
      closeConnectScreen();
      return true;
    }
    const dialog = openDialog();
    if (dialog) {
      closeModal(dialog.id);
      return true;
    }
    if (state.role !== 'home') {
      sfx('click');
      showRole('home');
      return true;
    }
    return false;
  }

  /* All'apertura di una schermata mette il focus su un pulsante utile,
   * così il telecomando parte subito dal punto giusto. */
  function focusRoleScreen(role) {
    window.setTimeout(function () {
      if (openDialog()) {
        return;
      }
      let target = null;
      if (role === 'home') {
        target = $('#btn-role-host');
      } else if (role === 'host') {
        const start = $('#btn-start-game');
        target = start && !start.disabled ? start : ($('#host-btn-table') || $('#host-btn-guide'));
      } else if (role === 'table') {
        const start = $('#btn-table-start');
        target = start && !start.disabled ? start : ($('#table-btn-offline') || $('#table-btn-guide'));
      } else if (role === 'controller') {
        target = $('#join-code');
      }
      if (target && isVisibleElement(target)) {
        target.__pointerFocus = false;
        target.focus({ preventScroll: true });
      }
    }, 40);
  }

  function initTvRemote() {
    /* Se il focus arriva da un tocco o da un clic del mouse, il campo di testo
     * usa la tastiera normale del dispositivo. Con il telecomando (frecce/OK)
     * si apre invece la tastiera interna a grandi tasti. */
    document.addEventListener('pointerdown', function () {
      pointerDownAt = Date.now();
    }, true);
    document.addEventListener('focusin', function (event) {
      const target = event.target;
      if (target && isTextField(target)) {
        target.__pointerFocus = Date.now() - pointerDownAt < 600;
      }
    }, true);

    /* OK/Invio su un campo di testo: apre la tastiera interna (prima degli
     * altri gestori, così non parte un invio del modulo). */
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      if (isKeyboardOpen() || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const target = event.target;
      if (!isTextField(target) || target.__pointerFocus) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      openKeyboard(target);
    }, true);

    document.addEventListener('keydown', function (event) {
      const target = event.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      const key = event.key;
      if (key === 'BrowserBack' || key === 'GoBack' || key === 'XF86Back') {
        if (remoteBack()) {
          event.preventDefault();
        }
        return;
      }
      if (key === 'Escape') {
        if (event.defaultPrevented) {
          return;
        }
        if (isKeyboardOpen()) {
          event.preventDefault();
          closeModal('modal-keyboard');
          return;
        }
        /* Con un pannello aperto chiude il pannello il gestore già attivo. */
        if (!openDialog() && state.role !== 'home' && remoteBack()) {
          event.preventDefault();
        }
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      /* Tastiera fisica o USB mentre la tastiera interna è aperta. */
      if (isKeyboardOpen() && typeof key === 'string' && key.length === 1 && /[A-Za-z0-9]/.test(key)) {
        event.preventDefault();
        kbPress(key.toUpperCase());
        return;
      }
      const textField = isTextField(target);
      const nativeField = !textField && (tag === 'input' || tag === 'select' || tag === 'textarea' || (target && target.isContentEditable === true));
      if (nativeField) {
        return;
      }
      if (textField && target.__pointerFocus) {
        return;
      }
      const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      const direction = directions[key];
      if (!direction) {
        return;
      }
      if (state.connectOpen) {
        /* Con la schermata «Collegati» aperta il focus resta sul suo pulsante. */
        const closeBtn = $('#host-connect-close');
        if (closeBtn) {
          closeBtn.focus({ preventScroll: true });
        }
        event.preventDefault();
        return;
      }
      const moved = moveFocus(direction);
      if (moved) {
        event.preventDefault();
        sfx('nav');
      } else if (openDialog()) {
        event.preventDefault();
      }
    });
  }

  function setupFullscreen() {
    const button = $('#pill-fullscreen');
    if (!button) {
      return;
    }
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    if (!request || standalone) {
      button.hidden = true;
      return;
    }
    function current() {
      return document.fullscreenElement || document.webkitFullscreenElement || null;
    }
    function render() {
      button.textContent = current() ? 'Esci da schermo intero' : 'Schermo intero';
    }
    button.hidden = false;
    button.addEventListener('click', function () {
      sfx('click');
      if (current()) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          const done = exit.call(document);
          if (done && done.catch) {
            done.catch(function () {});
          }
        }
        return;
      }
      try {
        const started = request.call(root);
        if (started && started.catch) {
          started.catch(function () {
            toast('Il browser non permette lo schermo intero.', 'error');
          });
        }
      } catch (error) {
        toast('Il browser non permette lo schermo intero.', 'error');
      }
    });
    document.addEventListener('fullscreenchange', render);
    document.addEventListener('webkitfullscreenchange', render);
    render();
  }

  /* --------------------------------------------------------------------------
   *  Eventi dell'interfaccia
   * ------------------------------------------------------------------------ */

  function bindUi() {
    $('#brand-home').addEventListener('click', function () {
      sfx('click');
      showRole('home');
    });

    $('#btn-role-host').addEventListener('click', function () {
      sfx('select');
      showRole('host');
    });
    $('#btn-role-controller').addEventListener('click', function () {
      sfx('select');
      showRole('controller');
    });
    $('#btn-role-table').addEventListener('click', function () {
      sfx('select');
      showRole('table');
    });

    $('#host-btn-home').addEventListener('click', function () {
      stopHostAudio('');
      sfx('click');
      showRole('home');
    });
    $('#host-btn-table').addEventListener('click', function () {
      stopHostAudio('');
      sfx('select');
      showRole('table');
    });
    const connectBtn = $('#host-btn-connect');
    if (connectBtn) {
      connectBtn.addEventListener('click', function () {
        sfx('select');
        openConnectScreen();
      });
    }
    const connectClose = $('#host-connect-close');
    if (connectClose) {
      connectClose.addEventListener('click', function () {
        sfx('click');
        closeConnectScreen();
      });
    }
    function onConnectFullscreenChange() {
      if (!state.connectOpen) {
        return;
      }
      if (!connectFullscreenElement()) {
        if (state.connectWasFullscreen) {
          /* Il giocatore e uscito dallo schermo intero (per esempio con Esc): chiude anche la schermata. */
          state.connectWasFullscreen = false;
          closeConnectScreen();
        }
      } else if (connectFullscreenElement() === $('#host-connect')) {
        state.connectWasFullscreen = true;
      }
    }
    document.addEventListener('fullscreenchange', onConnectFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onConnectFullscreenChange);
    const hostCopyLink = $('#host-room-copy');
    if (hostCopyLink) {
      hostCopyLink.addEventListener('click', copyRoomLink);
    }
    $('#host-net-alert-table').addEventListener('click', function () {
      stopHostAudio('');
      sfx('select');
      showRole('table');
    });
    $('#ctrl-btn-home').addEventListener('click', function () {
      sfx('click');
      showRole('home');
    });
    $('#table-btn-home').addEventListener('click', function () {
      sfx('click');
      showRole('home');
    });

    $('#host-btn-guide').addEventListener('click', function () {
      openModal('modal-guide');
    });
    $('#host-btn-offline').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#host-pack-alert-offline').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#table-pack-alert-offline').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#host-packs-manage').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#table-btn-guide').addEventListener('click', function () {
      openModal('modal-guide');
    });
    $('#table-btn-offline').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#btn-home-guide').addEventListener('click', function () {
      openModal('modal-guide');
    });
    $('#btn-home-offline').addEventListener('click', function () {
      openModal('modal-offline');
    });
    $('#btn-guide-open').addEventListener('click', function () {
      openModal('modal-guide');
    });
    $('#btn-offline-open').addEventListener('click', function () {
      openModal('modal-offline');
    });
    const openHelp = function () {
      openModal('modal-help');
    };
    const helpTop = $('#btn-help-open');
    if (helpTop) {
      helpTop.addEventListener('click', openHelp);
    }
    const helpHome = $('#btn-home-help');
    if (helpHome) {
      helpHome.addEventListener('click', openHelp);
    }
    $$('[data-open-torneo]').forEach(function (button) {
      button.addEventListener('click', function () {
        sfx('select');
        openModal('modal-torneo');
      });
    });
    $$('[data-prepare-packs]').forEach(function (button) {
      button.addEventListener('click', function () {
        prepareAllPacks();
      });
    });
    ['help', 'torneo'].forEach(function (name) {
      const modal = document.getElementById('modal-' + name);
      if (!modal) {
        return;
      }
      modal.addEventListener('click', function (event) {
        if (event.target && event.target.getAttribute && event.target.getAttribute('data-close') === name) {
          closeModal('modal-' + name);
        }
      });
    });
    const torneoBody = $('#torneo-body');
    if (torneoBody) {
      torneoBody.addEventListener('click', function (event) {
        const button = event.target && event.target.closest ? event.target.closest('[data-torneo-action]') : null;
        if (!button) {
          return;
        }
        const action = button.getAttribute('data-torneo-action');
        if (action === 'start') {
          const input = $('#torneo-nome');
          const name = ((input && input.value) || '').trim();
          if (!name) {
            toast('Scrivi un nome per il torneo.', 'error');
            if (input) {
              input.focus();
            }
            return;
          }
          state.tournament = { v: 1, name: name.slice(0, 30), createdAt: Date.now(), updatedAt: Date.now(), players: [], history: [] };
          saveTournament();
          renderTorneoPanel();
          renderTorneoButtons();
          sfx('correct');
          toast('Torneo «' + state.tournament.name + '» iniziato: gioca una partita e i punti si sommeranno da soli.', 'success');
        } else if (action === 'reset') {
          if (state.tournament && window.confirm('Azzerare i punti del torneo «' + state.tournament.name + '»? Il nome resta.')) {
            state.tournament.players = [];
            state.tournament.history = [];
            state.tournament.updatedAt = Date.now();
            saveTournament();
            renderTorneoPanel();
            toast('Punti del torneo azzerati.', 'success');
          }
        } else if (action === 'close') {
          if (state.tournament && window.confirm('Chiudere il torneo «' + state.tournament.name + '»? I punti salvati andranno persi.')) {
            removeTournament();
            renderTorneoPanel();
            renderTorneoButtons();
            toast('Torneo chiuso.', 'success');
          }
        }
      });
    }

    $('#modal-guide').addEventListener('click', function (event) {
      if (event.target && event.target.getAttribute && event.target.getAttribute('data-close') === 'guide') {
        closeModal('modal-guide');
      }
    });
    $('#modal-offline').addEventListener('click', function (event) {
      if (event.target && event.target.getAttribute && event.target.getAttribute('data-close') === 'offline') {
        closeModal('modal-offline');
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') {
        return;
      }
      if (state.connectOpen) {
        event.preventDefault();
        closeConnectScreen();
        return;
      }
      const dialog = openDialog();
      if (dialog) {
        event.preventDefault();
        closeModal(dialog.id);
      }
    });

    /* Pulsanti della guida */
    $$('[data-guide-action]').forEach(function (button) {
      button.addEventListener('click', function () {
        guideAction(button.getAttribute('data-guide-action'), button.getAttribute('data-variant'));
      });
    });
    $('#btn-guide-regen').addEventListener('click', function () {
      if (Guide) {
        sfx('click');
        Guide.ensureFresh({ force: true }).then(function () {
          renderGuidePanel();
          toast('Guida rigenerata con i dati attuali.', 'success');
        });
      }
    });

    /* Pulsanti audio in alto */
    $('#pill-audio').addEventListener('click', async function () {
      if (!Audio) {
        return;
      }
      const audioState = Audio.getState();
      if (!audioState.unlocked) {
        const ok = await Audio.unlock();
        toast(ok ? 'Audio attivato.' : 'Questo browser non consente l\'audio.', ok ? 'success' : 'error');
      } else {
        Audio.toggleMute();
      }
      renderAudioPill();
    });

    /* Gestione Offline */
    $('#btn-check-updates').addEventListener('click', checkUpdates);
    $('#btn-core-update').addEventListener('click', applyCoreUpdateFromUi);
    $('#btn-import').addEventListener('click', importLocalFromUi);

    const packsHost = $('#offline-packs');
    packsHost.addEventListener('click', function (event) {
      const button = event.target && event.target.closest ? event.target.closest('[data-pack-action]') : null;
      if (!button) {
        return;
      }
      const action = button.getAttribute('data-pack-action');
      const id = button.getAttribute('data-pack-id');
      if (action === 'install') {
        installPackById(id);
      } else if (action === 'remove') {
        removePackById(id);
      }
    });

    const hostPacks = $('#host-packs');
    hostPacks.addEventListener('click', function (event) {
      const button = event.target && event.target.closest ? event.target.closest('[data-host-action="open-offline"]') : null;
      if (button) {
        openModal('modal-offline');
      }
    });

    $('#offline-volume').addEventListener('input', function (event) {
      if (Audio) {
        Audio.setVolume(Number(event.target.value) / 100);
        renderAudioPill();
      }
    });
    $('#offline-mute').addEventListener('click', async function () {
      if (!Audio) {
        return;
      }
      const audioState = Audio.getState();
      if (!audioState.unlocked && !audioState.muted) {
        await Audio.unlock();
      }
      Audio.toggleMute();
      renderAudioPill();
    });
    $$('[data-sfx]').forEach(function (button) {
      button.addEventListener('click', async function () {
        if (!Audio) {
          return;
        }
        await Audio.unlock();
        Audio.playSfx(button.getAttribute('data-sfx'));
        renderAudioPill();
      });
    });

    /* Prova audio nella sala d'attesa */
    $('#host-audio-play').addEventListener('click', playSelectedAudio);
    $('#host-audio-stop').addEventListener('click', function () {
      stopHostAudio('Riproduzione fermata.');
    });

    ['host', 'table'].forEach(function (where) {
      const box = $('#' + where + '-pack-choice');
      if (box) {
        box.addEventListener('change', function (event) {
          const input = event.target && event.target.closest ? event.target.closest('[data-pack-choice]') : null;
          if (!input) {
            return;
          }
          state.packChoices[where][input.getAttribute('data-pack-choice')] = input.checked;
          if (where === 'host') {
            renderHostLobby();
          } else {
            prepareTableLobby();
          }
          sfx('select');
        });
      }
    });
    const tableModeSelect = $('#table-mode');
    if (tableModeSelect) {
      tableModeSelect.addEventListener('change', function () {
        sfx('select');
        prepareTableLobby();
      });
    }
    ['#host-sets-per-phase', '#table-sets-per-phase'].forEach(function (selector) {
      const select = $(selector);
      if (select) {
        select.addEventListener('change', function () {
          if (selector === '#host-sets-per-phase') {
            renderHostLobby();
          } else {
            prepareTableLobby();
          }
        });
      }
    });

    $('#pill-neura').addEventListener('click', toggleNeura);

    /* Nuovi pulsanti di gioco (STEP 3) */
    $('#btn-start-game').addEventListener('click', function () {
      sfx('click');
      startHostGame();
    });
    $('#btn-table-start').addEventListener('click', function () {
      sfx('click');
      startTableGame();
    });
    $('#ctrl-leave').addEventListener('click', function () {
      sfx('click');
      leaveClient();
    });
    /* Riprova lo schermo acceso se il browser lo aveva sospeso. */
    const ctrlStage = $('#ctrl-stage');
    if (ctrlStage) {
      ctrlStage.addEventListener('pointerdown', function () {
        if (state.client && state.wakeLockWanted) {
          requestWakeLock();
        }
      });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && state.client && state.wakeLockWanted) {
        requestWakeLock();
      }
      if (document.visibilityState === 'hidden') {
        saveResumeSnapshot('host', true);
        saveResumeSnapshot('table', true);
      }
    });
    window.addEventListener('pagehide', function () {
      saveResumeSnapshot('host', true);
      saveResumeSnapshot('table', true);
    });

    /* Form del telecomando */
    const joinForm = $('#form-join');
    joinForm.addEventListener('submit', function (event) {
      event.preventDefault();
      const code = ($('#join-code').value || '').trim().toUpperCase();
      const name = ($('#join-name').value || '').trim();
      sfx('click');
      if (!name) {
        toast('Scrivi il tuo nome o quello della squadra.', 'error');
        $('#join-name').focus();
        return;
      }
      if (!/^[A-Z0-9]{4}$/.test(code)) {
        toast('Il codice stanza ha 4 caratteri (lettere e numeri), per esempio ABCD.', 'error');
        $('#join-code').focus();
        return;
      }
      joinFromForm(code, name);
    });
    $('#join-code').addEventListener('input', function (event) {
      event.target.value = String(event.target.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });

    /* Tastiera interna a grandi tasti (telecomando TV) */
    const kbHost = $('#kb-keys');
    if (kbHost) {
      kbHost.addEventListener('click', function (event) {
        const button = event.target && event.target.closest ? event.target.closest('[data-kb-key]') : null;
        if (button) {
          kbPress(button.getAttribute('data-kb-key'));
        }
      });
      /* Alcuni telecomandi non trasformano OK/Invio in un clic. */
      kbHost.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ') {
          return;
        }
        const button = event.target && event.target.closest ? event.target.closest('[data-kb-key]') : null;
        if (!button) {
          return;
        }
        event.preventDefault();
        kbPress(button.getAttribute('data-kb-key'));
      });
    }
    const kbModal = $('#modal-keyboard');
    if (kbModal) {
      kbModal.addEventListener('click', function (event) {
        if (event.target && event.target.getAttribute && event.target.getAttribute('data-close') === 'keyboard') {
          closeModal('modal-keyboard');
        }
      });
    }
  }

  /* --------------------------------------------------------------------------
   *  NEURA — conduttrice virtuale opzionale (spenta di default)
   * ------------------------------------------------------------------------ */

  function renderNeuraPill() {
    const pill = $('#pill-neura');
    const text = $('#pill-neura-text');
    if (!pill || !text || !Neura) {
      return;
    }
    const info = Neura.getState();
    text.textContent = info.enabled ? 'Neura: attiva' : 'Neura: spenta';
    pill.classList.toggle('pill--on', info.enabled);
    pill.classList.toggle('pill--muted', !info.enabled);
    pill.setAttribute('aria-pressed', info.enabled ? 'true' : 'false');
    pill.title = info.enabled
      ? 'Neura è attiva: tocca per spegnerla'
      : 'Neura è spenta: tocca per attivare la conduttrice virtuale (funziona offline)';
  }

  function currentNeuraState() {
    if (state.hostSession) {
      return state.hostSession.getPublicState();
    }
    if (state.tableSession) {
      return state.tableSession.getPublicState();
    }
    if (state.clientState) {
      return state.clientState;
    }
    return lobbyPublicState();
  }

  function hideNeuraBars() {
    $$('[data-neura]').forEach(function (bar) {
      bar.hidden = true;
    });
  }

  function updateNeura(gameState) {
    if (!Neura) {
      hideNeuraBars();
      return;
    }
    if (!Neura.isEnabled()) {
      hideNeuraBars();
      return;
    }
    const bars = $$('[data-neura]');
    if (!bars.length) {
      return;
    }
    const line = Neura.lineFor(gameState || currentNeuraState());
    if (line) {
      bars.forEach(function (bar) {
        bar.hidden = false;
        const target = $('[data-neura-text]', bar);
        if (target) {
          target.textContent = line.text;
        }
      });
      Neura.say(line);
    } else {
      bars.forEach(function (bar) {
        bar.hidden = false;
      });
    }
  }

  function toggleNeura() {
    if (!Neura) {
      return;
    }
    const info = Neura.toggle();
    if (Audio) {
      try {
        Audio.unlock();
      } catch (error) {
        /* ignora */
      }
    }
    if (info.enabled) {
      Neura.reset();
      updateNeura();
      toast('Neura è la vostra conduttrice virtuale: legge le battute e, se il browser lo permette, le pronuncia. Tutto offline.', 'success');
    } else {
      Neura.stopSpeaking();
      hideNeuraBars();
      toast('Neura spenta: il gioco continua come prima.', 'success');
    }
    renderNeuraPill();
    sfx('nav');
  }

  /* --------------------------------------------------------------------------
   *  STEP 3 — Regia TV: stanza, ingresso giocatori, partita
   * ------------------------------------------------------------------------ */

  function packsForGame() {
    return (state.records || [])
      .map(function (record) {
        return record.data;
      })
      .filter(function (pack) {
        return pack && pack.fasi && Object.keys(pack.fasi).length > 0;
      });
  }

  /* Pacchetti scelti nella sala d'attesa (host o Tavolo unico). */
  function selectedPacksForGame(where) {
    const choices = (state.packChoices && state.packChoices[where]) || {};
    return (state.records || [])
      .filter(function (record) {
        const pack = record && record.data;
        return pack && pack.fasi && Object.keys(pack.fasi).length > 0 && choices[record.id] !== false;
      })
      .map(function (record) {
        return record.data;
      });
  }

  function readSetsPerPhase(selector) {
    const select = $(selector);
    const value = select ? Number(select.value) : 1;
    return Number.isFinite(value) ? Math.max(1, Math.min(3, Math.round(value))) : 1;
  }

  function renderPackChoice(where) {
    const host = $('#' + where + '-pack-choice');
    if (!host) {
      return;
    }
    const records = (state.records || []).filter(function (record) {
      return record && record.data && record.data.fasi && Object.keys(record.data.fasi).length > 0;
    });
    if (!records.length) {
      host.innerHTML = '<p class="fineprint">Installa almeno un pacchetto per scegliere cosa giocare.</p>';
      return;
    }
    const choices = (state.packChoices && state.packChoices[where]) || {};
    host.innerHTML = records
      .map(function (record) {
        const checked = choices[record.id] !== false;
        return (
          '<label class="pack-choice__item">' +
          '<input type="checkbox" data-pack-choice="' + escapeHtml(record.id) + '"' + (checked ? ' checked' : '') + '>' +
          '<span>' + escapeHtml(record.name || record.id) + '</span>' +
          '</label>'
        );
      })
      .join('');
  }

  function tableSelectedMode() {
    const select = $('#table-mode');
    return select && select.value === '1' ? 1 : 2;
  }

  function syncTableMode() {
    const solo = tableSelectedMode() === 1;
    const field = $('#table-p2-field');
    const input = $('#table-p2');
    if (field) {
      field.hidden = solo;
    }
    if (input) {
      input.disabled = solo;
    }
    const p1 = $('#table-p1');
    if (p1 && document.activeElement !== p1) {
      if (solo && p1.value === 'Squadra 1') {
        p1.value = 'Giocatore 1';
      } else if (!solo && p1.value === 'Giocatore 1') {
        p1.value = 'Squadra 1';
      }
    }
  }

  function lobbyPublicState() {
    return {
      phase: 'lobby',
      phaseTitle: "Sala d'attesa",
      phaseIndex: 0,
      totalPhases: 0,
      phases: [],
      players: state.hostPlayers.map(function (p) {
        return { id: p.playerId, name: p.name, score: 0 };
      }),
      solo: state.hostPlayers.length === 1,
      playerCount: state.hostPlayers.length,
      turnPlayerId: null,
      round: null,
      event: null,
      log: [],
      timeline: [],
      finished: false
    };
  }

  let hostQrRoom = '';
  let hostLinkUrl = '';

  /* Link per il telefono: apre il Telecomando con il codice stanza già scritto. */
  function controllerJoinUrl(room) {
    const code = String(room || '').toUpperCase();
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('role', 'controller');
      url.searchParams.set('room', code);
      return url.toString();
    } catch (error) {
      return '?role=controller&room=' + encodeURIComponent(code);
    }
  }

  /* Link testuale sotto il QR: si copia o si apre sul telefono senza fotocamera. */
  function showRoomLink(url) {
    const box = $('#host-room-link-box');
    const link = $('#host-room-link');
    const copyBtn = $('#host-room-copy');
    if (!box || !link) {
      return;
    }
    if (!url) {
      box.hidden = true;
      hostLinkUrl = '';
      return;
    }
    if (link.getAttribute('href') !== url) {
      link.setAttribute('href', url);
    }
    if (link.textContent !== url) {
      link.textContent = url;
    }
    if (copyBtn) {
      copyBtn.disabled = false;
    }
    box.hidden = false;
    hostLinkUrl = url;
  }

  function legacyCopyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (error) {
      return false;
    }
  }

  function copyRoomLink() {
    const url = hostLinkUrl;
    if (!url) {
      return;
    }
    const done = function () {
      toast('Link copiato: incollalo sul telefono.', 'success');
    };
    const fail = function () {
      toast('Copia non riuscita: seleziona il link e copialo a mano.', 'error');
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(url).then(done, function () {
        if (legacyCopyText(url)) {
          done();
        } else {
          fail();
        }
      });
      return;
    }
    if (legacyCopyText(url)) {
      done();
    } else {
      fail();
    }
  }

  /* Codice QR nella sala d'attesa TV (libreria locale lean-qr, funziona offline). */
  function renderHostQr(room) {
    const box = $('#host-qr-box');
    const canvas = $('#host-qr');
    const connectBox = $('#host-connect-qr-box');
    const connectCanvas = $('#host-connect-qr');
    if (!box || !canvas) {
      return;
    }
    const hideConnectLink = function () {
      const cBox = $('#host-connect-link-box');
      if (cBox) {
        cBox.hidden = true;
      }
    };
    const code = String(room || '').toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(code)) {
      box.hidden = true;
      if (connectBox) {
        connectBox.hidden = true;
      }
      hostQrRoom = '';
      showRoomLink('');
      hideConnectLink();
      return;
    }
    const url = controllerJoinUrl(code);
    showRoomLink(url);
    const cLinkBox = $('#host-connect-link-box');
    const cLink = $('#host-connect-link');
    if (cLinkBox && cLink) {
      if (cLink.getAttribute('href') !== url) {
        cLink.setAttribute('href', url);
      }
      if (cLink.textContent !== url) {
        cLink.textContent = url;
      }
      cLinkBox.hidden = false;
    }
    if (code === hostQrRoom && canvas.width > 1) {
      box.hidden = false;
      if (connectBox && connectCanvas && connectCanvas.width > 1) {
        connectBox.hidden = false;
      }
      return;
    }
    const LeanQR = window.LeanQR;
    if (!LeanQR || typeof LeanQR.generate !== 'function') {
      box.hidden = true;
      if (connectBox) {
        connectBox.hidden = true;
      }
      return;
    }
    try {
      const qr = LeanQR.generate(url, 'M');
      qr.toCanvas(canvas, { on: [0, 0, 0], off: [255, 255, 255], pad: 4 });
      canvas.setAttribute('aria-label', 'Codice QR per entrare in sala come telecomando, stanza ' + code);
      box.hidden = false;
      if (connectBox && connectCanvas) {
        qr.toCanvas(connectCanvas, { on: [0, 0, 0], off: [255, 255, 255], pad: 4 });
        connectCanvas.setAttribute('aria-label', 'Codice QR per entrare in sala come telecomando, stanza ' + code);
        connectBox.hidden = false;
      }
      hostQrRoom = code;
    } catch (error) {
      box.hidden = true;
      if (connectBox) {
        connectBox.hidden = true;
      }
      hostQrRoom = '';
    }
  }

  /* Schermata «Collegati» a tutto schermo sulla TV: codice, QR e giocatori collegati. */
  function renderHostConnect() {
    const net = state.hostNet;
    const codeEl = $('#host-connect-code');
    if (codeEl) {
      codeEl.textContent = net && net.room ? net.room : '····';
    }
    const players = state.hostPlayers || [];
    const countEl = $('#host-connect-count');
    if (countEl) {
      countEl.textContent = String(players.length);
    }
    const names = $('#host-connect-names');
    if (names) {
      names.innerHTML = players
        .map(function (p) {
          return '<li>' + escapeHtml(p.name) + '</li>';
        })
        .join('');
    }
    const hint = $('#host-connect-hint');
    if (hint) {
      const n = players.length;
      if (!n) {
        hint.textContent = 'Nessun giocatore ancora. I telefoni entrano con il codice qui sopra.';
      } else if (n === 1) {
        hint.textContent = '1 giocatore collegato. Quando sono tutti pronti, chiudi questa schermata e premi «Inizia la partita» sulla TV.';
      } else {
        hint.textContent = n + ' giocatori collegati. Quando sono tutti pronti, chiudi questa schermata e premi «Inizia la partita» sulla TV.';
      }
    }
  }

  function connectFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function openConnectScreen() {
    const el = $('#host-connect');
    if (!el) {
      return;
    }
    renderHostLobby();
    el.hidden = false;
    el.classList.add('is-open');
    state.connectOpen = true;
    state.connectWasFullscreen = false;
    renderHostConnect();
    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (request) {
      try {
        const started = request.call(el);
        if (started && typeof started.then === 'function') {
          started.then(function () {
            if (state.connectOpen && connectFullscreenElement() === el) {
              state.connectWasFullscreen = true;
            }
          }, function () {
            /* il browser non permette lo schermo intero: la schermata resta a tutto schermo nella pagina */
          });
        }
      } catch (error) {
        /* il browser non permette lo schermo intero: la schermata resta a tutto schermo nella pagina */
      }
    }
    const close = $('#host-connect-close');
    if (close) {
      close.__pointerFocus = false;
      close.focus({ preventScroll: true });
    }
  }

  function closeConnectScreen(options) {
    const opts = options || {};
    const el = $('#host-connect');
    if (!el || el.hidden) {
      state.connectOpen = false;
      return;
    }
    el.hidden = true;
    el.classList.remove('is-open');
    state.connectOpen = false;
    state.connectWasFullscreen = false;
    if (connectFullscreenElement() === el) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        try {
          const done = exit.call(document);
          if (done && typeof done.catch === 'function') {
            done.catch(function () {});
          }
        } catch (error) {
          /* ignora */
        }
      }
    }
    if (!opts.noFocus && state.role === 'host') {
      const btn = $('#host-btn-connect');
      if (btn && isVisibleElement(btn)) {
        btn.__pointerFocus = false;
        btn.focus({ preventScroll: true });
      }
    }
  }

  function renderHostLobby() {
    const net = state.hostNet;
    const roomEl = $('#host-room-code');
    if (roomEl) {
      roomEl.textContent = net ? net.room : '····';
    }
    renderHostQr(net ? net.room : '');
    const resumeCode = $('#host-resume-code');
    if (resumeCode) {
      resumeCode.textContent = net && net.room ? net.room : '····';
    }
    const caps = Net && typeof Net.hostCapabilities === 'function' ? Net.hostCapabilities() : null;
    /* Avviso chiaro se il browser TV non ha WebRTC o WebSocket: i telefoni non si possono collegare. */
    const alertEl = $('#host-net-alert');
    if (alertEl) {
      const missing = caps && caps.missing ? caps.missing : [];
      if (missing.length) {
        alertEl.hidden = false;
        const reasonEl = $('#host-net-alert-reason');
        if (reasonEl) {
          if (missing.length === 2) {
            reasonEl.textContent = 'Questo browser non supporta WebRTC e WebSocket. I telefoni non possono collegarsi alla TV.';
          } else if (missing[0] === 'webrtc') {
            reasonEl.textContent = 'Questo browser non supporta WebRTC. La TV non può aprire il canale diretto con i telefoni.';
          } else {
            reasonEl.textContent = 'Questo browser non supporta WebSocket. La TV non può raggiungere il servizio di abbinamento per i telefoni.';
          }
        }
      } else {
        alertEl.hidden = true;
      }
    }
    const netEl = $('#host-net-status');
    if (netEl) {
      if (!net) {
        netEl.textContent = 'Rete non disponibile';
      } else if (caps && !caps.online) {
        netEl.textContent = 'Rete: solo locale (telefoni non collegabili)';
      } else {
        const st = state.hostNetStatus || (net.status ? net.status() : null) || {};
        netEl.textContent = st.online
          ? 'Rete: online + locale'
          : st.local
            ? 'Rete: solo locale (niente internet: telefoni reali non collegabili)'
            : 'Rete: in attesa';
      }
    }
    const badge = $('#host-room-badge');
    if (badge) {
      if (state.hostSession) {
        badge.textContent = 'Partita in corso';
      } else {
        badge.textContent = state.hostPlayers.length ? 'In attesa di iniziare' : 'In attesa di giocatori';
      }
    }
    const count = $('#host-players-count');
    if (count) {
      count.textContent = String(state.hostPlayers.length);
    }
    const list = $('#host-players');
    if (list) {
      list.innerHTML = state.hostPlayers.length
        ? state.hostPlayers
            .map(function (p) {
              return '<li><span>' + escapeHtml(p.name) + '</span><span class="badge badge--green">collegato</span></li>';
            })
            .join('')
        : '<li class="empty">Nessun giocatore ancora. I telefoni entrano con il codice qui a fianco.</li>';
    }
    renderHostConnect();
    renderPackChoice('host');
    const modeBadge = $('#host-mode-badge');
    if (modeBadge) {
      modeBadge.classList.remove('badge--green', 'badge--muted', 'badge--blue');
      if (state.hostPlayers.length === 1) {
        modeBadge.textContent = 'Riconosciuto: 1 smartphone · Giocatore singolo';
        modeBadge.classList.add('badge--green');
      } else if (state.hostPlayers.length > 1) {
        modeBadge.textContent = 'Riconosciuto: ' + state.hostPlayers.length + ' smartphone · Multiplayer';
        modeBadge.classList.add('badge--blue');
      } else {
        modeBadge.textContent = 'In attesa di smartphone';
        modeBadge.classList.add('badge--muted');
      }
    }
    const startBtn = $('#btn-start-game');
    const hint = $('#host-start-hint');
    const allPacks = packsForGame();
    const packs = selectedPacksForGame('host');
    updatePackReminder();
    if (startBtn) {
      startBtn.disabled = Boolean(state.hostSession) || !state.hostPlayers.length || !packs.length;
      startBtn.textContent = state.hostSession ? 'Partita in corso' : 'Inizia la partita';
    }
    if (hint) {
      if (!allPacks.length) {
        hint.textContent = 'Nessun pacchetto quiz installato: apri Gestione Offline e scarica almeno il Pacchetto Base.';
      } else if (!packs.length) {
        hint.textContent = 'Seleziona almeno un pacchetto in «Pacchetti in gioco».';
      } else if (!state.hostPlayers.length) {
        hint.textContent = 'Serve almeno un giocatore collegato. In alternativa scegli la modalità Tavolo unico dalla Home.';
      } else {
        const solo = state.hostPlayers.length === 1;
        hint.textContent = packs.length + ' pacchetti selezionati · ' + state.hostPlayers.length + ' giocator' + (solo ? 'e' : 'i') +
          ' · modalità ' + (solo ? 'Giocatore singolo' : 'Multiplayer') + ' automatica · ' +
          readSetsPerPhase('#host-sets-per-phase') + (readSetsPerPhase('#host-sets-per-phase') === 1 ? ' sfida' : ' sfide') + ' per fase.';
      }
    }
    if (!state.hostSession && state.role === 'host') {
      updateNeura();
    }
  }

  function broadcastHostLobby() {
    if (!state.hostNet) {
      return;
    }
    state.hostNet.broadcast(function (clientId) {
      const entry = state.hostPlayers.find(function (p) {
        return p.clientId === clientId;
      });
      if (!entry) {
        return null;
      }
      if (state.hostSession) {
        return {
          public: state.hostSession.getPublicState(),
          private: state.hostSession.getPrivateState(entry.playerId)
        };
      }
      return { public: lobbyPublicState(), private: { playerId: entry.playerId } };
    });
  }

  function ensureHostLobby() {
    if (!Net) {
      renderHostLobby();
      return;
    }
    if (!state.hostNet) {
      /* Dopo un ricaricamento si riusa lo stesso codice stanza, così i telefoni
       * si ricollegano da soli. Se il codice non si apre, si sceglie un codice nuovo. */
      const preferredRaw = String(state.hostPreferredRoom || '').toUpperCase();
      state.hostPreferredRoom = null;
      const preferred = /^[A-Z0-9]{4}$/.test(preferredRaw) ? preferredRaw : '';
      const rooms = preferred ? [preferred, Net.makeRoomCode()] : [Net.makeRoomCode()];
      state.hostPlayers = [];
      state.hostCounters = { playerSeq: 0 };
      for (let i = 0; i < rooms.length && !state.hostNet; i++) {
        try {
          state.hostNet = Net.createHost({
            room: rooms[i],
            onJoin: handleHostJoin,
            onAction: handleHostAction,
            onLeave: handleHostLeave,
            onStatus: function (status) {
              state.hostNetStatus = status;
              renderHostLobby();
            }
          });
          state.hostNetStatus = state.hostNet.status ? state.hostNet.status() : null;
        } catch (error) {
          state.hostNet = null;
        }
      }
    }
    renderHostLobby();
    broadcastHostLobby();
  }

  function handleHostJoin(info) {
    if (!state.hostNet) {
      return { ok: false, error: 'Stanza non attiva.' };
    }
    const existing = state.hostPlayers.find(function (p) {
      return p.clientId === info.clientId;
    });
    if (existing) {
      return {
        ok: true,
        playerId: existing.playerId,
        name: existing.name,
        room: state.hostNet.room,
        players: state.hostPlayers.map(function (p) {
          return { id: p.playerId, name: p.name };
        })
      };
    }
    if (state.hostPlayers.length >= 8) {
      return { ok: false, error: 'La stanza è piena (massimo 8 giocatori).' };
    }
    const name = String(info.name || '').trim().slice(0, 16) || 'Giocatore ' + (state.hostCounters.playerSeq + 1);
    const entry = { clientId: info.clientId, playerId: '', name: name };
    const wanted = name.trim().toLowerCase();
    /* Se un vecchio collegamento con lo stesso nome è rimasto nella stanza
     * (es. telefono ricaricato), il nuovo prende il suo posto e il suo
     * giocatore, senza creare un doppione. */
    const stale = state.hostPlayers.find(function (h) {
      return h.clientId !== info.clientId && String(h.name).trim().toLowerCase() === wanted;
    });
    if (stale) {
      state.hostPlayers = state.hostPlayers.filter(function (h) {
        return h !== stale;
      });
    }
    if (state.hostSession) {
      /* Dopo una ripresa o un rientro, un telefono con lo stesso nome riprende
       * il proprio giocatore (punteggio e turni restano quelli salvati). */
      const unbound = state.hostSession.game.players.find(function (p) {
        const taken = state.hostPlayers.some(function (h) {
          return h.playerId === p.id;
        });
        return !taken && String(p.name).trim().toLowerCase() === wanted;
      });
      if (unbound) {
        entry.playerId = unbound.id;
      } else if (stale && stale.playerId) {
        entry.playerId = stale.playerId;
      } else {
        const added = state.hostSession.game.addLatePlayer(name);
        entry.playerId = added.id;
      }
    } else if (stale && stale.playerId) {
      entry.playerId = stale.playerId;
    } else {
      state.hostCounters.playerSeq++;
      entry.playerId = 'p' + state.hostCounters.playerSeq;
    }
    const wasSolo = state.hostPlayers.length === 1;
    state.hostPlayers.push(entry);
    if (state.hostSession && wasSolo) {
      toast('Secondo smartphone collegato: modalità Multiplayer.', 'success');
    }
    renderHostLobby();
    setTimeout(function () {
      broadcastHostLobby();
    }, 40);
    return {
      ok: true,
      playerId: entry.playerId,
      name: entry.name,
      room: state.hostNet.room,
      players: state.hostPlayers.map(function (p) {
        return { id: p.playerId, name: p.name };
      })
    };
  }

  function handleHostAction(info) {
    const entry = state.hostPlayers.find(function (p) {
      return p.clientId === info.clientId;
    });
    if (!entry || !state.hostSession) {
      return;
    }
    const result = state.hostSession.submit(entry.playerId, info.action);
    if (result && !result.ok && state.hostNet) {
      state.hostNet.send(info.clientId, 'feedback', { error: result.error || 'Mossa non valida.' });
    }
    broadcastHostLobby();
  }

  function handleHostLeave(info) {
    if (!state.hostSession) {
      state.hostPlayers = state.hostPlayers.filter(function (p) {
        return p.clientId !== info.clientId;
      });
    }
    renderHostLobby();
    broadcastHostLobby();
  }

  /* Durata dei timer scelta nella sala d'attesa (0,5 = metà tempo, 2 = tempo doppio). */
  function readTimeScale(selector) {
    const select = $(selector);
    const value = select ? Number(select.value) : 1;
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  /* --------------------------------------------------------------------------
   *  Ripresa di una partita interrotta (salvata in localStorage)
   * ------------------------------------------------------------------------ */

  function clearResumeSnapshot() {
    resumeLastWrite = 0;
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(RESUME_KEY);
      }
    } catch (error) {
      /* localStorage non disponibile */
    }
  }

  function readResumeSnapshot() {
    try {
      if (!window.localStorage) {
        return null;
      }
      const raw = window.localStorage.getItem(RESUME_KEY);
      if (!raw) {
        return null;
      }
      const data = JSON.parse(raw);
      if (!data || data.v !== RESUME_VERSION ||
          (data.mode !== 'host' && data.mode !== 'table') ||
          !data.game || typeof data.game.phase !== 'string' ||
          !Array.isArray(data.game.players) || !data.game.players.length ||
          !Array.isArray(data.game.phases)) {
        clearResumeSnapshot();
        return null;
      }
      if (!data.savedAt || Date.now() - data.savedAt > RESUME_MAX_AGE ||
          data.game.finished || data.game.phase === 'ending') {
        clearResumeSnapshot();
        return null;
      }
      return data;
    } catch (error) {
      clearResumeSnapshot();
      return null;
    }
  }

  /* Salva lo stato della sessione attiva. force: scrittura subito (es. uscita). */
  function saveResumeSnapshot(mode, force) {
    const session = mode === 'host' ? state.hostSession : state.tableSession;
    if (!session || !session.game || typeof session.game.serialize !== 'function') {
      return;
    }
    const now = Date.now();
    if (!force && now - resumeLastWrite < 2500) {
      return;
    }
    const pub = session.getPublicState();
    if (!pub || pub.phase === 'ending' || pub.finished) {
      clearResumeSnapshot();
      return;
    }
    const payload = {
      v: RESUME_VERSION,
      mode: mode,
      savedAt: now,
      core: (Storage && Storage.CORE_VERSION) || '',
      room: mode === 'host' && state.hostNet && state.hostNet.room ? state.hostNet.room : '',
      game: session.game.serialize(),
      summary: {
        phaseTitle: pub.phaseTitle || '',
        phaseIndex: pub.phaseIndex,
        totalPhases: pub.totalPhases,
        players: (pub.players || []).map(function (p) {
          return { name: p.name, score: p.score };
        })
      }
    };
    try {
      window.localStorage.setItem(RESUME_KEY, JSON.stringify(payload));
      resumeLastWrite = now;
    } catch (error) {
      /* memoria piena: la ripresa non è disponibile, il gioco continua */
    }
  }

  /* Ripresa automatica all'avvio: TV riprende la partita, telefono rientra
   * nella stanza. Nessuna domanda all'utente: il gioco riparte da solo. */
  function autoResume() {
    if (!Game || !GameUi) {
      return;
    }
    if (state.role === 'controller') {
      autoRejoinPhone();
      return;
    }
    resumeSavedGame(readResumeSnapshot());
  }

  function resumeSavedGame(data) {
    if (!data || !Game || !GameUi) {
      return;
    }
    let game;
    try {
      game = Game.restoreGame(data.game);
    } catch (error) {
      clearResumeSnapshot();
      toast('Impossibile riprendere la partita salvata: ' + (error && error.message ? error.message : String(error)), 'error');
      return;
    }
    if (data.mode === 'host') {
      if (state.hostSession) {
        state.hostSession.destroy();
        state.hostSession = null;
      }
      if (state.hostNet) {
        try {
          state.hostNet.close();
        } catch (error) {
          /* ignora */
        }
        state.hostNet = null;
        state.hostNetStatus = null;
      }
      state.hostPreferredRoom = data.room || '';
      showRole('host');
      state.hostPlayers = [];
      state.hostCounters = { playerSeq: 0 };
      attachHostSession(game, true);
      toast('Partita ripresa in automatico. I telefoni si ricollegano da soli con il codice ' + ((state.hostNet && state.hostNet.room) || '····') + '.', 'success');
    } else {
      if (state.tableSession) {
        try {
          state.tableSession.destroy();
        } catch (error) {
          /* ignora */
        }
        state.tableSession = null;
      }
      showRole('table');
      attachTableSession(game, true);
      toast('Partita ripresa in automatico dal punto salvato.', 'success');
    }
  }

  function startHostGame() {
    if (state.hostSession) {
      return;
    }
    if (!Game || !GameUi) {
      toast('Motore di gioco non disponibile.', 'error');
      return;
    }
    const packs = selectedPacksForGame('host');
    if (!packs.length) {
      if (!packsForGame().length) {
        toast('Installa almeno un pacchetto quiz prima di iniziare.', 'error');
        openModal('modal-offline');
      } else {
        toast('Seleziona almeno un pacchetto in «Pacchetti in gioco».', 'error');
      }
      return;
    }
    if (!state.hostPlayers.length) {
      toast('Serve almeno un giocatore collegato alla stanza.', 'error');
      return;
    }
    stopHostAudio('');
    if (state.connectOpen) {
      closeConnectScreen({ noFocus: true });
    }
    let game;
    try {
      game = Game.createGame({
        players: state.hostPlayers.map(function (p) {
          return { id: p.playerId, name: p.name };
        }),
        packs: packs,
        options: { setsPerPhase: readSetsPerPhase('#host-sets-per-phase'), seed: Date.now() & 0x7fffffff, timeScale: readTimeScale('#host-timer-scale') }
      });
    } catch (error) {
      toast('Impossibile iniziare la partita: ' + (error && error.message ? error.message : String(error)), 'error');
      return;
    }
    attachHostSession(game, false);
  }

  function attachHostSession(game, resumed) {
    let torneoRecorded = false;
    state.hostSession = GameUi.createSession({
      mode: 'host',
      game: game,
      stageEl: $('#game-stage'),
      storage: Storage,
      onToast: toast,
      onState: function (st) {
        broadcastHostLobby();
        updateNeura(st);
        saveResumeSnapshot('host', false);
        if (st && st.phase === 'ending' && st.finished && !torneoRecorded) {
          torneoRecorded = true;
          recordTournamentGame(st.players, 'host');
        }
      },
      onEnded: function (publicState, reason) {
        if (!reason) {
          return;
        }
        if (reason === 'restart') {
          state.hostSession = null;
          startHostGame();
        } else {
          closeHostSession();
          showRole('home');
        }
      }
    });
    /* Salva subito: la sessione serve anche se la TV si ricarica prima di una mossa. */
    saveResumeSnapshot('host', true);
    const banner = $('#host-resume-banner');
    if (banner) {
      banner.hidden = !resumed;
    }
    if (resumed) {
      const code = $('#host-resume-code');
      if (code) {
        code.textContent = (state.hostNet && state.hostNet.room) || '····';
      }
    }
    $('#host-lobby').hidden = true;
    $('#host-game').hidden = false;
    renderHostLobby();
    broadcastHostLobby();
  }

  function closeHostSession() {
    if (state.hostSession) {
      /* Uscita esplicita dalla partita: si scarta il salvataggio. */
      clearResumeSnapshot();
      try {
        state.hostSession.destroy();
      } catch (error) {
        /* ignora */
      }
      state.hostSession = null;
    }
    const lobby = $('#host-lobby');
    const gameEl = $('#host-game');
    if (lobby) {
      lobby.hidden = false;
    }
    if (gameEl) {
      gameEl.hidden = true;
    }
    const banner = $('#host-resume-banner');
    if (banner) {
      banner.hidden = true;
    }
  }

  function closeHost() {
    if (state.connectOpen) {
      closeConnectScreen({ noFocus: true });
    }
    closeHostSession();
    if (state.hostNet) {
      try {
        state.hostNet.close();
      } catch (error) {
        /* ignora */
      }
      state.hostNet = null;
    }
    state.hostPlayers = [];
    state.hostNetStatus = null;
    renderHostLobby();
  }

  /* --------------------------------------------------------------------------
   *  STEP 3 — Telecomando (telefono)
   * ------------------------------------------------------------------------ */

  /* Schermo sempre acceso (Screen Wake Lock) e segnale di nuova domanda. */
  function wakeSupported() {
    return Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
  }

  function showWakeNote(message) {
    const note = $('#ctrl-wake-note');
    if (!note) {
      return;
    }
    note.textContent = message || '';
    note.hidden = !message;
  }

  function releaseWakeLock() {
    state.wakeLockWanted = false;
    const sentinel = state.wakeLock;
    state.wakeLock = null;
    if (sentinel && typeof sentinel.release === 'function') {
      try {
        const done = sentinel.release();
        if (done && done.catch) {
          done.catch(function () {});
        }
      } catch (error) {
        /* ignora */
      }
    }
  }

  async function requestWakeLock() {
    if (!state.client || !state.wakeLockWanted) {
      return;
    }
    if (!wakeSupported()) {
      showWakeNote('Questo browser non può tenere lo schermo acceso: evita il blocco schermo mentre giochi.');
      return;
    }
    if (document.visibilityState && document.visibilityState !== 'visible') {
      return;
    }
    if (state.wakeLock && !state.wakeLock.released) {
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!state.client || !state.wakeLockWanted) {
        try {
          const done = sentinel.release();
          if (done && done.catch) {
            done.catch(function () {});
          }
        } catch (error) {
          /* ignora */
        }
        return;
      }
      state.wakeLock = sentinel;
      showWakeNote('Schermo sempre acceso: puoi giocare senza bloccarlo.');
      if (typeof sentinel.addEventListener === 'function') {
        sentinel.addEventListener('release', function () {
          if (state.wakeLock === sentinel) {
            state.wakeLock = null;
          }
          if (state.wakeLockWanted && state.client && document.visibilityState === 'visible') {
            requestWakeLock();
          }
        });
      }
    } catch (error) {
      state.wakeLock = null;
      showWakeNote('Non riesco a tenere lo schermo acceso: controlla che il telefono non si blocchi durante il gioco.');
    }
  }

  function startWakeLock() {
    state.wakeLockWanted = true;
    if (!wakeSupported()) {
      showWakeNote('Questo browser non può tenere lo schermo acceso: evita il blocco schermo mentre giochi.');
      return;
    }
    requestWakeLock();
  }

  function clearClientAlert() {
    if (state.clientAlertTimer) {
      clearTimeout(state.clientAlertTimer);
      state.clientAlertTimer = null;
    }
    const alert = $('#ctrl-alert');
    if (alert) {
      alert.hidden = true;
      alert.classList.remove('is-on');
    }
    const stage = $('#ctrl-stage');
    if (stage) {
      stage.classList.remove('is-new');
    }
  }

  function signalNewQuestion() {
    const alert = $('#ctrl-alert');
    if (alert) {
      alert.hidden = false;
      alert.classList.remove('is-on');
      void alert.offsetWidth;
      alert.classList.add('is-on');
    }
    const stage = $('#ctrl-stage');
    if (stage) {
      stage.classList.add('is-new');
    }
    if (state.clientAlertTimer) {
      clearTimeout(state.clientAlertTimer);
    }
    state.clientAlertTimer = setTimeout(function () {
      state.clientAlertTimer = null;
      if (alert) {
        alert.hidden = true;
        alert.classList.remove('is-on');
      }
      if (stage) {
        stage.classList.remove('is-new');
      }
    }, 2600);
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([70, 50, 70]);
      } catch (error) {
        /* ignora */
      }
    }
    sfx('select');
  }

  function clientPromptKey(pub, hasAction) {
    /* Vibrazione e avviso solo per le nuove domande del Giradischi d'Oro:
     * non per offerte, scelte o turni senza domanda. */
    if (!hasAction || !pub || pub.phase !== 'musica') {
      return '';
    }
    const round = pub.round || {};
    if (round.stage !== 'playing' || !round.current) {
      return '';
    }
    return JSON.stringify([pub.phaseIndex, round.qIndex]);
  }

  function resetClientView() {
    releaseWakeLock();
    clearClientAlert();
    showWakeNote('');
    state.clientState = null;
    state.clientPrivate = null;
    state.clientKey = null;
    state.clientPromptKey = '';
    const lobby = $('#controller-lobby');
    const gameEl = $('#controller-game');
    const leaveBtn = $('#ctrl-leave');
    if (lobby) {
      lobby.hidden = false;
    }
    if (gameEl) {
      gameEl.hidden = true;
    }
    if (leaveBtn) {
      leaveBtn.hidden = true;
    }
    const stage = $('#ctrl-stage');
    if (stage) {
      stage.innerHTML = '';
    }
  }

  function renderClientState(data) {
    if (!state.client || !data || !data.public) {
      return;
    }
    const key = JSON.stringify(data.public, function (k, v) {
      return k === 'remaining' || k === 'finalRemaining' ? 0 : v;
    }) + '|' + JSON.stringify(data.private || {});
    if (key === state.clientKey) {
      return;
    }
    state.clientKey = key;
    state.clientState = data.public;
    state.clientPrivate = data.private || {};
    const stage = $('#ctrl-stage');
    if (stage && GameUi) {
      stage.innerHTML = GameUi.renderControls(data.public, state.client.playerId, data.private || {});
      const hasAction = Boolean(stage.querySelector('[data-act]'));
      const promptKey = clientPromptKey(data.public, hasAction);
      if (promptKey && promptKey !== state.clientPromptKey) {
        signalNewQuestion();
      }
      state.clientPromptKey = promptKey;
    }
  }

  /* Sessione del telefono: stanza e nome salvati per rientrare da soli. */
  function readPhoneSession() {
    try {
      if (!window.localStorage) {
        return null;
      }
      const raw = window.localStorage.getItem(PHONE_KEY);
      if (!raw) {
        return null;
      }
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || !/^[A-Z0-9]{4}$/.test(String(data.room || '')) || !data.name) {
        clearPhoneSession();
        return null;
      }
      if (!data.savedAt || Date.now() - data.savedAt > PHONE_MAX_AGE) {
        clearPhoneSession();
        return null;
      }
      return data;
    } catch (error) {
      clearPhoneSession();
      return null;
    }
  }

  function savePhoneSession(room, name, playerId) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(PHONE_KEY, JSON.stringify({
          v: 1,
          room: String(room || '').toUpperCase(),
          name: String(name || ''),
          playerId: playerId || '',
          savedAt: Date.now()
        }));
      }
    } catch (error) {
      /* localStorage non disponibile */
    }
  }

  function clearPhoneSession() {
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(PHONE_KEY);
      }
    } catch (error) {
      /* ignora */
    }
  }

  function stopReconnect() {
    state.reconnectWanted = false;
    state.reconnectAttempts = 0;
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }
  }

  function setReconnectScreen(saved, reason) {
    const lobby = $('#controller-lobby');
    const gameEl = $('#controller-game');
    const leaveBtn = $('#ctrl-leave');
    if (lobby) {
      lobby.hidden = true;
    }
    if (gameEl) {
      gameEl.hidden = false;
    }
    if (leaveBtn) {
      leaveBtn.hidden = false;
    }
    const status = $('#ctrl-conn-status');
    if (status) {
      status.textContent = (reason || 'Connessione con la TV interrotta.') + ' Riconnessione automatica alla stanza ' + saved.room + ' · tentativo ' + Math.max(1, state.reconnectAttempts) + ' di ' + PHONE_MAX_ATTEMPTS + '.';
    }
    const stage = $('#ctrl-stage');
    if (stage) {
      stage.innerHTML = '<div class="ctrl-wait">Riconnessione in corso alla stanza ' + escapeHtml(saved.room) + '…<br>Il gioco riprende da solo quando la TV risponde.</div>';
    }
  }

  function attemptPhoneReconnect(reason) {
    const saved = readPhoneSession();
    if (!state.reconnectWanted || state.role !== 'controller' || !saved) {
      stopReconnect();
      return;
    }
    if (state.reconnectAttempts >= PHONE_MAX_ATTEMPTS) {
      stopReconnect();
      clearPhoneSession();
      resetClientView();
      toast('TV non raggiungibile. Inserisci di nuovo il codice stanza per rientrare.', 'error');
      return;
    }
    state.reconnectAttempts++;
    setReconnectScreen(saved, reason);
    joinFromForm(saved.room, saved.name, { auto: true });
  }

  function scheduleReconnect(reason) {
    if (!state.reconnectWanted || state.role !== 'controller') {
      return;
    }
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
    }
    state.reconnectTimer = setTimeout(function () {
      state.reconnectTimer = null;
      attemptPhoneReconnect(reason);
    }, 1600);
  }

  function autoRejoinPhone() {
    const saved = readPhoneSession();
    if (!saved) {
      return;
    }
    state.reconnectWanted = true;
    state.reconnectAttempts = 0;
    attemptPhoneReconnect('Riconnessione automatica alla TV…');
  }

  async function joinFromForm(code, name, opts) {
    const options = opts || {};
    const auto = Boolean(options.auto);
    if (!Net) {
      if (!auto) {
        toast('Modulo di rete non disponibile.', 'error');
      }
      return;
    }
    if (!auto) {
      stopReconnect();
    }
    if (state.client) {
      try {
        state.client.leave();
      } catch (error) {
        /* ignora */
      }
      state.client = null;
    }
    const button = $('#btn-join');
    const status = $('#ctrl-conn-status');
    const showConnected = function (roomCode, transport) {
      if (status) {
        status.textContent = 'Collegato alla TV · stanza ' + roomCode + ' · ' + (transport === 'online' ? 'rete online' : 'stessa rete locale');
      }
    };
    if (button && !auto) {
      button.disabled = true;
      button.textContent = 'Collegamento in corso…';
    }
    try {
      const client = await Net.joinRoom({
        room: code,
        name: name,
        onState: renderClientState,
        onFeedback: function (data) {
          if (data && data.error) {
            toast(data.error, 'error');
            sfx('wrong');
          }
        },
        onStatus: function (statusInfo) {
          if (statusInfo && statusInfo.connected) {
            showConnected(code, statusInfo.transport);
          }
        },
        onClose: function (reason) {
          if (state.client !== client) {
            return;
          }
          state.client = null;
          state.clientState = null;
          state.clientPrivate = null;
          state.clientKey = null;
          state.clientPromptKey = '';
          const saved = readPhoneSession();
          if (saved && saved.room === code && state.role === 'controller') {
            releaseWakeLock();
            clearClientAlert();
            showWakeNote('');
            if (!state.reconnectWanted) {
              state.reconnectAttempts = 0;
              state.reconnectWanted = true;
            }
            setReconnectScreen(saved, reason || 'Connessione con la TV interrotta.');
            scheduleReconnect(reason || 'Connessione con la TV interrotta.');
          } else {
            resetClientView();
            toast(reason || 'Collegamento con la TV interrotto.', 'error');
          }
        }
      });
      state.client = client;
      state.clientKey = null;
      state.clientPromptKey = '';
      stopReconnect();
      savePhoneSession(code, name, client.playerId);
      startWakeLock();
      const lobby = $('#controller-lobby');
      const gameEl = $('#controller-game');
      const leaveBtn = $('#ctrl-leave');
      if (lobby) {
        lobby.hidden = true;
      }
      if (gameEl) {
        gameEl.hidden = false;
      }
      if (leaveBtn) {
        leaveBtn.hidden = false;
      }
      showConnected(code, client.transport);
      const stage = $('#ctrl-stage');
      if (stage && GameUi) {
        stage.innerHTML = GameUi.renderControls(
          {
            phase: 'lobby',
            phaseTitle: "Sala d'attesa",
            players: [{ id: client.playerId, name: name, score: 0 }],
            turnPlayerId: null,
            round: null
          },
          client.playerId,
          { playerId: client.playerId }
        );
      }
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('role', 'controller');
        url.searchParams.set('room', code);
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch (error) {
        /* ignora */
      }
      toast(auto ? 'Rientrato nella stanza ' + code + '!' : 'Collegato alla stanza ' + code + '! Attendi che la TV inizi la partita.', 'success');
    } catch (error) {
      const message = error && error.message ? error.message : 'Collegamento non riuscito.';
      if (auto && state.reconnectWanted && state.role === 'controller') {
        const note = $('#ctrl-conn-status');
        if (note) {
          note.textContent = 'TV non raggiungibile: riprovo tra poco…';
        }
        scheduleReconnect('TV non raggiungibile.');
      } else {
        toast(message, 'error');
      }
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Collegati alla TV';
      }
    }
  }

  function leaveClient() {
    stopReconnect();
    clearPhoneSession();
    if (state.client) {
      try {
        state.client.leave();
      } catch (error) {
        /* ignora */
      }
      state.client = null;
    }
    resetClientView();
    toast('Sei uscito dalla stanza.', 'success');
  }

  /* --------------------------------------------------------------------------
   *  STEP 3 — Tavolo unico
   * ------------------------------------------------------------------------ */

  function prepareTableLobby() {
    const hint = $('#table-hint');
    const button = $('#btn-table-start');
    const allPacks = packsForGame();
    const packs = selectedPacksForGame('table');
    updatePackReminder();
    syncTableMode();
    renderPackChoice('table');
    if (hint) {
      if (!allPacks.length) {
        hint.textContent = 'Nessun pacchetto installato: apri Gestione Offline e scarica almeno il Pacchetto Base.';
      } else if (!packs.length) {
        hint.textContent = 'Seleziona almeno un pacchetto in «Pacchetti in gioco».';
      } else {
        hint.textContent = packs.length + ' pacchetti selezionati: ' + packs.map(function (p) { return p.name || p.id; }).join(', ') + '. ' +
          (tableSelectedMode() === 1 ? 'Modalità Giocatore singolo.' : 'Modalità due squadre.') + ' ' +
          readSetsPerPhase('#table-sets-per-phase') + (readSetsPerPhase('#table-sets-per-phase') === 1 ? ' sfida' : ' sfide') + ' per fase.';
      }
    }
    if (button) {
      button.disabled = !packs.length;
    }
    const lobby = $('#table-lobby');
    const gameEl = $('#table-game');
    if (lobby) {
      lobby.hidden = false;
    }
    if (gameEl) {
      gameEl.hidden = true;
    }
  }

  function startTableGame() {
    if (!Game || !GameUi) {
      toast('Motore di gioco non disponibile.', 'error');
      return;
    }
    const packs = selectedPacksForGame('table');
    if (!packs.length) {
      if (!packsForGame().length) {
        toast('Installa almeno un pacchetto quiz prima di iniziare.', 'error');
        openModal('modal-offline');
      } else {
        toast('Seleziona almeno un pacchetto in «Pacchetti in gioco».', 'error');
      }
      return;
    }
    if (state.tableSession) {
      try {
        state.tableSession.destroy();
      } catch (error) {
        /* ignora */
      }
      state.tableSession = null;
    }
    stopHostAudio('');
    const tableMode = tableSelectedMode();
    const n1 = (($('#table-p1') && $('#table-p1').value) || '').trim() || (tableMode === 1 ? 'Giocatore 1' : 'Squadra 1');
    const n2 = (($('#table-p2') && $('#table-p2').value) || '').trim() || 'Squadra 2';
    const tablePlayers = tableMode === 1
      ? [{ id: 'p1', name: n1 }]
      : [{ id: 'p1', name: n1 }, { id: 'p2', name: n2 }];
    let game;
    try {
      game = Game.createGame({
        players: tablePlayers,
        packs: packs,
        options: { setsPerPhase: readSetsPerPhase('#table-sets-per-phase'), seed: Date.now() & 0x7fffffff, timeScale: readTimeScale('#table-timer-scale') }
      });
    } catch (error) {
      toast('Impossibile iniziare la partita: ' + (error && error.message ? error.message : String(error)), 'error');
      return;
    }
    attachTableSession(game, false);
  }

  function attachTableSession(game, resumed) {
    let torneoRecorded = false;
    state.tableSession = GameUi.createSession({
      mode: 'table',
      game: game,
      stageEl: $('#table-stage'),
      controlsEl: $('#table-controls'),
      storage: Storage,
      onToast: toast,
      onState: function (st) {
        updateNeura(st);
        saveResumeSnapshot('table', false);
        if (st && st.phase === 'ending' && st.finished && !torneoRecorded) {
          torneoRecorded = true;
          recordTournamentGame(st.players, 'table');
        }
      },
      onEnded: function (publicState, reason) {
        if (reason === 'restart') {
          state.tableSession = null;
          startTableGame();
        } else if (reason === 'exit') {
          closeTable();
          prepareTableLobby();
        }
      }
    });
    /* Salva subito: la sessione serve anche se la TV si ricarica prima di una mossa. */
    saveResumeSnapshot('table', true);
    const banner = $('#table-resume-banner');
    if (banner) {
      banner.hidden = !resumed;
    }
    const lobby = $('#table-lobby');
    const gameEl = $('#table-game');
    if (lobby) {
      lobby.hidden = true;
    }
    if (gameEl) {
      gameEl.hidden = false;
    }
  }

  function closeTable() {
    if (state.tableSession) {
      /* Uscita esplicita dalla partita: si scarta il salvataggio. */
      clearResumeSnapshot();
      try {
        state.tableSession.destroy();
      } catch (error) {
        /* ignora */
      }
      state.tableSession = null;
    }
    const banner = $('#table-resume-banner');
    if (banner) {
      banner.hidden = true;
    }
  }

  /* --------------------------------------------------------------------------
   *  Avvio
   * ------------------------------------------------------------------------ */

  async function boot() {
    setupInstallPrompt();
    bindUi();
    initTvRemote();
    setupFullscreen();
    if (GameUi) {
      GameUi.bindTvActions($('#game-stage'), function (action) {
        if (state.hostSession) {
          state.hostSession.tvAction(action);
        }
      });
      GameUi.bindControls($('#ctrl-stage'), function (playerId, action) {
        if (state.client) {
          state.client.send(action);
        }
      });
      GameUi.bindControls($('#table-controls'), function (playerId, action) {
        if (state.tableSession) {
          state.tableSession.submit(playerId, action);
        }
      });
      GameUi.bindTvActions($('#table-stage'), function (action) {
        if (state.tableSession) {
          state.tableSession.tvAction(action);
        }
      });
    }
    try {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      const codeInput = $('#join-code');
      if (roomParam && codeInput) {
        codeInput.value = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      }
    } catch (error) {
      /* ignora */
    }

    if (Audio) {
      Audio.init();
    }
    if (Neura) {
      Neura.init();
    }
    renderNeuraPill();
    renderOnlinePill();
    renderAudioPill();
    renderVersions();
    state.tournament = loadTournament();
    renderTorneoButtons();

    try {
      await Storage.init();
    } catch (error) {
      /* il gioco resta utilizzabile anche senza Service Worker */
    }

    await loadData();

    document.addEventListener('catena:packs-changed', function (event) {
      const id = event.detail && event.detail.id;
      if (id && state.installing[id]) {
        return;
      }
      loadData().then(function () {
        if (state.offlineOpen || state.guideOpen) {
          renderGuidePanel();
        }
      });
    });
    document.addEventListener('catena:network-changed', function (event) {
      renderOnlinePill();
      if (event.detail && event.detail.online) {
        loadData();
      }
    });
    document.addEventListener('catena:audio-changed', function () {
      renderAudioPill();
    });
    document.addEventListener('catena:sw-state', function () {
      if (state.offlineOpen) {
        renderOfflinePanel();
      }
    });
    document.addEventListener('catena:guide-changed', function () {
      renderGuidePanel();
    });
    document.addEventListener('catena:neura-changed', function () {
      renderNeuraPill();
      updateNeura();
    });
    window.addEventListener('popstate', function () {
      const role = roleFromUrl();
      if (role !== state.role) {
        showRole(role);
      }
    });

    state.booted = true;
    showRole(roleFromUrl());
    autoResume();

    /* Guida PDF: generazione all'avvio (poi si aggiorna da sola sugli eventi) */
    if (Guide) {
      renderGuidePanel();
      Guide.ensureFresh({}).then(function () {
        renderGuidePanel();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* API minimale per debug e per lo STEP 3 */
  window.CatenaApp = {
    showRole: showRole,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    refresh: loadData,
    getState: function () {
      return state;
    }
  };
})();
