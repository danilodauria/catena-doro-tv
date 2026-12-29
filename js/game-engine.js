/* ============================================================================
 *  CATENA D'ORO: TV Party Edition — js/game-engine.js
 *  ---------------------------------------------------------------------------
 *  Motore di gioco puro (nessun DOM, nessuna rete): punteggi, turni e le 5 fasi
 *  (Ruota, Intesa a Catena, Pacchi, Ghigliottina, Giradischi d'Oro).
 *
 *  Uso:
 *    const game = CatenaGame.createGame({ players, packs, options });
 *    game.getPublicState()        -> stato per la TV (senza segreti)
 *    game.getPrivateState(id)     -> informazioni riservate per un giocatore
 *    game.submit(playerId, {..})  -> { ok, event, error? }
 *    game.tick(1)                 -> fa scorrere i timer (Intesa, Ghigliottina)
 *    game.advance()               -> passa oltre una schermata di rivelazione
 *    game.nextPhase()             -> passa alla fase successiva (se finita)
 *
 *  Funziona anche in Node (require) per i test automatici.
 *  Licenza: MIT (vedi LICENSE)
 * ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CatenaGame = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const PHASE_ORDER = ['ruota', 'catena', 'pacchi', 'ghigliottina', 'musica'];
  const PHASE_TITLES = {
    ruota: 'La Ruota degli Indizi',
    catena: "L'Intesa a Catena",
    pacchi: 'I Pacchi Imprevisto',
    ghigliottina: "L'Ultima Ghigliottina",
    musica: "Il Giradischi d'Oro"
  };
  const VOWELS = 'AEIOU';

  /* --------------------------------------------------------------------------
   *  Utility
   * ------------------------------------------------------------------------ */

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function normalize(text) {
    return String(text === undefined || text === null ? '' : text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim();
  }

  function cleanPhrase(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ']/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isVowel(letter) {
    return VOWELS.indexOf(letter) !== -1;
  }

  /* --------------------------------------------------------------------------
   *  Creazione partita
   * ------------------------------------------------------------------------ */

  /**
   * options:
   *  - players: [{ id, name }]
   *  - packs:   [packData, ...] (pacchetti installati)
   *  - options: { setsPerPhase: 1, seed: numero, phases: [..] }
   */
  function createGame(options) {
    options = options || {};
    const restoreSource = options.restore && typeof options.restore === 'object' ? options.restore : null;
    const rawPlayers = Array.isArray(options.players)
      ? options.players
      : (restoreSource && Array.isArray(restoreSource.players) ? restoreSource.players : []);
    if (!rawPlayers.length) {
      throw new Error('Serve almeno un giocatore per iniziare.');
    }
    const seed = Number.isFinite(options.options && options.options.seed)
      ? options.options.seed
      : ((Date.now() & 0xffffffff) ^ 0x9e3779b9);
    const rng = mulberry32(seed);
    const setsPerPhase = Math.max(1, Number((options.options && options.options.setsPerPhase) || 1));
    const rawTimeScale = Number(options.options && options.options.timeScale);
    const timeScale = Number.isFinite(rawTimeScale) && rawTimeScale > 0 ? Math.min(4, Math.max(0.25, rawTimeScale)) : 1;
    /* Durata dei timer regolabile: moltiplica i secondi dei turni (es. 0,5 = metà tempo, 2 = tempo doppio). */
    function scaledSeconds(value) {
      const base = Number(value);
      if (!Number.isFinite(base) || base <= 0) {
        return value;
      }
      return Math.max(5, Math.round(base * timeScale));
    }
    const allowedPhases = (options.options && options.options.phases) || PHASE_ORDER;
    const packs = (Array.isArray(options.packs) ? options.packs : []).filter(function (pack) {
      return pack && typeof pack === 'object' && pack.fasi;
    });

    let state;
    if (restoreSource) {
      /* Ripresa dopo un ricaricamento: si riparte dallo stato salvato, senza
       * scalare il tempo trascorso mentre la pagina era chiusa. */
      let snap;
      try {
        snap = JSON.parse(JSON.stringify(restoreSource));
      } catch (error) {
        throw new Error('Salvataggio della partita non valido.');
      }
      if (!snap || typeof snap !== 'object' ||
          !Array.isArray(snap.players) || !snap.players.length ||
          !Array.isArray(snap.phases) ||
          typeof snap.phase !== 'string' || !Number.isFinite(snap.phaseIndex)) {
        throw new Error('Salvataggio della partita non valido.');
      }
      snap.seed = Number.isFinite(snap.seed) ? snap.seed : seed;
      snap.createdAt = Number.isFinite(snap.createdAt) ? snap.createdAt : Date.now();
      snap.players = snap.players.map(function (player, index) {
        return {
          id: String(player.id || 'p' + (index + 1)),
          name: String(player.name || 'Giocatore ' + (index + 1)).slice(0, 20),
          score: Math.max(0, Number(player.score) || 0)
        };
      });
      snap.turnIndex = Number.isFinite(snap.turnIndex) ? snap.turnIndex : 0;
      snap.round = snap.round && typeof snap.round === 'object' ? snap.round : null;
      snap.event = snap.event && typeof snap.event === 'object' ? snap.event : null;
      snap.log = Array.isArray(snap.log) ? snap.log.slice(-8) : [];
      snap.finished = Boolean(snap.finished);
      snap.timeline = Array.isArray(snap.timeline) ? snap.timeline : [];
      snap.pausedMs = Number(snap.pausedMs) || 0;
      snap.timeScale = Number(snap.timeScale) > 0 ? snap.timeScale : 1;
      snap.paused = Boolean(snap.paused);
      snap.pauseStartedAt = snap.paused ? Date.now() : null;
      state = snap;
    } else {
      state = {
        seed: seed,
        createdAt: Date.now(),
        phase: 'lobby',
        phaseIndex: -1,
        phases: [],
        players: rawPlayers.map(function (player, index) {
          return {
            id: String(player.id || 'p' + (index + 1)),
            name: String(player.name || 'Giocatore ' + (index + 1)).slice(0, 20),
            score: 0
          };
        }),
        turnIndex: 0,
        round: null,
        event: null,
        log: [],
        finished: false,
        timeline: [],
        paused: false,
        pauseStartedAt: null,
        pausedMs: 0,
        timeScale: timeScale
      };
    }

    function buildPhases() {
      const list = [];
      allowedPhases.forEach(function (phase) {
        if (PHASE_ORDER.indexOf(phase) === -1) {
          return;
        }
        const pool = [];
        packs.forEach(function (pack) {
          const sets = (pack.fasi && pack.fasi[phase]) || [];
          sets.forEach(function (set) {
            pool.push({ packId: pack.id, packName: pack.name || pack.id, phase: phase, set: set });
          });
        });
        if (!pool.length) {
          return;
        }
        shuffle(pool, rng);
        list.push({ phase: phase, sets: pool.slice(0, Math.min(setsPerPhase, pool.length)) });
      });
      return list;
    }

    if (!restoreSource) {
      state.phases = buildPhases();
    }

    /* ------------------------------------------------------------------------
     *  Helper di stato
     * ---------------------------------------------------------------------- */

    function playerIndex(playerId) {
      for (let i = 0; i < state.players.length; i++) {
        if (state.players[i].id === playerId) {
          return i;
        }
      }
      return -1;
    }

    function addScore(playerId, points) {
      const index = playerIndex(playerId);
      if (index === -1) {
        return;
      }
      const before = state.players[index].score;
      state.players[index].score = Math.max(0, before + points);
    }

    function log(text) {
      state.log.push(String(text));
      if (state.log.length > 8) {
        state.log.shift();
      }
    }

    /* Riconoscimento automatico: con un solo giocatore collegato la partita
     * passa in modalità Giocatore singolo. Il numero di giocatori è la fonte
     * di verità: se entra un secondo telefono si torna al multiplayer. */
    function isSolo() {
      return state.players.length === 1;
    }

    function currentPlayer() {
      return state.players[((state.turnIndex % state.players.length) + state.players.length) % state.players.length];
    }

    function nextPlayer() {
      state.turnIndex = (state.turnIndex + 1) % state.players.length;
      return currentPlayer();
    }

    function setEvent(event) {
      state.event = event;
      return { ok: true, event: event };
    }

    function fail(message) {
      return { ok: false, error: message };
    }

    function failEvent(message, extra) {
      state.event = Object.assign({ kind: 'info', ok: false, message: message }, extra || {});
      return { ok: false, error: message, event: state.event };
    }

    function names(ids) {
      return ids
        .map(function (id) {
          const i = playerIndex(id);
          return i === -1 ? id : state.players[i].name;
        })
        .join(', ');
    }

    /* ------------------------------------------------------------------------
     *  Fase 1 — La Ruota degli Indizi
     * ---------------------------------------------------------------------- */

    function setupRuota(entry) {
      const set = entry.set || {};
      const frase = cleanPhrase(set.frase || '');
      state.round = {
        phase: 'ruota',
        packId: entry.packId,
        packName: entry.packName,
        titolo: set.titolo || null,
        categoria: set.categoria || 'Indizio',
        suggerimento: set.suggerimento || '',
        punti_consonante: Number(set.punti_consonante) || 5,
        costo_vocale: Number(set.costo_vocale) || 5,
        soluzione: frase,
        guessed: frase.split('').map(function () {
          return false;
        }),
        usedLetters: [],
        completed: false,
        solvedBy: null,
        finished: false,
        stage: 'gioco'
      };
      state.event = {
        kind: 'phase-intro',
        phase: 'ruota',
        title: PHASE_TITLES.ruota,
        detail: isSolo()
          ? 'Scegli una lettera dal telefono: le consonanti fanno guadagnare punti, le vocali costano.'
          : 'A turno, scegliete una lettera dal telefono. Le consonanti fanno guadagnare punti, le vocali costano.'
      };
      log('Fase 1: La Ruota degli Indizi (' + state.round.categoria + ')');
    }

    function maskFrase(round) {
      let out = '';
      for (let i = 0; i < round.soluzione.length; i++) {
        const ch = round.soluzione[i];
        if (ch === ' ' || ch === "'" || ch === '-') {
          out += ch;
        } else {
          out += round.guessed[i] ? ch : '_';
        }
      }
      return out;
    }

    function allRevealed(round) {
      for (let i = 0; i < round.soluzione.length; i++) {
        const ch = round.soluzione[i];
        if (ch !== ' ' && ch !== "'" && ch !== '-' && !round.guessed[i]) {
          return false;
        }
      }
      return true;
    }

    function submitRuota(playerId, action) {
      const round = state.round;
      if (round.finished) {
        return fail('La sfida è già conclusa.');
      }
      const actor = currentPlayer();
      if (actor.id !== playerId) {
        return fail('Non è il tuo turno: tocca a ' + actor.name + '.');
      }
      if (action.type === 'letter') {
        const letter = String(action.letter || '').toUpperCase().trim();
        if (!/^[A-Z]$/.test(letter)) {
          return fail('Scegli una lettera da A a Z.');
        }
        if (round.usedLetters.indexOf(letter) !== -1) {
          return failEvent('La lettera ' + letter + ' è già stata usata.', { kind: 'ruota-letter', ok: false, letter: letter, by: playerId });
        }
        round.usedLetters.push(letter);
        let count = 0;
        for (let i = 0; i < round.soluzione.length; i++) {
          if (round.soluzione[i] === letter && !round.guessed[i]) {
            round.guessed[i] = true;
            count++;
          }
        }
        if (count > 0) {
          let delta = 0;
          if (isVowel(letter)) {
            delta = -Math.min(round.costo_vocale, state.players[playerIndex(playerId)].score);
            log(actor.name + ' compra la vocale ' + letter + ' (' + delta + ' punti).');
          } else {
            delta = round.punti_consonante * count;
            log(actor.name + ' trova ' + count + ' «' + letter + '» (+' + delta + ' punti).');
          }
          addScore(playerId, delta);
          if (allRevealed(round)) {
            addScore(playerId, 10);
            round.finished = true;
            round.completed = true;
            round.solvedBy = playerId;
            round.stage = 'done';
            log(actor.name + ' completa la frase e vince il bonus di 10 punti!');
            return setEvent({ kind: 'ruota-solved', ok: true, by: playerId, bonus: 10, delta: delta });
          }
          return setEvent({
            kind: 'ruota-letter',
            ok: true,
            letter: letter,
            count: count,
            delta: delta,
            vowel: isVowel(letter),
            by: playerId,
            mask: maskFrase(round)
          });
        }
        log(actor.name + ' prova la lettera ' + letter + ': non c\'è.');
        if (isSolo()) {
          return setEvent({
            kind: 'ruota-letter',
            ok: false,
            letter: letter,
            count: 0,
            by: playerId,
            nextPlayerId: actor.id,
            message: 'La lettera ' + letter + ' non è nella frase: riprova.'
          });
        }
        const next = nextPlayer();
        return setEvent({
          kind: 'ruota-letter',
          ok: false,
          letter: letter,
          count: 0,
          by: playerId,
          nextPlayerId: next.id,
          message: 'La lettera ' + letter + ' non è nella frase: passa il turno a ' + next.name + '.'
        });
      }
      if (action.type === 'solve') {
        const attempt = normalize(action.text || '');
        if (!attempt) {
          return fail('Scrivi la soluzione prima di inviarla.');
        }
        if (attempt === normalize(round.soluzione)) {
          addScore(playerId, 10);
          round.finished = true;
          round.completed = true;
          round.solvedBy = playerId;
          round.stage = 'done';
          round.guessed = round.guessed.map(function () {
            return true;
          });
          log(actor.name + ' risolve la frase: «' + round.soluzione + '» (+10 punti)!');
          return setEvent({ kind: 'ruota-solved', ok: true, by: playerId, bonus: 10 });
        }
        log(actor.name + ' tenta la soluzione ma sbaglia.');
        if (isSolo()) {
          return setEvent({
            kind: 'ruota-wrong-solve',
            ok: false,
            by: playerId,
            nextPlayerId: actor.id,
            message: 'Soluzione sbagliata: riprova.'
          });
        }
        const next = nextPlayer();
        return setEvent({
          kind: 'ruota-wrong-solve',
          ok: false,
          by: playerId,
          nextPlayerId: next.id,
          message: 'Soluzione sbagliata: il turno passa a ' + next.name + '.'
        });
      }
      return fail('Azione non riconosciuta.');
    }

    /* ------------------------------------------------------------------------
     *  Fase 2 — L'Intesa a Catena
     * ---------------------------------------------------------------------- */

    function setupCatena(entry) {
      const set = entry.set || {};
      const passi = Array.isArray(set.passi) ? set.passi : [];
      state.round = {
        phase: 'catena',
        packId: entry.packId,
        packName: entry.packName,
        titolo: set.titolo || 'Intesa a Catena',
        passi: passi,
        stepIndex: 0,
        remaining: scaledSeconds(Number(set.durata) || 60),
        durata: scaledSeconds(Number(set.durata) || 60),
        running: passi.length > 0,
        results: [],
        finished: passi.length === 0,
        stage: 'gioco'
      };
      state.event = {
        kind: 'phase-intro',
        phase: 'catena',
        title: PHASE_TITLES.catena,
        detail: isSolo()
          ? 'Leggi l\'indizio e indovina la parola. Rispondi dal telefono.'
          : 'Il suggeritore vede la parola segreta sul telefono. La squadra deve indovinarla senza usare le parole vietate.'
      };
      log('Fase 2: ' + state.round.titolo);
    }

    function currentPasso() {
      const round = state.round;
      return round.passi[round.stepIndex] || null;
    }

    function nextCatenaStep() {
      const round = state.round;
      round.stepIndex++;
      if (round.stepIndex >= round.passi.length) {
        round.running = false;
        round.finished = true;
        round.stage = 'done';
        state.event = { kind: 'catena-done', ok: true };
        log('Intesa a Catena conclusa.');
        return;
      }
      round.remaining = round.durata;
      nextPlayer();
    }

    function submitCatena(playerId, action) {
      const round = state.round;
      if (round.finished) {
        return fail('La fase è già conclusa.');
      }
      const actor = currentPlayer();
      if (actor.id !== playerId) {
        return fail('Solo ' + actor.name + ' (suggeritore di turno) può rispondere.');
      }
      if (action.type === 'catena_esito') {
        const esito = action.esito === 'indovinato' ? 'indovinato' : 'passa';
        const passo = currentPasso();
        const delta = esito === 'indovinato' ? 10 : 0;
        if (delta) {
          addScore(playerId, delta);
        }
        round.results.push({ playerId: playerId, parola: passo ? passo.parola : '', esito: esito, delta: delta });
        log(actor.name + ': ' + (esito === 'indovinato' ? 'indovinato «' + (passo ? passo.parola : '') + '» (+10)' : 'passa'));
        state.event = {
          kind: 'catena-esito',
          ok: esito === 'indovinato',
          esito: esito,
          by: playerId,
          parola: passo ? passo.parola : '',
          delta: delta
        };
        nextCatenaStep();
        return { ok: true, event: state.event };
      }
      if (action.type === 'catena_timeout') {
        state.event = { kind: 'catena-timeout', ok: false, by: playerId };
        nextCatenaStep();
        return { ok: true, event: state.event };
      }
      return fail('Azione non riconosciuta.');
    }

    function tickCatena(seconds) {
      const round = state.round;
      if (round.finished || !round.running) {
        return false;
      }
      round.remaining = Math.max(0, round.remaining - seconds);
      if (round.remaining <= 0) {
        const actor = currentPlayer();
        const passo = currentPasso();
        round.results.push({ playerId: actor.id, parola: passo ? passo.parola : '', esito: 'tempo', delta: 0 });
        state.event = { kind: 'catena-timeout', ok: false, by: actor.id, parola: passo ? passo.parola : '' };
        log('Tempo scaduto per ' + actor.name + '.');
        nextCatenaStep();
      }
      return true;
    }

    /* ------------------------------------------------------------------------
     *  Fase 3 — I Pacchi Imprevisto
     * ---------------------------------------------------------------------- */

    function applyEffect(effect, actorPlayerId) {
      const round = state.round;
      const targetId = actorPlayerId;
      const details = [];
      if (!effect || typeof effect !== 'object') {
        return details;
      }
      const tipo = effect.tipo || 'nulla';
      const valore = Math.abs(Number(effect.valore) || 0);
      const bersaglio = effect.bersaglio || 'squadra';
      const targetsFor = function () {
        if (bersaglio === 'tutte') {
          return state.players.map(function (p) {
            return p.id;
          });
        }
        if (bersaglio === 'leader_avversario' || tipo === 'trasferisci') {
          const rivals = state.players
            .filter(function (p) {
              return p.id !== targetId;
            })
            .sort(function (a, b) {
              return b.score - a.score;
            });
          return rivals.length ? [rivals[0].id] : [];
        }
        return [targetId];
      };
      if (tipo === 'nulla') {
        return details;
      }
      /* In modalità Giocatore singolo non ci sono avversari: un trasferimento
       * diventa un bonus per il giocatore, così l'effetto non si perde. */
      if (tipo === 'trasferisci' && isSolo()) {
        addScore(targetId, valore);
        details.push({ playerId: targetId, delta: valore });
        return details;
      }
      if (tipo === 'aggiungi') {
        targetsFor().forEach(function (id) {
          addScore(id, valore);
          details.push({ playerId: id, delta: valore });
        });
      } else if (tipo === 'sottrai') {
        targetsFor().forEach(function (id) {
          const before = state.players[playerIndex(id)].score;
          addScore(id, -valore);
          details.push({ playerId: id, delta: state.players[playerIndex(id)].score - before });
        });
      } else if (tipo === 'trasferisci') {
        targetsFor().forEach(function (id) {
          const before = state.players[playerIndex(id)].score;
          addScore(id, -valore);
          const moved = state.players[playerIndex(id)].score - before;
          addScore(targetId, -moved);
          details.push({ playerId: id, delta: moved });
          details.push({ playerId: targetId, delta: -moved });
        });
      }
      return details;
    }

    function setupPacchi(entry) {
      const set = entry.set || {};
      const pacchi = (Array.isArray(set.pacchi) ? set.pacchi : []).map(function (p, index) {
        return Object.assign({}, p, { numero: Number(p.numero) || index + 1, aperto: false });
      });
      const offerte = Array.isArray(set.offerte) ? set.offerte : [];
      state.round = {
        phase: 'pacchi',
        packId: entry.packId,
        packName: entry.packName,
        titolo: set.titolo || 'I Pacchi Imprevisto',
        pacchi: pacchi,
        scelti: [],
        picksRemaining: Math.min(3, pacchi.length),
        offerta: offerte[0] || null,
        votes: {},
        stage: pacchi.length ? 'pacchi' : offerte.length ? 'offerta' : 'done',
        offerResult: null,
        finished: !pacchi.length && !offerte.length,
        results: []
      };
      state.event = {
        kind: 'phase-intro',
        phase: 'pacchi',
        title: PHASE_TITLES.pacchi,
        detail: isSolo()
          ? 'Apri un pacco dal telefono: può regalare o togliere punti. Poi decidi se accettare l\'offerta.'
          : 'A turno, apri un pacco dal telefono: può regalare o togliere punti. Poi tutta la stanza vota l\'offerta.'
      };
      log('Fase 3: ' + state.round.titolo);
    }

    function submitPacchi(playerId, action) {
      const round = state.round;
      if (round.finished) {
        return fail('La fase è già conclusa.');
      }
      if (round.stage === 'pacchi' && action.type === 'pacco_pick') {
        const actor = currentPlayer();
        if (actor.id !== playerId) {
          return fail('Non è il tuo turno: sceglie ' + actor.name + '.');
        }
        const numero = Number(action.numero);
        const pacco = round.pacchi.find(function (p) {
          return p.numero === numero;
        });
        if (!pacco || pacco.aperto) {
          return failEvent('Il pacco n. ' + numero + ' non è disponibile.', { kind: 'pacco-pick', ok: false, by: playerId });
        }
        pacco.aperto = true;
        const isBonus = pacco.tipo !== 'malus';
        const punti = Math.abs(Number(pacco.punti) || 0);
        const delta = isBonus ? punti : -Math.min(punti, state.players[playerIndex(playerId)].score);
        addScore(playerId, delta);
        round.scelti.push({
          numero: numero,
          titolo: pacco.titolo || null,
          tipo: pacco.tipo || 'bonus',
          punti: punti,
          descrizione: pacco.descrizione || '',
          playerId: playerId,
          delta: delta
        });
        round.picksRemaining--;
        log(actor.name + ' apre il pacco n. ' + numero + ': ' + (pacco.descrizione || '') + ' (' + (delta >= 0 ? '+' : '') + delta + ')');
        state.event = {
          kind: 'pacco-pick',
          ok: true,
          by: playerId,
          numero: numero,
          tipo: pacco.tipo || 'bonus',
          descrizione: pacco.descrizione || '',
          delta: delta
        };
        if (round.picksRemaining <= 0) {
          round.stage = round.offerta ? 'offerta' : 'done';
          round.finished = !round.offerta;
          if (round.offerta) {
            log('Tutti a votare l\'offerta: ' + (round.offerta.titolo || 'Offerta speciale'));
          }
        } else {
          nextPlayer();
        }
        return { ok: true, event: state.event };
      }
      if (round.stage === 'offerta' && action.type === 'offerta_vote') {
        if (round.votes[playerId]) {
          return fail('Hai già votato per questa offerta.');
        }
        const voto = action.voto === 'accetta' ? 'accetta' : 'rifiuta';
        round.votes[playerId] = voto;
        state.event = { kind: 'offerta-vote', ok: true, by: playerId, voto: voto };
        const allVoted = state.players.every(function (p) {
          return Boolean(round.votes[p.id]);
        });
        if (allVoted) {
          resolveOfferta();
        }
        return { ok: true, event: state.event };
      }
      return fail('Azione non riconosciuta.');
    }

    function resolveOfferta() {
      const round = state.round;
      const offerta = round.offerta;
      let accetta = 0;
      let rifiuta = 0;
      state.players.forEach(function (p) {
        if (round.votes[p.id] === 'accetta') {
          accetta++;
        } else {
          rifiuta++;
        }
      });
      const accepted = accetta > rifiuta;
      const effect = accepted ? offerta.accetta : offerta.rifiuta;
      const actor = currentPlayer();
      const details = applyEffect(effect, actor.id);
      round.offerResult = {
        accetta: accetta,
        rifiuta: rifiuta,
        accepted: accepted,
        titolo: offerta.titolo || 'Offerta',
        testo: offerta.testo || '',
        details: details
      };
      round.results.push(round.offerResult);
      round.stage = 'done';
      round.finished = true;
      log(
        'Offerta «' + (offerta.titolo || 'speciale') + '»: ' + (accepted ? 'ACCETTATA' : 'RIFIUTATA') +
          ' (' + accetta + ' sì, ' + rifiuta + ' no).'
      );
      state.event = {
        kind: 'offerta-result',
        ok: true,
        accepted: accepted,
        accetta: accetta,
        rifiuta: rifiuta,
        titolo: offerta.titolo || 'Offerta',
        testo: offerta.testo || '',
        details: details
      };
    }

    /* ------------------------------------------------------------------------
     *  Fase 4 — L'Ultima Ghigliottina
     * ---------------------------------------------------------------------- */

    function setupGhigliottina(entry) {
      const set = entry.set || {};
      const coppie = Array.isArray(set.coppie) ? set.coppie : [];
      const montepremi = Math.max(10, Number(set.montepremi) || 50);
      const pots = {};
      state.players.forEach(function (p) {
        pots[p.id] = montepremi;
      });
      state.round = {
        phase: 'ghigliottina',
        packId: entry.packId,
        packName: entry.packName,
        titolo: set.titolo || 'Ultima Ghigliottina',
        montepremi: montepremi,
        pots: pots,
        coppie: coppie,
        indizi: Array.isArray(set.indizi) ? set.indizi : [],
        soluzione_finale: set.soluzione_finale || '',
        nota: set.nota || '',
        coppiaIndex: 0,
        answers: {},
        finalAnswers: {},
        finalRemaining: scaledSeconds(45),
        finalTimerActive: false,
        lastCoppia: null,
        stage: coppie.length ? 'coppie' : set.soluzione_finale ? 'finale' : 'done',
        finished: !coppie.length && !set.soluzione_finale,
        results: []
      };
      if (state.round.stage === 'finale') {
        state.round.finalTimerActive = true;
      }
      state.event = {
        kind: 'phase-intro',
        phase: 'ghigliottina',
        title: PHASE_TITLES.ghigliottina,
        detail: isSolo()
          ? 'Per ogni coppia scegli Blu o Rosso: se sbagli dimezzi il montepremi. Poi la Parola Finale.'
          : 'Per ogni coppia scegli Blu o Rosso: chi sbaglia dimezza il proprio montepremi. Poi la Parola Finale.'
      };
      log('Fase 4: ' + state.round.titolo);
    }

    function currentCoppia() {
      return state.round.coppie[state.round.coppiaIndex] || null;
    }

    function evaluateCoppia() {
      const round = state.round;
      const coppia = currentCoppia();
      const corretta = coppia ? coppia.corretta : 'blu';
      const words = coppia ? { blu: coppia.blu || '', rosso: coppia.rosso || '' } : { blu: '', rosso: '' };
      const details = [];
      state.players.forEach(function (p) {
        const scelta = round.answers[p.id];
        const giusto = scelta === corretta;
        if (giusto) {
          addScore(p.id, 10);
          details.push({ playerId: p.id, voto: scelta, giusto: true, delta: 10, pot: round.pots[p.id] });
        } else {
          round.pots[p.id] = Math.floor(round.pots[p.id] / 2);
          details.push({ playerId: p.id, voto: scelta || null, giusto: false, delta: 0, pot: round.pots[p.id] });
        }
      });
      round.lastCoppia = {
        numero: coppia ? coppia.numero : round.coppiaIndex + 1,
        blu: words.blu,
        rosso: words.rosso,
        corretta: corretta,
        details: details
      };
      round.results.push(round.lastCoppia);
      const vincenti = details.filter(function (d) { return d.giusto; }).map(function (d) { return d.playerId; });
      log(
        'Coppia ' + round.lastCoppia.numero + ': ' + (corretta === 'blu' ? words.blu : words.rosso) +
          (vincenti.length ? ' — ' + names(vincenti) + ' indovinano (+10).' : ' — nessuno indovina.')
      );
      round.stage = 'reveal';
      round.answers = {};
      state.event = { kind: 'ghigliottina-reveal', ok: true, coppia: round.lastCoppia };
    }

    function finishFinale() {
      const round = state.round;
      const target = normalize(round.soluzione_finale);
      const details = [];
      state.players.forEach(function (p) {
        const given = normalize(round.finalAnswers[p.id] || '');
        const giusto = Boolean(given) && given === target;
        const premio = giusto ? round.pots[p.id] : 0;
        if (premio) {
          addScore(p.id, premio);
        }
        details.push({ playerId: p.id, testo: round.finalAnswers[p.id] || '', giusto: giusto, delta: premio, pot: round.pots[p.id] });
      });
      round.finalTimerActive = false;
      round.stage = 'done';
      round.finished = true;
      round.finalResult = { soluzione: round.soluzione_finale, nota: round.nota, details: details };
      log('Parola finale: «' + round.soluzione_finale + '».');
      state.event = { kind: 'ghigliottina-finale', ok: true, result: round.finalResult };
    }

    function submitGhigliottina(playerId, action) {
      const round = state.round;
      if (round.finished) {
        return fail('La fase è già conclusa.');
      }
      if (round.stage === 'coppie' && action.type === 'ghigliottina_answer') {
        if (round.answers[playerId]) {
          return fail('Hai già risposto a questa coppia.');
        }
        const scelta = action.scelta === 'rosso' ? 'rosso' : 'blu';
        round.answers[playerId] = scelta;
        state.event = { kind: 'ghigliottina-vote', ok: true, by: playerId, scelta: scelta };
        const all = state.players.every(function (p) {
          return Boolean(round.answers[p.id]);
        });
        if (all) {
          evaluateCoppia();
        }
        return { ok: true, event: state.event };
      }
      if (round.stage === 'finale' && action.type === 'ghigliottina_finale') {
        if (typeof round.finalAnswers[playerId] === 'string' && round.finalAnswers[playerId].trim() !== '') {
          return fail('Hai già inviato la Parola Finale.');
        }
        round.finalAnswers[playerId] = String(action.testo || '').slice(0, 80);
        state.event = { kind: 'ghigliottina-finale-vote', ok: true, by: playerId };
        const all = state.players.every(function (p) {
          return typeof round.finalAnswers[p.id] === 'string' && round.finalAnswers[p.id].trim() !== '';
        });
        if (all) {
          finishFinale();
        }
        return { ok: true, event: state.event };
      }
      return fail('Azione non riconosciuta.');
    }

    function advanceGhigliottina() {
      const round = state.round;
      if (round.stage !== 'reveal') {
        return false;
      }
      round.coppiaIndex++;
      if (round.coppiaIndex >= round.coppie.length) {
        if (round.soluzione_finale) {
          round.stage = 'finale';
          round.finalTimerActive = true;
          round.finalRemaining = scaledSeconds(45);
          round.answers = {};
          state.event = {
            kind: 'ghigliottina-finale-start',
            ok: true,
            indizi: round.indizi,
            remaining: round.finalRemaining
          };
          log('Via alla Parola Finale: ' + round.finalRemaining + ' secondi!');
        } else {
          round.stage = 'done';
          round.finished = true;
        }
        return true;
      }
      round.stage = 'coppie';
      round.answers = {};
      state.event = { kind: 'ghigliottina-coppia', ok: true, coppia: currentCoppia() };
      return true;
    }

    function tickGhigliottina(seconds) {
      const round = state.round;
      if (round.stage !== 'finale' || !round.finalTimerActive) {
        return false;
      }
      round.finalRemaining = Math.max(0, round.finalRemaining - seconds);
      if (round.finalRemaining <= 0) {
        finishFinale();
      }
      return true;
    }

    /* ------------------------------------------------------------------------
     *  Fase 5 — Il Giradischi d'Oro
     * ---------------------------------------------------------------------- */

    function referenceYearFor(round, domanda) {
      const anno = Number(domanda.anno) || 0;
      const domande = round.domande;
      const years = state.timeline.map(function (t) { return Number(t.anno); }).filter(Boolean);
      for (let i = 0; i < years.length; i++) {
        if (years[i] !== anno) {
          return years[i];
        }
      }
      for (let j = 0; j < domande.length; j++) {
        const y = Number(domande[j].anno) || 0;
        if (y && y !== anno) {
          return y;
        }
      }
      return anno > 1980 ? anno - 10 : anno + 10;
    }

    function setupMusica(entry) {
      const set = entry.set || {};
      const domande = Array.isArray(set.domande) ? set.domande : [];
      state.round = {
        phase: 'musica',
        packId: entry.packId,
        packName: entry.packName,
        titolo: set.titolo || "Il Giradischi d'Oro",
        decennio: set.decennio || '',
        durata_turno: scaledSeconds(Number(set.durata_turno) || 30),
        punti: {
          base: Number(set.punti && set.punti.base) || 10,
          bonus_tempo: Number(set.punti && set.punti.bonus_tempo) || 5
        },
        domande: domande,
        qIndex: 0,
        answers: {},
        firstCorrect: null,
        referenceYear: null,
        questionStartedAt: Date.now(),
        remaining: scaledSeconds(Number(set.durata_turno) || 30),
        stage: domande.length ? 'playing' : 'done',
        reveal: null,
        finished: domande.length === 0
      };
      if (domande.length) {
        const prima = domande[0];
        prepareMusicaQuestion();
        state.event = {
          kind: 'phase-intro',
          phase: 'musica',
          title: PHASE_TITLES.musica,
          detail: prima && prima.tipo === 'riconosci'
            ? (isSolo()
                ? 'Riconosci il personaggio: leggi l\'indizio sulla TV e rispondi dal telefono con il pulsante colorato giusto. Rispondi in fretta per il bonus.'
                : 'Riconosci il personaggio: leggi l\'indizio sulla TV e rispondi dal telefono con il pulsante colorato giusto. Chi arriva prima prende il bonus.')
            : (isSolo()
                ? 'Ascolta il brano: rispondi dal telefono con il pulsante colorato giusto. Rispondi in fretta per il bonus.'
                : 'Ascolta il brano: rispondi dal telefono con il pulsante colorato giusto. Chi arriva prima prende il bonus.')
        };
      } else {
        state.event = { kind: 'phase-intro', phase: 'musica', title: PHASE_TITLES.musica, detail: 'Nessun brano disponibile.' };
      }
      log('Fase 5: ' + state.round.titolo + (state.round.decennio ? ' (' + state.round.decennio + ')' : ''));
    }

    function currentDomanda() {
      return state.round.domande[state.round.qIndex] || null;
    }

    function prepareMusicaQuestion() {
      const round = state.round;
      const domanda = currentDomanda();
      round.answers = {};
      round.firstCorrect = null;
      round.reveal = null;
      round.questionStartedAt = Date.now();
      round.pausedMsBase = state.pausedMs;
      round.remaining = round.durata_turno;
      round.stage = 'playing';
      if (domanda && domanda.tipo === 'linea_tempo') {
        round.referenceYear = referenceYearFor(round, domanda);
      } else {
        round.referenceYear = null;
      }
    }

    function musicaCorrectChoice(domanda) {
      if (domanda.tipo === 'linea_tempo') {
        const anno = Number(domanda.anno) || 0;
        const ref = state.round.referenceYear;
        if (!ref || !anno) {
          return 'dopo';
        }
        return anno < ref ? 'prima' : 'dopo';
      }
      return Number(domanda.corretta) || 0;
    }

    function evaluateMusica() {
      const round = state.round;
      const domanda = currentDomanda();
      if (!domanda) {
        return;
      }
      const correct = musicaCorrectChoice(domanda);
      const base = round.punti.base;
      const bonus = round.punti.bonus_tempo;
      const details = [];
      state.players.forEach(function (p) {
        const given = round.answers[p.id];
        const giusto = given !== undefined && String(given) === String(correct);
        let delta = 0;
        if (giusto) {
          delta = base;
          if (round.firstCorrect === p.id && round.timely) {
            delta += bonus;
          }
          addScore(p.id, delta);
        }
        details.push({ playerId: p.id, given: given === undefined ? null : given, giusto: giusto, delta: delta });
      });
      if (domanda.tipo === 'linea_tempo' && domanda.anno) {
        state.timeline.push({ anno: Number(domanda.anno), titolo: domanda.titolo || 'Brano', artista: domanda.artista || '' });
        state.timeline.sort(function (a, b) {
          return a.anno - b.anno;
        });
      }
      round.reveal = {
        tipo: domanda.tipo,
        modalita: domanda.modalita || null,
        categoria: domanda.categoria || '',
        soggetto: domanda.soggetto || domanda.titolo || '',
        indizio: domanda.indizio || '',
        spiegazione: domanda.spiegazione || '',
        corretta: correct,
        titolo: domanda.titolo || '',
        artista: domanda.artista || '',
        anno: domanda.anno || null,
        opzioni: domanda.opzioni || [],
        referenceYear: round.referenceYear,
        firstCorrect: round.firstCorrect,
        details: details
      };
      round.stage = 'reveal';
      log(
        (domanda.tipo === 'riconosci'
          ? 'Riconosci «' + (domanda.soggetto || '?') + '» (' + (domanda.categoria || 'personaggio') + ').'
          : 'Brano «' + (domanda.titolo || '?') + '» — ' + (domanda.artista || '?') + ' (' + (domanda.anno || '?') + ').') +
          (round.firstCorrect ? ' Prima risposta giusta: ' + names([round.firstCorrect]) + ' (+' + (base + (round.timely ? bonus : 0)) + ').' : ' Nessuna risposta giusta.')
      );
      state.event = { kind: 'musica-reveal', ok: true, reveal: round.reveal };
    }

    function submitMusica(playerId, action) {
      const round = state.round;
      if (round.finished) {
        return fail('La fase è già conclusa.');
      }
      const domanda = currentDomanda();
      if (!domanda) {
        return fail('Nessun brano in corso.');
      }
      if (round.stage !== 'playing') {
        return fail('Risposte chiuse per questo brano.');
      }
      if (action.type !== 'musica_answer') {
        return fail('Azione non riconosciuta.');
      }
      if (round.answers[playerId] !== undefined) {
        return fail('Hai già risposto a questo brano.');
      }
      let value;
      if (domanda.tipo === 'linea_tempo') {
        value = action.scelta === 'prima' || action.scelta === 'dopo' ? action.scelta : null;
        if (!value) {
          return fail('Scegli Prima o Dopo.');
        }
      } else {
        value = Number(action.scelta);
        if (!Number.isInteger(value) || value < 0 || value > 3) {
          return fail('Scegli una delle quattro risposte.');
        }
      }
      round.answers[playerId] = value;
      const correct = musicaCorrectChoice(domanda);
      const giusto = String(value) === String(correct);
      const pausedDelta = state.pausedMs - (Number(round.pausedMsBase) || 0) + (state.paused ? Date.now() - state.pauseStartedAt : 0);
      const elapsed = Math.max(0, Date.now() - round.questionStartedAt - pausedDelta) / 1000;
      if (giusto && round.firstCorrect === null) {
        round.firstCorrect = playerId;
        round.timely = elapsed <= round.durata_turno / 2;
      }
      state.event = {
        kind: 'musica-answer',
        ok: true,
        by: playerId,
        giusto: giusto,
        first: round.firstCorrect === playerId
      };
      if (round.firstCorrect !== null && domanda.tipo !== 'linea_tempo') {
        evaluateMusica();
        return { ok: true, event: state.event };
      }
      const all = state.players.every(function (p) {
        return round.answers[p.id] !== undefined;
      });
      if (all) {
        evaluateMusica();
      }
      return { ok: true, event: state.event };
    }

    function tickMusica(seconds) {
      const round = state.round;
      if (round.finished || round.stage !== 'playing') {
        return false;
      }
      round.remaining = Math.max(0, round.remaining - seconds);
      if (round.remaining <= 0) {
        evaluateMusica();
      }
      return true;
    }

    function advanceMusica() {
      const round = state.round;
      if (round.stage !== 'reveal') {
        return false;
      }
      round.qIndex++;
      if (round.qIndex >= round.domande.length) {
        round.stage = 'done';
        round.finished = true;
        round.reveal = null;
        state.event = { kind: 'musica-done', ok: true };
        log("Il Giradischi d'Oro è concluso.");
        return true;
      }
      prepareMusicaQuestion();
      state.event = { kind: 'musica-next', ok: true, qIndex: round.qIndex };
      return true;
    }

    /* ------------------------------------------------------------------------
     *  Avanzamento fasi
     * ---------------------------------------------------------------------- */

    function startPhase(index) {
      state.phaseIndex = index;
      if (index >= state.phases.length) {
        state.phase = 'ending';
        state.round = null;
        state.finished = true;
        const ranking = state.players.slice().sort(function (a, b) {
          return b.score - a.score;
        });
        state.event = {
          kind: 'ending',
          ok: true,
          ranking: ranking.map(function (p) {
            return { id: p.id, name: p.name, score: p.score };
          })
        };
        log('Fine della partita!');
        return;
      }
      const entry = state.phases[index];
      state.phase = entry.phase;
      state.turnIndex = isSolo() ? 0 : index % state.players.length;
      state.event = null;
      if (entry.phase === 'ruota') {
        setupRuota(entry.sets[0]);
      } else if (entry.phase === 'catena') {
        setupCatena(entry.sets[0]);
      } else if (entry.phase === 'pacchi') {
        setupPacchi(entry.sets[0]);
      } else if (entry.phase === 'ghigliottina') {
        setupGhigliottina(entry.sets[0]);
      } else if (entry.phase === 'musica') {
        setupMusica(entry.sets[0]);
      }
    }

    function nextPhase() {
      const round = state.round;
      if (round && !round.finished) {
        return null;
      }
      startPhase(state.phaseIndex + 1);
      return publicState();
    }

    function currentRoundFinished() {
      if (state.phase === 'ending') {
        return true;
      }
      return Boolean(state.round && state.round.finished);
    }

    /* ------------------------------------------------------------------------
     *  Stato pubblico e privato
     * ---------------------------------------------------------------------- */

    function publicRound() {
      const round = state.round;
      if (!round) {
        return null;
      }
      const copy = {};
      Object.keys(round).forEach(function (key) {
        copy[key] = round[key];
      });
      if (round.phase === 'ruota') {
        copy.mask = maskFrase(round);
        delete copy.guessed;
        delete copy.soluzione;
        copy.soluzione = round.finished ? round.soluzione : null;
      }
      if (round.phase === 'catena') {
        copy.passi = round.passi.map(function (passo, index) {
          return {
            categoria: passo.categoria || '',
            indizio: passo.indizio || '',
            vietate: Array.isArray(passo.vietate) ? passo.vietate : [],
            parola: round.finished || index < round.stepIndex ? passo.parola : null
          };
        });
      }
      if (round.phase === 'ghigliottina') {
        copy.coppie = round.coppie.map(function (coppia, index) {
          return index < round.coppiaIndex + (round.stage === 'coppie' ? 0 : 1) || round.finished
            ? coppia
            : { numero: coppia.numero, blu: coppia.blu, rosso: coppia.rosso };
        });
        delete copy.finalAnswers;
        /* La soluzione resta segreta finché la finale non è conclusa. */
        copy.soluzione_finale = round.finished ? round.soluzione_finale : null;
      }
      if (round.phase === 'musica') {
        const domanda = currentDomanda();
        copy.current = domanda ? Object.assign({}, domanda) : null;
        if (copy.current) {
          delete copy.current.corretta;
        }
        copy.remaining = round.remaining;
      }
      return copy;
    }

    function publicState() {
      return {
        id: state.seed,
        phase: state.phase,
        phaseIndex: state.phaseIndex,
        totalPhases: state.phases.length,
        phases: state.phases.map(function (entry) {
          return { phase: entry.phase, title: PHASE_TITLES[entry.phase] || entry.phase };
        }),
        phaseTitle: PHASE_TITLES[state.phase] || (state.phase === 'lobby' ? 'Sala d\'attesa' : 'Premiazione'),
        players: state.players.map(function (p) {
          return { id: p.id, name: p.name, score: p.score };
        }),
        solo: isSolo(),
        playerCount: state.players.length,
        turnPlayerId: state.round && state.phase !== 'ending' && state.phase !== 'lobby' ? currentPlayer().id : null,
        round: publicRound(),
        event: state.event,
        log: state.log.slice(),
        timeline: state.timeline.slice(),
        finished: state.finished,
        paused: Boolean(state.paused)
      };
    }

    function getPrivateState(playerId) {
      const base = { playerId: playerId };
      const round = state.round;
      if (!round) {
        return base;
      }
      if (round.phase === 'catena' && !round.finished) {
        const actor = currentPlayer();
        const passo = currentPasso();
        if (isSolo()) {
          /* Giocatore singolo: nessun suggeritore. Il telefono mostra
           * l'indizio pubblico (non la parola segreta) e il giocatore
           * indovina. */
          base.isSuggeritore = true;
          base.solo = true;
          base.passo = {
            numero: round.stepIndex + 1,
            totale: round.passi.length,
            categoria: (passo && passo.categoria) || '',
            indizio: (passo && passo.indizio) || '',
            parola: null
          };
        } else {
          base.isSuggeritore = actor.id === playerId;
          base.passo = {
            numero: round.stepIndex + 1,
            totale: round.passi.length,
            categoria: (passo && passo.categoria) || '',
            parola: actor.id === playerId && passo ? passo.parola : null
          };
        }
      }
      /* L'Ultima Ghigliottina: ogni giocatore riceve solo la PROPRIA parola
       * finale già inviata (lo stato pubblico non contiene finalAnswers). */
      if (round.phase === 'ghigliottina' && round.stage === 'finale' && !round.finished && round.finalAnswers) {
        const mine = round.finalAnswers[playerId];
        if (typeof mine === 'string') {
          base.finalAnswer = mine;
        }
      }
      return base;
    }

    /* ------------------------------------------------------------------------
     *  API pubblica del motore
     * ---------------------------------------------------------------------- */

    function submit(playerId, action) {
      if (!action || typeof action !== 'object') {
        return fail('Azione non valida.');
      }
      if (playerIndex(playerId) === -1) {
        return fail('Giocatore non riconosciuto.');
      }
      if (state.phase === 'ending' || state.finished) {
        return fail('La partita non è in corso.');
      }
      if (state.paused) {
        return fail('La partita è in pausa. Riprendi dalla TV.');
      }
      const round = state.round;
      if (!round || round.finished) {
        return fail('La fase è già conclusa.');
      }
      if (round.phase === 'ruota') {
        return submitRuota(playerId, action);
      }
      if (round.phase === 'catena') {
        return submitCatena(playerId, action);
      }
      if (round.phase === 'pacchi') {
        return submitPacchi(playerId, action);
      }
      if (round.phase === 'ghigliottina') {
        return submitGhigliottina(playerId, action);
      }
      if (round.phase === 'musica') {
        return submitMusica(playerId, action);
      }
      return fail('Fase sconosciuta.');
    }

    function tick(seconds) {
      const round = state.round;
      if (!round || round.finished || state.paused) {
        return false;
      }
      const step = Number(seconds) > 0 ? Number(seconds) : 1;
      if (round.phase === 'catena') {
        return tickCatena(step);
      }
      if (round.phase === 'ghigliottina') {
        return tickGhigliottina(step);
      }
      if (round.phase === 'musica') {
        return tickMusica(step);
      }
      return false;
    }

    function advance() {
      const round = state.round;
      if (!round) {
        return false;
      }
      if (round.phase === 'ghigliottina') {
        return advanceGhigliottina();
      }
      if (round.phase === 'musica') {
        return advanceMusica();
      }
      return false;
    }

    /* Pausa: ferma i timer della partita finché non si riprende. */
    function setPaused(paused) {
      if (state.phase === 'ending' || state.finished) {
        return false;
      }
      const next = Boolean(paused);
      if (next === state.paused) {
        return state.paused;
      }
      if (next) {
        state.pauseStartedAt = Date.now();
        state.paused = true;
      } else {
        if (state.pauseStartedAt) {
          state.pausedMs += Date.now() - state.pauseStartedAt;
        }
        state.pauseStartedAt = null;
        state.paused = false;
      }
      return state.paused;
    }

    function isPaused() {
      return Boolean(state.paused);
    }

    /* Timer regolabile: aggiunge o toglie secondi al timer attivo della fase. */
    function adjustTime(seconds) {
      const delta = Number(seconds);
      if (!Number.isFinite(delta) || delta === 0) {
        return { ok: false, error: 'Secondi non validi.' };
      }
      const round = state.round;
      if (!round || round.finished || state.phase === 'ending' || state.finished) {
        return { ok: false, error: 'La partita non è in corso.' };
      }
      const clamp = function (value) {
        return Math.max(5, Math.min(600, value));
      };
      if (round.phase === 'catena' && round.running && !round.finished) {
        round.remaining = clamp(round.remaining + delta);
        return { ok: true, remaining: round.remaining };
      }
      if (round.phase === 'ghigliottina' && round.stage === 'finale' && round.finalTimerActive && !round.finished) {
        round.finalRemaining = clamp(round.finalRemaining + delta);
        return { ok: true, remaining: round.finalRemaining };
      }
      if (round.phase === 'musica' && round.stage === 'playing' && !round.finished) {
        round.remaining = clamp(round.remaining + delta);
        return { ok: true, remaining: round.remaining };
      }
      return { ok: false, error: 'In questa fase non c\'è un timer attivo.' };
    }

    function addLatePlayer(name) {
      const id = 'p' + (state.players.length + 1) + '-' + Math.floor(rng() * 1000);
      const player = { id: id, name: String(name || 'Ospite').slice(0, 20), score: 0 };
      state.players.push(player);
      if (state.round && state.round.phase === 'ghigliottina' && state.round.pots) {
        state.round.pots[id] = state.round.montepremi;
      }
      return player;
    }

    /* La partita parte subito dalla prima fase; la sala d'attesa è gestita dall'app. */
    if (!restoreSource) {
      startPhase(0);
    }

    /* Copia completa dello stato per salvare la partita e riprenderla dopo un
     * ricaricamento della pagina (solo dati JSON, nessuna funzione). */
    function serialize() {
      return JSON.parse(JSON.stringify(state));
    }

    return {
      get seed() {
        return state.seed;
      },
      get phase() {
        return state.phase;
      },
      get players() {
        return state.players.map(function (p) {
          return { id: p.id, name: p.name, score: p.score };
        });
      },
      getPublicState: publicState,
      getPrivateState: getPrivateState,
      submit: submit,
      tick: tick,
      advance: advance,
      nextPhase: nextPhase,
      isFinished: currentRoundFinished,
      setPaused: setPaused,
      isPaused: isPaused,
      adjustTime: adjustTime,
      addLatePlayer: addLatePlayer,
      serialize: serialize,
      phaseTitles: PHASE_TITLES
    };
  }

  function restoreGame(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
      throw new Error('Salvataggio della partita non valido.');
    }
    return createGame({ restore: snapshot });
  }

  return {
    createGame: createGame,
    restoreGame: restoreGame,
    PHASE_ORDER: PHASE_ORDER,
    PHASE_TITLES: PHASE_TITLES,
    normalize: normalize
  };
});
