/* ============================================================================
 *  CATENA D'ORO: TV Party Edition — js/neura.js
 *  ---------------------------------------------------------------------------
 *  NEURA — conduttrice virtuale OPZIONALE (spenta di default).
 *
 *  Cosa fa:
 *   - Legge lo stato pubblico della partita e scrive una battuta adatta al
 *     momento (presentazione fase, lettera trovata, pacco aperto, risposta
 *     giusta, premiazione...). Le battute sono scritte a mano in questo file:
 *     nessun servizio esterno, nessuna intelligenza artificiale online,
 *     nessun dato inviato, funziona in modalita aereo.
 *   - Se il browser lo permette, pronuncia la battuta con la sintesi vocale
 *     integrata (Web Speech API, voce italiana se disponibile). In caso
 *     contrario resta la didascalia sulla TV.
 *   - Non tocca le regole del gioco: ascolta solo lo stato del motore.
 *
 *  Attivazione: interruttore «Neura» nella barra in alto, salvato in
 *  localStorage (chiave catena-doro-neura). Evento: catena:neura-changed.
 *  Licenza: MIT (vedi LICENSE)
 * ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'catena-doro-neura';
  const settings = { enabled: false, voice: true };
  let lastKey = null;
  let lastText = '';
  let initialized = false;

  /* --------------------------------------------------------------------------
   *  Preferenze
   * ------------------------------------------------------------------------ */

  function loadSettings() {
    try {
      const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        settings.enabled = Boolean(parsed && parsed.enabled);
        settings.voice = parsed && parsed.voice === false ? false : true;
      }
    } catch (error) {
      /* ignora: si resta sui valori predefiniti (Neura spenta) */
    }
  }

  function saveSettings() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      }
    } catch (error) {
      /* ignora */
    }
  }

  function emit() {
    try {
      if (global.document && global.document.dispatchEvent && typeof global.CustomEvent === 'function') {
        global.document.dispatchEvent(new global.CustomEvent('catena:neura-changed', { detail: getState() }));
      }
    } catch (error) {
      /* ignora */
    }
  }

  function getState() {
    return {
      enabled: settings.enabled,
      voice: settings.voice,
      voiceSupported: voiceSupported(),
      lastText: lastText
    };
  }

  function setEnabled(value) {
    settings.enabled = Boolean(value);
    saveSettings();
    if (!settings.enabled) {
      stopSpeaking();
      lastKey = null;
    }
    emit();
    return getState();
  }

  function toggle() {
    return setEnabled(!settings.enabled);
  }

  function init() {
    if (initialized) {
      return getState();
    }
    initialized = true;
    loadSettings();
    return getState();
  }

  /* --------------------------------------------------------------------------
   *  Voce (Web Speech API, se disponibile)
   * ------------------------------------------------------------------------ */

  function voiceSupported() {
    return Boolean(global.speechSynthesis && typeof global.SpeechSynthesisUtterance === 'function');
  }

  function pickItalianVoice() {
    if (!voiceSupported()) {
      return null;
    }
    try {
      const voices = global.speechSynthesis.getVoices() || [];
      let italian = voices.find(function (v) {
        return /^it(-|_)?/i.test(v.lang || '');
      });
      if (!italian) {
        italian = voices.find(function (v) {
          return /ital/i.test(v.name || '');
        });
      }
      return italian || null;
    } catch (error) {
      return null;
    }
  }

  function stopSpeaking() {
    if (!voiceSupported()) {
      return;
    }
    try {
      global.speechSynthesis.cancel();
    } catch (error) {
      /* ignora */
    }
  }

  function speak(text) {
    if (!settings.enabled || !settings.voice || !text || !voiceSupported()) {
      return false;
    }
    try {
      const synth = global.speechSynthesis;
      synth.cancel();
      const utterance = new global.SpeechSynthesisUtterance(text);
      utterance.lang = 'it-IT';
      utterance.rate = 1.02;
      utterance.pitch = 1.06;
      const voice = pickItalianVoice();
      if (voice) {
        utterance.voice = voice;
      }
      synth.speak(utterance);
      return true;
    } catch (error) {
      return false;
    }
  }

  /* --------------------------------------------------------------------------
   *  Battute di Neura
   * ------------------------------------------------------------------------ */

  const LINES = {
    'phase-intro:ruota': [
      'Apriamo le danze con La Ruota degli Indizi! A turno scegliete una consonante: più ne trovate, più punti portate a casa.',
      'Prima fase: La Ruota degli Indizi. Ricordate: le consonanti fanno guadagnare, le vocali costano. Scegliete con saggezza!'
    ],
    'phase-intro:catena': [
      "Ora tocca all'Intesa a Catena! Il suggeritore vede la parola sul telefono e deve farla indovinare senza usare le parole vietate.",
      "Attenzione, si comincia con L'Intesa a Catena: sessanta secondi per far indovinare la parola segreta. Vietato dire le parole rosse!"
    ],
    'phase-intro:pacchi': [
      "Ecco I Pacchi Imprevisto! Aprite con coraggio: dentro può esserci una sorpresa o una piccola stangata.",
      'Arrivano I Pacchi Imprevisto. Tre pacchi a testa, poi tutti a votare la grande offerta!'
    ],
    'phase-intro:ghigliottina': [
      "Siamo all'Ultima Ghigliottina! Blu o Rosso: chi sbaglia dimezza il proprio montepremi. E alla fine, la Parola Finale.",
      "L'Ultima Ghigliottina: cinque coppie, una sola scelta giusta. Non abbiate fretta, ma non fidatevi troppo degli altri!"
    ],
    'phase-intro:musica': [
      "Alza il volume: è il momento del Giradischi d'Oro! Ascoltate la melodia e premete il pulsante giusto il prima possibile.",
      "Ultima fase, si balla con Il Giradischi d'Oro! Musica, quattro pulsanti colorati e tanta memoria. Pronti?"
    ],
    'lobby': [
      "Benvenuti al tavolo! Io sono Neura, la vostra conduttrice. Collegate i telefoni e prepariamoci a giocare!",
      "Cari giocatori, benvenuti a Catena d'Oro! Io sono Neura. Scegliete i vostri nomi e iniziamo questa serata."
    ],
    'ruota-letter:ok': [
      'Ottimo colpo! La lettera «{letter}» è nella frase: {name} guadagna {delta} punti.',
      'Che fiuto, {name}! Trovata la «{letter}». Continuiamo così.'
    ],
    'ruota-letter:ko': [
      'Peccato, la «{letter}» non c\'è. Il turno passa a {next}.',
      'Acqua! La «{letter}» non è nella frase: tocca a {next}, coraggio!'
    ],
    'ruota-solved': [
      "Frase risolta: «{solution}»! Complimenti {name}, che occhio!",
      "Bravissimo {name}! «{solution}» era la soluzione giusta. Che intuito!"
    ],
    'ruota-wrong-solve': [
      'Soluzione sbagliata! Capita, ma il turno passa a {next}.',
      "Mmm, non è quella. Il turno va a {next}: ripensa con calma."
    ],
    'catena-esito:ok': [
      "{name} la fa indovinare! «{word}» vale dieci punti. Grande intesa!",
      'Dieci punti per {name}! La parola «{word}» è indovinata. Continuate così.'
    ],
    'catena-esito:ko': [
      "{name} passa alla parola successiva. Niente fretta, si recupera!",
      'Passa e si continua: prossima parola per {name}.'
    ],
    'catena-timeout': [
      "Tempo scaduto per {name}! La parola restava segreta, passiamo oltre.",
      'Cinquanta... e sessanta! Tempo scaduto: la prossima parola è di {name}.'
    ],
    'pacco-pick:ok': [
      "{name} apre il pacco numero {numero}: {delta} punti! Che sorpresa!",
      'Pacco {numero} aperto da {name}: {delta} punti. La fortuna sorride o fa i capricci!'
    ],
    'pacco-pick:ko': [
      "{name} ha aperto il pacco numero {numero}: {delta} punti. Ahi!",
      'Pacco {numero} per {name}: {delta} punti. Succede, si rifà!'
    ],
    'offerta-result:ok': [
      "Offerta «{offer}» {esito}! La maggioranza ha parlato.",
      'La stanza ha scelto: offerta «{offer}» {esito}.'
    ],
    'ghigliottina-reveal:ok': [
      "La risposta giusta era {colore}! Chi ha sbagliato dimezza il montepremi, gli altri fanno festa.",
      'Ecco la verità: era {colore}. Vediamo chi ha colpito nel segno!'
    ],
    'ghigliottina-finale-start:ok': [
      'Parola Finale! Avete quarantacinque secondi: scrivete la vostra risposta sul telefono, in segreto.',
      "Via alla Parola Finale! Guardate i cinque indizi e affidatevi all'intuito."
    ],
    'ghigliottina-finale:ok': [
      "La Parola Finale era «{final}»! Complimenti a chi l'ha trovata.",
      "Ed ecco la soluzione: «{final}». Che sfida!"
    ],
    'musica-reveal:ok': [
      "Era «{title}» di {artist}, anno {year}. Chi ha indovinato sorride!",
      "Brano rivelato: «{title}» di {artist} ({year}). Che bella scoperta!"
    ],
    'musica-reveal:ko': [
      "Era «{title}» di {artist}, anno {year}. Nessuno ha indovinato: avanti con il prossimo!",
      "Brano rivelato: «{title}» di {artist} ({year}). La prossima è vostra!"
    ],
    'riconosci-reveal:ok': [
      "Era «{title}» ({categoria}). Chi ha indovinato sorride!",
      "Scheda svelata: «{title}» ({categoria}). Bel colpo!"
    ],
    'riconosci-reveal:ko': [
      "Era «{title}» ({categoria}). Nessuno ha indovinato: avanti con la prossima scheda!",
      "Risposta svelata: «{title}» ({categoria}). La prossima è vostra!"
    ],
    'musica-answer:ok': [
      "{name} risponde per primo: melodia azzeccata!",
      "Colpo di fulmine per {name}: risposta giusta in un lampo!"
    ],
    'musica-answer:ko': [
      "{name} ci prova, ma non è quella. Si continua!",
      "Risposta sbagliata per {name}: niente panico, si gioca ancora."
    ],
    'ending': [
      'Partita finita! E vince {name} con {score} punti. Applausi e complimenti a tutti!',
      "Che serata! Il trono di Catena d'Oro va a {name} con {score} punti. Complimenti!"
    ],
    'round-finished:ruota': [
      'La Ruota degli Indizi è conclusa. Guardate la classifica e prepariamoci alla prossima fase!'
    ],
    'round-finished:catena': [
      "L'Intesa a Catena è conclusa! Spero abbiate capito tutti, altrimenti peggio per voi!",
      "Fine dell'Intesa a Catena: parole indovinate e qualcuna... rimasta segreta. Avanti!"
    ],
    'round-finished:pacchi': [
      'I Pacchi sono chiusi! Guai a chi ha scelto quello sbagliato.',
      'Pacchi terminati: contiamo i punti e passiamo alla Ghigliottina!'
    ],
    'round-finished:ghigliottina': [
      "L'Ultima Ghigliottina è conclusa. Il montepremi ha parlato!",
      'Fine della Ghigliottina: chi ha osato ha vinto, chi ha tentato... ha dimezzato.'
    ],
    'round-finished:musica': [
      'Il Giradischi d\'Oro si ferma qui. La musica finisce, i punti restano!'
    ],
    'idle:ruota': [
      "{name}, a te! Scegli una consonante dal telefono: una lettera alla volta.",
      "Turno di {name}: che lettera vuoi provare? Le vocali costano, pensaci bene."
    ],
    'idle:catena': [
      "{name} sta suggerendo! Ascoltate bene e ricordate le parole vietate.",
      "Forza {name}, hai {time} secondi per far indovinare la parola!"
    ],
    'idle:pacchi': [
      '{name}, apri un pacco: quale numero scegli?',
      "Tocca a {name}: un pacco si apre, un destino si decide."
    ],
    'idle:ghigliottina': [
      'Coppia {num}: Blu o Rosso? Rispondete tutti dal telefono.',
      'Nuova coppia! Scegliete Blu o Rosso e attenti al montepremi.'
    ],
    'idle:ghigliottina-finale': [
      'La Parola Finale è ancora da trovare: {time} secondi!',
      'Su, correte con la Parola Finale: il tempo scorre!'
    ],
    'idle:musica': [
      'Brano {num} di {total}: ascoltate e premete il pulsante giusto!',
      'Che melodia! Chi la riconosce? Rispondete dal telefono.'
    ]
  };

  const COLORS = { blu: 'BLU', rosso: 'ROSSO' };

  function hashKey(key) {
    let h = 0;
    for (let i = 0; i < key.length; i++) {
      h = (h * 31 + key.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function pick(lines, key) {
    if (!Array.isArray(lines) || !lines.length) {
      return '';
    }
    return lines[hashKey(key) % lines.length];
  }

  function fill(template, tokens) {
    return String(template || '').replace(/\{(\w+)\}/g, function (match, name) {
      return tokens[name] !== undefined && tokens[name] !== null ? String(tokens[name]) : match;
    });
  }

  function nameOf(players, id) {
    const found = (players || []).find(function (p) {
      return p.id === id;
    });
    return found ? found.name : 'giocatore';
  }

  function signed(n) {
    const value = Number(n) || 0;
    return (value >= 0 ? '+' : '') + value;
  }

  /**
   * Calcola la battuta di Neura per lo stato attuale.
   * Ritorna null se non c'è nulla di nuovo da dire (stessa scena di prima).
   * Ritorna { key, text } quando c'è una nuova battuta.
   * Non ha effetti collaterali: non parla e non scrive (vedi say()).
   */
  function lineFor(state) {
    if (!state) {
      return null;
    }
    const ev = state.event || {};
    const round = state.round || null;
    const players = state.players || [];
    const phase = state.phase || 'lobby';
    if (phase === 'ending') {
      const sorted = players.slice().sort(function (a, b) {
        return b.score - a.score;
      });
      const top = sorted.length ? sorted[0] : { name: '—', score: 0 };
      const key = 'ending|' + players.map(function (p) { return p.id + ':' + p.score; }).join(',');
      const text = fill(pick(LINES.ending, key), { name: top.name, score: top.score });
      return finishLine(key, text);
    }

    const tokens = {
      name: nameOf(players, ev.by || state.turnPlayerId),
      next: nameOf(players, ev.nextPlayerId),
      letter: ev.letter || '',
      delta: signed(ev.delta),
      solution: round && round.soluzione ? round.soluzione : '',
      word: ev.parola || '',
      numero: ev.numero || '',
      offer: ev.titolo || '',
      esito: ev.accepted ? 'accettata' : 'rifiutata',
      colore: ev.coppia && ev.coppia.corretta ? COLORS[ev.coppia.corretta] || ev.coppia.corretta : '',
      final: ev.result && ev.result.soluzione ? ev.result.soluzione : '',
      title: ev.reveal && ev.reveal.titolo ? ev.reveal.titolo : '',
      artist: ev.reveal && ev.reveal.artista ? ev.reveal.artista : '',
      categoria: ev.reveal && ev.reveal.categoria ? ev.reveal.categoria : '',
      year: ev.reveal && ev.reveal.anno ? ev.reveal.anno : '',
      time: round ? (round.remaining !== undefined ? round.remaining : round.finalRemaining !== undefined ? round.finalRemaining : '') : '',
      num: round && round.coppiaIndex !== undefined ? round.coppiaIndex + 1 : round && round.qIndex !== undefined ? round.qIndex + 1 : '',
      total: round && round.domande ? round.domande.length : round && round.coppie ? round.coppie.length : ''
    };

    const keyParts = [
      phase,
      state.phaseIndex,
      round ? round.stage || '' : '',
      round && round.stepIndex !== undefined ? round.stepIndex : '',
      round && round.coppiaIndex !== undefined ? round.coppiaIndex : '',
      round && round.qIndex !== undefined ? round.qIndex : '',
      ev.kind || '',
      ev.ok === false ? 'ko' : 'ok',
      ev.by || '',
      ev.letter || '',
      ev.numero || '',
      ev.nextPlayerId || '',
      state.turnPlayerId || '',
      players.map(function (p) { return p.score; }).join('-')
    ];
    const key = keyParts.join('|');

    if (key === lastKey) {
      return null;
    }

    let lines = null;
    let useKey = key;

    if (phase === 'lobby') {
      lines = LINES.lobby;
    } else if (ev.kind === 'phase-intro' && LINES['phase-intro:' + phase]) {
      lines = LINES['phase-intro:' + phase];
    } else if (ev.kind === 'ruota-letter') {
      lines = LINES['ruota-letter:' + (ev.ok ? 'ok' : 'ko')];
      useKey = key + '|' + (ev.letter || '');
    } else if (ev.kind === 'ruota-solved') {
      lines = LINES['ruota-solved'];
      useKey = key + '|sol';
    } else if (ev.kind === 'ruota-wrong-solve') {
      lines = LINES['ruota-wrong-solve'];
    } else if (ev.kind === 'catena-esito') {
      lines = LINES['catena-esito:' + (ev.ok ? 'ok' : 'ko')];
    } else if (ev.kind === 'catena-timeout') {
      lines = LINES['catena-timeout'];
    } else if (ev.kind === 'pacco-pick') {
      const positive = Number(ev.delta) >= 0;
      lines = LINES['pacco-pick:' + (positive ? 'ok' : 'ko')];
    } else if (ev.kind === 'offerta-result') {
      lines = LINES['offerta-result:ok'];
    } else if (ev.kind === 'ghigliottina-reveal') {
      lines = LINES['ghigliottina-reveal:ok'];
    } else if (ev.kind === 'ghigliottina-finale-start') {
      lines = LINES['ghigliottina-finale-start:ok'];
    } else if (ev.kind === 'ghigliottina-finale') {
      lines = LINES['ghigliottina-finale:ok'];
    } else if (ev.kind === 'musica-reveal') {
      const anyCorrect = ev.reveal && ev.reveal.details && ev.reveal.details.some(function (d) { return d.giusto; });
      const riconosci = ev.reveal && ev.reveal.tipo === 'riconosci';
      lines = LINES[(riconosci ? 'riconosci-reveal:' : 'musica-reveal:') + (anyCorrect ? 'ok' : 'ko')];
    } else if (ev.kind === 'musica-answer') {
      lines = LINES['musica-answer:' + (ev.giusto ? 'ok' : 'ko')];
    } else if (round && round.finished && LINES['round-finished:' + phase]) {
      lines = LINES['round-finished:' + phase];
      useKey = key + '|rf';
    } else if (round && round.stage === 'playing' && phase === 'musica') {
      lines = LINES['idle:musica'];
    } else if (round && round.stage === 'coppie' && phase === 'ghigliottina') {
      lines = LINES['idle:ghigliottina'];
    } else if (round && round.stage === 'finale' && phase === 'ghigliottina' && !ev.kind) {
      lines = LINES['idle:ghigliottina-finale'];
    } else if (round && round.stage === 'pacchi' && phase === 'pacchi') {
      lines = LINES['idle:pacchi'];
    } else if (round && phase === 'catena' && !round.finished && !ev.kind) {
      lines = LINES['idle:catena'];
    } else if (round && phase === 'ruota' && !round.finished && !ev.kind) {
      lines = LINES['idle:ruota'];
    } else if (round && round.stage === 'offerta' && phase === 'pacchi') {
      lines = ['Offerta speciale: tocca a voi! Votate Accetta o Rifiuta dal telefono.'];
    } else if (round && phase === 'musica' && round.stage === 'reveal') {
      lines = ['Rivelazione in corso... guardate la TV!'];
    } else if (round && phase === 'ghigliottina' && round.stage === 'reveal') {
      lines = ['Rivelazione in corso... guardate la TV!'];
    } else if (round && phase === 'ghigliottina' && round.stage === 'finale' && ev.kind) {
      lines = LINES['idle:ghigliottina-finale'];
    } else if (round && phase === 'catena' && ev.kind === 'info') {
      lines = LINES['idle:catena'];
    }

    if (!lines || !lines.length) {
      return null;
    }
    let text = fill(pick(lines, useKey), tokens);
    if (text === lastText) {
      /* evita di ripetere la stessa frase due volte di seguito */
      const index = (hashKey(useKey) + 1) % lines.length;
      text = fill(lines[index], tokens);
    }
    return finishLine(useKey, text);
  }

  function finishLine(key, text) {
    if (!text) {
      return null;
    }
    lastKey = key;
    lastText = text;
    return { key: key, text: text };
  }

  /**
   * Mostra e pronuncia una battuta (solo se Neura è attiva).
   * Ritorna true se ha detto qualcosa.
   */
  function say(line) {
    if (!settings.enabled || !line || !line.text) {
      return false;
    }
    speak(line.text);
    return true;
  }

  function reset() {
    lastKey = null;
    lastText = '';
  }

  global.CatenaNeura = {
    NAME: 'Neura',
    init: init,
    getState: getState,
    isEnabled: function () {
      return settings.enabled;
    },
    setEnabled: setEnabled,
    toggle: toggle,
    voiceSupported: voiceSupported,
    speak: speak,
    say: say,
    stopSpeaking: stopSpeaking,
    lineFor: lineFor,
    reset: reset
  };
})(typeof window !== 'undefined' ? window : this);
