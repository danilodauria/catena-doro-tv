/* ============================================================================
 *  CATENA D'ORO: TV Party Edition — js/game-ui.js
 *  ---------------------------------------------------------------------------
 *  Disegno dell'interfaccia di gioco (TV + telecomando + tavolo unico) e
 *  sessione host: collega CatenaGame (regole) alla TV, ai timer e all'audio.
 *  Nessuna regola vive qui: i pulsanti inviano azioni al motore.
 *  Licenza: MIT (vedi LICENSE)
 * ========================================================================== */

(function (global) {
  'use strict';

  const COLOR_NAMES = ['rosso', 'blu', 'giallo', 'verde'];
  const COLOR_LETTERS = ['A', 'B', 'C', 'D'];
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const VOWELS = 'AEIOU';

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function playerName(players, id) {
    const found = players.find(function (p) {
      return p.id === id;
    });
    return found ? found.name : '—';
  }

  function sfxForResult(ok, kind) {
    const Audio = global.CatenaAudio;
    if (!Audio) {
      return;
    }
    try {
      if (ok === false) {
        Audio.playSfx('wrong');
      } else if (kind === 'correct' || kind === 'win') {
        Audio.playSfx(kind);
      } else if (kind === 'cash') {
        Audio.playSfx('cash');
      } else if (kind === 'reveal') {
        Audio.playSfx('reveal');
      } else {
        Audio.playSfx('select');
      }
    } catch (error) {
      /* ignora */
    }
  }

  /* ==========================================================================
   *  VISTA TV
   * ======================================================================== */

  function tvHeader(state, extra) {
    const players = state.players || [];
    return (
      '<div class="game-head">' +
      '<div class="game-head__left">' +
      '<span class="badge">Fase ' + ((state.phaseIndex || 0) + 1) + ' di ' + (state.totalPhases || 0) + '</span>' +
      '<h2 class="game-head__title">' + esc(state.phaseTitle || '') + '</h2>' +
      (state.solo ? '<span class="badge badge--green">Giocatore singolo</span>' : '') +
      '</div>' +
      '<div class="game-players">' +
      players
        .map(function (p) {
          const isTurn = p.id === state.turnPlayerId;
          return (
            '<span class="score-chip' + (isTurn ? ' is-turn' : '') + '">' +
            '<span class="score-chip__name">' + esc(p.name) + '</span>' +
            '<span class="score-chip__score">' + p.score + '</span>' +
            '</span>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="tv-controls" role="group" aria-label="Pausa e timer">' +
      '<button class="btn btn--sm' + (state.paused ? ' btn--primary' : ' btn--ghost') + '" type="button" data-tv-action="' + (state.paused ? 'resume' : 'pause') + '">' +
      (state.paused ? 'Riprendi' : 'Pausa') +
      '</button>' +
      '<span class="tv-controls__group">' +
      '<span class="tv-controls__label">Timer</span>' +
      '<button class="btn btn--ghost btn--sm" type="button" data-tv-action="time-minus" aria-label="Togli 10 secondi al timer">−10″</button>' +
      '<button class="btn btn--ghost btn--sm" type="button" data-tv-action="time-plus" aria-label="Aggiungi 10 secondi al timer">+10″</button>' +
      '</span>' +
      '</div>' +
      (extra || '') +
      '</div>' +
      (state.paused
        ? '<div class="tv-paused" role="status"><strong>Partita in pausa</strong><span>I timer sono fermi. Premi «Riprendi» per continuare.</span></div>'
        : '')
    );
  }

  function tvRuota(state) {
    const round = state.round;
    const turnName = playerName(state.players, state.turnPlayerId);
    const tiles = String(round.mask || '')
      .split('')
      .map(function (ch) {
        if (ch === ' ') {
          return '<span class="word-gap"></span>';
        }
        if (ch === "'" || ch === '-') {
          return '<span class="tile tile--punct">' + esc(ch) + '</span>';
        }
        const open = ch !== '_';
        return '<span class="tile' + (open ? ' tile--open' : '') + '">' + (open ? esc(ch) : '') + '</span>';
      })
      .join('');
    let banner = '';
    if (round.finished) {
      banner =
        '<div class="tv-banner tv-banner--win">Frase risolta: «' + esc(round.soluzione || '') + '»' +
        (round.solvedBy ? ' — bravo ' + esc(playerName(state.players, round.solvedBy)) + '!' : '') + '</div>';
    } else if (state.event && state.event.kind && state.event.kind.indexOf('ruota') === 0) {
      const ev = state.event;
      if (ev.ok) {
        banner = '<div class="tv-banner tv-banner--ok">' + esc(playerName(state.players, ev.by)) + ' trova «' + esc(ev.letter) + '»: ' + (ev.delta > 0 ? '+' : '') + ev.delta + ' punti</div>';
      } else {
        banner = '<div class="tv-banner">' + esc(ev.message || 'Lettera assente.') + '</div>';
      }
    }
    return (
      tvHeader(state) +
      '<div class="tv-panel">' +
      '<p class="eyebrow">Categoria: ' + esc(round.categoria) + '</p>' +
      '<div class="phrase-tiles">' + tiles + '</div>' +
      banner +
      '<div class="tv-row">' +
      '<span class="tv-info">Consonante: +' + round.punti_consonante + ' punti · Vocale: −' + round.costo_vocale + ' punti</span>' +
      '<span class="tv-turn">' + (state.solo ? 'Gioca <strong>' + esc(turnName) + '</strong>' : 'Tocca a <strong>' + esc(turnName) + '</strong>') + '</span>' +
      '</div>' +
      (round.suggerimento ? '<p class="tv-hint">Indizio del conduttore: ' + esc(round.suggerimento) + '</p>' : '') +
      '<div class="used-letters">' +
      '<span class="used-letters__label">Lettere usate:</span> ' +
      (round.usedLetters.length
        ? round.usedLetters
            .map(function (l) {
              return '<span class="letter-chip">' + esc(l) + '</span>';
            })
            .join(' ')
        : '<span class="tv-info">nessuna</span>') +
      '</div>' +
      (round.finished ? tvNextBar(state) : '') +
      '</div>'
    );
  }

  function tvCatena(state) {
    const round = state.round;
    const passo = round.passi[round.stepIndex] || null;
    const turnName = playerName(state.players, state.turnPlayerId);
    const results = round.results
      .map(function (r) {
        return (
          '<li>' + (state.solo ? '' : esc(playerName(state.players, r.playerId)) + ': ') + '«' + esc(r.parola) + '» ' +
          (r.esito === 'indovinato'
            ? '<strong class="ok-text">indovinato (+' + r.delta + ')</strong>'
            : '<span>' + (r.esito === 'tempo' ? 'tempo scaduto' : 'passa') + '</span>') +
          '</li>'
        );
      })
      .join('');
    if (round.finished) {
      return (
        tvHeader(state) +
        '<div class="tv-panel">' +
        '<h3 class="tv-title">' + esc(round.titolo) + '</h3>' +
        '<p class="tv-info">Intesa a Catena conclusa!</p>' +
        '<ul class="tv-list">' + (results || '<li>Nessun passo giocato.</li>') + '</ul>' +
        tvNextBar(state) +
        '</div>'
      );
    }
    return (
      tvHeader(state) +
      '<div class="tv-panel">' +
      '<h3 class="tv-title">' + esc(round.titolo) + '</h3>' +
      '<p class="eyebrow">Passo ' + (round.stepIndex + 1) + ' di ' + round.passi.length + ' · Categoria: ' + esc(passo ? passo.categoria : '') + '</p>' +
      (passo && passo.indizio ? '<p class="tv-hint">' + esc(passo.indizio) + '</p>' : '') +
      '<div class="tv-row">' +
      (state.solo
        ? '<span class="tv-turn">Indovina la parola<strong> ' + esc(turnName) + '</strong></span>'
        : '<span class="tv-turn">Suggerisce <strong>' + esc(turnName) + '</strong></span>') +
      '<span class="tv-timer' + (round.remaining <= 10 ? ' is-urgent' : '') + '">' + round.remaining + '″</span>' +
      '</div>' +
      (passo && passo.vietate && passo.vietate.length && !state.solo
        ? '<div class="used-letters"><span class="used-letters__label">Parole vietate:</span> ' +
          passo.vietate
            .map(function (v) {
              return '<span class="tag tag--forbidden">' + esc(v) + '</span>';
            })
            .join(' ') +
          '</div>'
        : '') +
      (results ? '<ul class="tv-list">' + results + '</ul>' : '') +
      '</div>'
    );
  }

  function tvPacchi(state) {
    const round = state.round;
    const turnName = playerName(state.players, state.turnPlayerId);
    const boxes = round.pacchi
      .map(function (p) {
        const scelto = round.scelti.find(function (s) {
          return s.numero === p.numero;
        });
        if (scelto) {
          const isBonus = scelto.delta >= 0;
          return (
            '<div class="pacco pacco--' + (isBonus ? 'bonus' : 'malus') + '">' +
            '<div class="pacco__num">Pacco ' + p.numero + '</div>' +
            '<div class="pacco__pts">' + (scelto.delta >= 0 ? '+' : '') + scelto.delta + '</div>' +
            '<div class="pacco__desc">' + esc(scelto.descrizione) + '</div>' +
            '</div>'
          );
        }
        return '<div class="pacco"><div class="pacco__num">Pacco ' + p.numero + '</div><div class="pacco__pts pacco__pts--q">?</div></div>';
      })
      .join('');

    let middle = '';
    if (round.stage === 'offerta' && round.offerta) {
      const votes = state.players
        .map(function (p) {
          const v = round.votes[p.id];
          return '<li>' + esc(p.name) + ': ' + (v ? (v === 'accetta' ? '<strong class="ok-text">ACCETTA</strong>' : '<strong class="ko-text">RIFIUTA</strong>') : '<span class="tv-info">' + (state.solo ? 'sta scegliendo…' : 'sta votando…') + '</span>') + '</li>';
        })
        .join('');
      middle =
        '<div class="tv-offer">' +
        '<p class="eyebrow">Offerta speciale</p>' +
        '<h3 class="tv-title">' + esc(round.offerta.titolo || 'Offerta') + '</h3>' +
        '<p>' + esc(round.offerta.testo || '') + '</p>' +
        '<ul class="tv-list">' + votes + '</ul>' +
        '</div>';
    } else if (round.offerResult) {
      const result = round.offerResult;
      const details = result.details
        .map(function (d) {
          return '<li>' + esc(playerName(state.players, d.playerId)) + ': ' + (d.delta >= 0 ? '+' : '') + d.delta + ' punti</li>';
        })
        .join('');
      middle =
        '<div class="tv-banner ' + (result.accepted ? 'tv-banner--ok' : 'tv-banner--warn') + '">' +
        'Offerta «' + esc(result.titolo) + '» ' + (result.accepted ? 'ACCETTATA' : 'RIFIUTATA') +
        (state.solo ? '' : ' (' + result.accetta + ' sì, ' + result.rifiuta + ' no)') + '</div>' +
        '<ul class="tv-list">' + (details || '<li>Nessun effetto sui punteggi.</li>') + '</ul>';
    }

    return (
      tvHeader(state) +
      '<div class="tv-panel">' +
      '<h3 class="tv-title">' + esc(round.titolo) + '</h3>' +
      (round.stage === 'pacchi' || !round.offerta ? '<p class="tv-info">Pacchi rimasti da aprire: <strong>' + Math.max(0, round.picksRemaining) + '</strong> · ' + (round.stage === 'pacchi' ? 'Sceglie <strong>' + esc(turnName) + '</strong>' : '') + '</p>' : '') +
      '<div class="pacco-grid">' + boxes + '</div>' +
      middle +
      (round.finished ? tvNextBar(state) : '') +
      '</div>'
    );
  }

  function tvGhigliottina(state) {
    const round = state.round;
    const pots = state.players
      .map(function (p) {
        return '<span class="score-chip"><span class="score-chip__name">' + esc(p.name) + '</span><span class="score-chip__score">💰 ' + (round.pots ? round.pots[p.id] : 0) + '</span></span>';
      })
      .join('');

    if (round.stage === 'finale') {
      const indizi = (round.indizi || [])
        .map(function (ind, i) {
          return '<li><span class="tag">' + (i + 1) + '</span> ' + esc(ind) + '</li>';
        })
        .join('');
      const submitted = state.players.filter(function (p) {
        return round.finalAnswers && round.finalAnswers[p.id];
      }).length;
      return (
        tvHeader(state) +
        '<div class="tv-panel">' +
        '<p class="eyebrow">' + esc(round.titolo) + ' · Parola Finale</p>' +
        '<div class="tv-row"><span class="tv-timer is-urgent">' + round.finalRemaining + '″</span><span class="tv-info">' + (state.solo ? 'Risposta inviata: ' + submitted + ' / 1' : 'Risposte inviate: ' + submitted + ' / ' + state.players.length) + '</span></div>' +
        '<ul class="tv-list tv-list--big">' + indizi + '</ul>' +
        '<p class="tv-hint">' + (state.solo
          ? 'Scrivi la Parola Finale sul telefono. Se indovini vinci il tuo montepremi.'
          : 'Scrivete la Parola Finale sul telefono, in segreto! Chi indovina vince il proprio montepremi.') + '</p>' +
        '</div>'
      );
    }

    if (round.finalResult) {
      const details = round.finalResult.details
        .map(function (d) {
          return (
            '<li>' + esc(playerName(state.players, d.playerId)) + ': ' +
            (d.testo ? '«' + esc(d.testo) + '» ' : '') +
            (d.giusto ? '<strong class="ok-text">+ ' + d.delta + ' punti!</strong>' : '<span class="ko-text">non indovina</span>') +
            '</li>'
          );
        })
        .join('');
      return (
        tvHeader(state) +
        '<div class="tv-panel">' +
        '<p class="eyebrow">' + esc(round.titolo) + ' · Parola Finale</p>' +
        '<div class="tv-big-answer">' + esc(round.finalResult.soluzione) + '</div>' +
        '<ul class="tv-list">' + details + '</ul>' +
        (round.finalResult.nota ? '<p class="tv-hint">' + esc(round.finalResult.nota) + '</p>' : '') +
        tvNextBar(state) +
        '</div>'
      );
    }

    if (round.stage === 'reveal' && round.lastCoppia) {
      const c = round.lastCoppia;
      const details = c.details
        .map(function (d) {
          return (
            '<li>' + esc(playerName(state.players, d.playerId)) + ': ' +
            (d.giusto ? '<strong class="ok-text">giusto (+10)</strong>' : '<span class="ko-text">sbagliato: montepremi a ' + d.pot + '</span>') +
            '</li>'
          );
        })
        .join('');
      const blueWin = c.corretta === 'blu';
      return (
        tvHeader(state) +
        '<div class="tv-panel">' +
        '<p class="eyebrow">' + esc(round.titolo) + ' · Coppia ' + c.numero + ' di ' + round.coppie.length + '</p>' +
        '<div class="versus">' +
        '<div class="versus__side versus__side--blu' + (blueWin ? ' is-win' : '') + '">BLU<br><strong>' + esc(c.blu) + '</strong></div>' +
        '<div class="versus__side versus__side--rosso' + (!blueWin ? ' is-win' : '') + '">ROSSO<br><strong>' + esc(c.rosso) + '</strong></div>' +
        '</div>' +
        '<p class="tv-info">Risposta giusta: <strong>' + (blueWin ? 'BLU' : 'ROSSO') + '</strong></p>' +
        '<ul class="tv-list">' + details + '</ul>' +
        '</div>'
      );
    }

    const coppia = round.coppie[round.coppiaIndex];
    const answered = state.players.filter(function (p) {
      return round.answers && round.answers[p.id];
    }).length;
    return (
      tvHeader(state) +
      '<div class="tv-panel">' +
      '<p class="eyebrow">' + esc(round.titolo) + ' · Coppia ' + (coppia ? coppia.numero : round.coppiaIndex + 1) + ' di ' + round.coppie.length + '</p>' +
      '<div class="versus">' +
      '<div class="versus__side versus__side--blu">BLU<br><strong>' + esc(coppia ? coppia.blu : '') + '</strong></div>' +
      '<div class="versus__side versus__side--rosso">ROSSO<br><strong>' + esc(coppia ? coppia.rosso : '') + '</strong></div>' +
      '</div>' +
      '<p class="tv-info">' + (state.solo
        ? 'Scegli BLU o ROSSO: se sbagli dimezzi il montepremi, se indovini guadagni 10 punti.'
        : 'Risposte ricevute: ' + answered + ' / ' + state.players.length + ' · Chi sbaglia dimezza il proprio montepremi, chi indovina guadagna 10 punti.') + '</p>' +
      '<div class="tv-row">' + pots + '</div>' +
      '</div>'
    );
  }

  function riconosciDomanda(domanda) {
    if (domanda.categoria === 'Film') {
      return 'Quale film è?';
    }
    if (domanda.categoria === 'Cantante') {
      return 'Chi è il cantante?';
    }
    if (domanda.categoria === 'Attore') {
      return 'Chi è l\'attore?';
    }
    return 'Chi o che cosa è?';
  }

  function tvMusica(state) {
    const round = state.round;
    const domanda = round.current || null;
    const riconosci = Boolean(domanda && domanda.tipo === 'riconosci');
    const soloSchede = round.domande.length && round.domande.every(function (d) { return d.tipo === 'riconosci'; });
    if (round.stage === 'done' || round.finished) {
      return (
        tvHeader(state) +
        '<div class="tv-panel">' +
        '<h3 class="tv-title">' + esc(round.titolo) + '</h3>' +
        '<p class="tv-info">' + (soloSchede ? 'Il Giradischi d\'Oro ha finito le schede!' : 'Il Giradischi d\'Oro ha finito i brani!') + '</p>' +
        tvNextBar(state) +
        '</div>'
      );
    }
    const num = round.qIndex + 1;
    const total = round.domande.length;
    let body = '';
    if (round.stage === 'reveal' && round.reveal) {
      const rv = round.reveal;
      const isRiconosciReveal = rv.tipo === 'riconosci';
      const details = rv.details
        .map(function (d) {
          return (
            '<li>' + (state.solo ? '' : esc(playerName(state.players, d.playerId)) + ': ') +
            (d.giusto ? '<strong class="ok-text">giusto ' + (d.delta ? '(+' + d.delta + ')' : '') + '</strong>' : '<span class="ko-text">no</span>') +
            '</li>'
          );
        })
        .join('');
      const revealTitle = isRiconosciReveal
        ? esc(rv.soggetto || rv.titolo) + (rv.categoria ? ' <span class="badge badge--blue">' + esc(rv.categoria) + '</span>' : '')
        : '«' + esc(rv.titolo) + '» — ' + esc(rv.artista) + ' (' + esc(rv.anno) + ')';
      body =
        '<div class="musica-reveal">' +
        '<p class="eyebrow">Rivelazione</p>' +
        '<h3 class="tv-title">' + revealTitle + '</h3>' +
        (isRiconosciReveal && rv.spiegazione ? '<p class="tv-info">' + esc(rv.spiegazione) + '</p>' : '') +
        (rv.tipo === 'scelta' || isRiconosciReveal
          ? '<p class="tv-info">Risposta giusta: <strong class="' + COLOR_NAMES[rv.corretta] + '-text">' + COLOR_LETTERS[rv.corretta] + ' · ' + esc(rv.opzioni[rv.corretta]) + '</strong>' +
            (rv.firstCorrect && !state.solo ? ' — primo: ' + esc(playerName(state.players, rv.firstCorrect)) : '') + '</p>'
          : '<p class="tv-info">Anno giusto: ' + (Number(rv.anno) < Number(rv.referenceYear) ? 'PRIMA' : 'DOPO') + ' del ' + esc(rv.referenceYear) + '</p>') +
        '<ul class="tv-list">' + details + '</ul>' +
        '</div>';
    } else if (domanda) {
      if (domanda.tipo === 'linea_tempo') {
        body =
          '<div class="tv-row"><span class="tv-timer' + (round.remaining <= 8 ? ' is-urgent' : '') + '">' + round.remaining + '″</span>' +
          '<span class="tv-info">' + esc(domanda.istruzione || 'Il brano è prima o dopo?') + '</span></div>' +
          '<div class="tv-big-answer tv-big-answer--small">' + (Number(domanda.anno) < Number(round.referenceYear) ? 'Prima' : 'Dopo') + ' del ' + esc(round.referenceYear) + '?</div>' +
          '<p class="tv-hint">Scegli PRIMA o DOPO sul telefono!</p>';
      } else {
        const opzioni = (domanda.opzioni || [])
          .map(function (opt, index) {
            return (
              '<div class="opzione opzione--' + COLOR_NAMES[index] + '">' +
              '<span class="opzione__letter">' + COLOR_LETTERS[index] + '</span>' +
              '<span class="opzione__text">' + esc(opt) + '</span>' +
              '</div>'
            );
          })
          .join('');
        const asked = domanda.tipo === 'riconosci'
          ? riconosciDomanda(domanda)
          : domanda.modalita === 'artista' ? 'Chi canta «' + esc(domanda.titolo || '?') + '»?' :
          domanda.modalita === 'anno' ? 'In che anno è uscito «' + esc(domanda.titolo || '?') + '»?' :
          'Qual è il titolo del brano?';
        body =
          (domanda.tipo === 'riconosci'
            ? '<div class="riconosci-card"><p class="eyebrow">Indizio' + (domanda.categoria ? ' · ' + esc(domanda.categoria) : '') + '</p>' +
              '<p class="riconosci-card__text">' + esc(domanda.indizio || '') + '</p></div>'
            : '') +
          '<p class="tv-question">' + esc(asked) + '</p>' +
          '<div class="opzioni-grid">' + opzioni + '</div>';
      }
    }
    return (
      tvHeader(state) +
      '<div class="tv-panel tv-panel--musica">' +
      '<div class="tv-row">' +
      '<h3 class="tv-title">' + esc(round.titolo) + (round.decennio ? ' · ' + esc(round.decennio) : '') + '</h3>' +
      '<span class="tv-info">' + (riconosci ? 'Scheda ' : 'Brano ') + num + ' di ' + total +
      (riconosci ? '' : ' · <span class="music-note">♪ in ascolto…</span>') + '</span>' +
      '</div>' +
      body +
      '</div>'
    );
  }

  function tvNextBar(state) {
    return (
      '<div class="tv-nextbar">' +
      '<button class="btn btn--primary" type="button" data-tv-action="next-phase">' +
      (state.phaseIndex + 1 >= state.totalPhases ? 'Vedi la premiazione →' : 'Prossima fase →') +
      '</button>' +
      '</div>'
    );
  }

  function tvEnding(state, winners) {
    const ranking = (state.event && state.event.ranking) || (state.players || []).slice().sort(function (a, b) { return b.score - a.score; });
    const medals = ['🥇', '🥈', '🥉'];
    const solo = Boolean(state.solo);
    return (
      '<div class="tv-panel tv-panel--ending">' +
      '<p class="eyebrow">' + (solo ? 'Risultato finale' : 'Premiazione') + '</p>' +
      '<h2 class="tv-ending-title">' + (solo
        ? 'Partita conclusa, ' + esc(winners[0] ? winners[0].name : '—') + '!'
        : (winners.length > 1 ? 'Pareggio al vertice!' : 'Vince ' + esc(winners[0] ? winners[0].name : '—') + '!')) + '</h2>' +
      '<ol class="ranking">' +
      ranking
        .map(function (p, index) {
          return (
            '<li class="ranking__row' + (index === 0 ? ' is-first' : '') + '">' +
            '<span class="ranking__pos">' + (solo ? '★' : (medals[index] || index + 1)) + '</span>' +
            '<span class="ranking__name">' + (solo ? 'Punteggio finale' : esc(p.name)) + '</span>' +
            '<span class="ranking__score">' + p.score + ' punti</span>' +
            '</li>'
          );
        })
        .join('') +
      '</ol>' +
      '<div class="tv-nextbar">' +
      '<button class="btn btn--primary" type="button" data-tv-action="restart">Nuova partita</button>' +
      '<button class="btn btn--ghost" type="button" data-tv-action="exit">Torna alla Home</button>' +
      '</div>' +
      '</div>'
    );
  }

  function renderTv(state) {
    if (!state) {
      return '<div class="tv-panel"><p class="tv-info">In attesa della partita…</p></div>';
    }
    if (state.phase === 'ending') {
      const sorted = (state.players || []).slice().sort(function (a, b) { return b.score - a.score; });
      const top = sorted.length ? sorted[0].score : 0;
      const winners = sorted.filter(function (p) { return p.score === top; });
      return tvEnding(state, winners);
    }
    if (state.phase === 'ruota') {
      return tvRuota(state);
    }
    if (state.phase === 'catena') {
      return tvCatena(state);
    }
    if (state.phase === 'pacchi') {
      return tvPacchi(state);
    }
    if (state.phase === 'ghigliottina') {
      return tvGhigliottina(state);
    }
    if (state.phase === 'musica') {
      return tvMusica(state);
    }
    return '<div class="tv-panel"><p class="tv-info">La partita sta per iniziare…</p></div>';
  }

  /* ==========================================================================
   *  VISTA TELECOMANDO (telefono o tavolo unico)
   * ======================================================================== */

  function ctrlFrame(state, playerId, inner, hint) {
    const me = state.players.find(function (p) {
      return p.id === playerId;
    }) || { name: 'Giocatore', score: 0 };
    const isTurn = state.turnPlayerId === playerId;
    return (
      '<div class="ctrl" data-player="' + esc(playerId) + '">' +
      '<div class="ctrl__head">' +
      '<div class="ctrl__me"><strong>' + esc(me.name) + '</strong><span>' + me.score + ' punti</span></div>' +
      '<span class="badge' + (isTurn ? '' : ' badge--muted') + '">' + esc(state.phaseTitle || '') + '</span>' +
      (state.solo ? '<span class="badge badge--green">Solo</span>' : '') +
      '</div>' +
      '<div class="ctrl__body">' + inner + (hint ? '<p class="ctrl__hint">' + hint + '</p>' : '') + '</div>' +
      '</div>'
    );
  }

  function waiting(text) {
    return '<div class="ctrl-wait">' + esc(text) + '</div>';
  }

  function renderControls(state, playerId, priv) {
    if (!state || state.phase === 'lobby') {
      return ctrlFrame(state || { players: [], phaseTitle: '', turnPlayerId: null }, playerId, waiting('La partita sta per iniziare…'));
    }
    if (state.paused) {
      return ctrlFrame(state, playerId, waiting('Partita in pausa. Guarda la TV: si riprende con «Riprendi».'), 'Il timer è fermo.');
    }
    if (state.phase === 'ending') {
      const sorted = (state.players || []).slice().sort(function (a, b) { return b.score - a.score; });
      const pos = sorted.findIndex(function (p) { return p.id === playerId; }) + 1;
      const me = state.players.find(function (p) { return p.id === playerId; }) || { score: 0 };
      if (state.solo) {
        return ctrlFrame(state, playerId, '<div class="ctrl-result"><div class="ctrl-result__pos">Partita conclusa</div><div class="ctrl-result__pts">' + me.score + ' punti</div></div>', 'Guarda la TV per il risultato finale!');
      }
      return ctrlFrame(state, playerId, '<div class="ctrl-result"><div class="ctrl-result__pos">' + pos + '° posto</div><div class="ctrl-result__pts">' + me.score + ' punti</div></div>', 'La partita è finita: guarda la TV per la premiazione!');
    }
    const round = state.round;
    const isTurn = state.turnPlayerId === playerId;
    const name = playerName(state.players, state.turnPlayerId);

    if (state.phase === 'ruota') {
      if (round.finished) {
        return ctrlFrame(state, playerId, waiting('Frase risolta: «' + (round.soluzione || '') + '»'));
      }
      if (!isTurn) {
        return ctrlFrame(state, playerId, waiting('Tocca a ' + name + '. Guarda la TV e prepara la prossima lettera!'));
      }
      const keys = LETTERS.map(function (letter) {
        const used = round.usedLetters.indexOf(letter) !== -1;
        const vowel = VOWELS.indexOf(letter) !== -1;
        return (
          '<button class="key' + (vowel ? ' key--vowel' : '') + '" type="button" data-act="letter" data-letter="' + letter + '"' + (used ? ' disabled' : '') + '>' +
          letter + '</button>'
        );
      }).join('');
      return ctrlFrame(
        state,
        playerId,
        '<p class="ctrl__label">Scegli una lettera' + (round.usedLetters.length ? ' (vocali = −' + round.costo_vocale + ' punti)' : '') + '</p>' +
          '<div class="keyboard">' + keys + '</div>' +
          '<p class="ctrl__label">Oppure risolvi la frase:</p>' +
          '<div class="ctrl__row">' +
          '<input class="field-input" id="ctrl-solve" type="text" maxlength="60" autocomplete="off" placeholder="Scrivi la frase intera" aria-label="Soluzione della frase">' +
          '<button class="btn btn--primary btn--sm" type="button" data-act="solve">Risolvi</button>' +
          '</div>',
        'Consonante: +' + round.punti_consonante + ' · Vocale: −' + round.costo_vocale
      );
    }

    if (state.phase === 'catena') {
      if (round.finished) {
        return ctrlFrame(state, playerId, waiting('Intesa a Catena conclusa!'));
      }
      const passo = round.passi[round.stepIndex];
      if (!priv || !priv.isSuggeritore || !priv.passo) {
        return ctrlFrame(state, playerId, waiting('Suggerisce ' + name + '. Ascolta e indovina!'), 'Tempo: ' + round.remaining + '″');
      }
      if (state.solo || (priv && priv.solo)) {
        const indizio = priv && priv.passo && priv.passo.indizio ? priv.passo.indizio : (passo && passo.indizio) || '';
        return ctrlFrame(
          state,
          playerId,
          '<p class="ctrl__label">Indovina la parola</p>' +
            '<div class="secret-word secret-word--clue">' + esc(indizio || 'Leggi l\'indizio sulla TV e indovina!') + '</div>' +
            (passo && passo.categoria ? '<p class="ctrl__label">Categoria: ' + esc(passo.categoria) + '</p>' : '') +
            '<div class="ctrl__row ctrl__row--big">' +
            '<button class="btn btn--primary" type="button" data-act="catena-esito" data-esito="indovinato">Indovinato! +10</button>' +
            '<button class="btn btn--ghost" type="button" data-act="catena-esito" data-esito="passa">Passa</button>' +
            '</div>',
          'Tempo rimasto: ' + round.remaining + '″ · parola ' + (round.stepIndex + 1) + ' di ' + round.passi.length
        );
      }
      const vietate = (passo && Array.isArray(passo.vietate) ? passo.vietate : [])
        .map(function (v) {
          return '<span class="tag tag--forbidden">' + esc(v) + '</span>';
        })
        .join(' ');
      return ctrlFrame(
        state,
        playerId,
        '<p class="ctrl__label">Parola segreta (solo per te!)</p>' +
          '<div class="secret-word">' + esc(priv.passo.parola || '—') + '</div>' +
          '<p class="ctrl__label">Categoria: ' + esc(priv.passo.categoria) + '</p>' +
          '<p class="ctrl__label">Vietato dire:</p><div class="used-letters">' + vietate + '</div>' +
          '<div class="ctrl__row ctrl__row--big">' +
          '<button class="btn btn--primary" type="button" data-act="catena-esito" data-esito="indovinato">Indovinato! +10</button>' +
          '<button class="btn btn--ghost" type="button" data-act="catena-esito" data-esito="passa">Passa</button>' +
          '</div>',
        'Tempo rimasto: ' + round.remaining + '″ · passo ' + (round.stepIndex + 1) + ' di ' + round.passi.length
      );
    }

    if (state.phase === 'pacchi') {
      if (round.finished) {
        return ctrlFrame(state, playerId, waiting('I Pacchi sono conclusi!'));
      }
      if (round.stage === 'offerta' && round.offerta) {
        const myVote = round.votes[playerId];
        if (myVote) {
          return ctrlFrame(state, playerId, waiting('Hai votato: ' + (myVote === 'accetta' ? 'ACCETTA' : 'RIFIUTA') + '. Attendi gli altri…'));
        }
        return ctrlFrame(
          state,
          playerId,
          '<p class="ctrl__label">Offerta: ' + esc(round.offerta.titolo || 'speciale') + '</p>' +
            '<p class="ctrl__text">' + esc(round.offerta.testo || '') + '</p>' +
            '<div class="ctrl__row ctrl__row--big">' +
            '<button class="btn btn--primary" type="button" data-act="offerta" data-voto="accetta">Accetta</button>' +
            '<button class="btn btn--ghost" type="button" data-act="offerta" data-voto="rifiuta">Rifiuta</button>' +
            '</div>',
          state.solo ? 'Scegli se accettare o rifiutare: la tua scelta decide.' : 'Vota anche tu: la maggioranza decide.'
        );
      }
      if (!isTurn) {
        return ctrlFrame(state, playerId, waiting('Sceglie ' + name + '. Attendi il tuo turno.'));
      }
      const picks = round.pacchi
        .map(function (p) {
          const aperto = p.aperto || round.scelti.some(function (s) { return s.numero === p.numero; });
          return (
            '<button class="pacco-btn" type="button" data-act="pacco" data-numero="' + p.numero + '"' + (aperto ? ' disabled' : '') + '>' +
            (aperto ? '✗' : p.numero) + '</button>'
          );
        })
        .join('');
      return ctrlFrame(state, playerId, '<p class="ctrl__label">Apri un pacco (ne restano ' + round.picksRemaining + ')</p><div class="pacco-grid pacco-grid--ctrl">' + picks + '</div>', 'Tocca a te!');
    }

    if (state.phase === 'ghigliottina') {
      if (round.finished) {
        return ctrlFrame(state, playerId, waiting('Ghigliottina conclusa!'));
      }
      if (round.stage === 'finale') {
        /* La risposta inviata arriva solo dallo stato privato del giocatore
         * (lo stato pubblico non espone finalAnswers). */
        const mine = priv && priv.finalAnswer !== undefined ? priv.finalAnswer : (round.finalAnswers && round.finalAnswers[playerId]);
        if (mine !== undefined) {
          return ctrlFrame(state, playerId, waiting('Parola inviata: «' + mine + '». Attendi il tempo…'), 'Tempo: ' + round.finalRemaining + '″');
        }
        return ctrlFrame(
          state,
          playerId,
          '<p class="ctrl__label">Parola Finale (' + round.finalRemaining + '″)</p>' +
            '<div class="ctrl__row">' +
            '<input class="field-input" id="ctrl-finale" type="text" maxlength="60" autocomplete="off" placeholder="La tua parola" aria-label="Parola finale">' +
            '<button class="btn btn--primary btn--sm" type="button" data-act="finale">Invia</button>' +
            '</div>',
          'Il tuo montepremi: ' + (round.pots[playerId] || 0) + ' punti. La risposta resta segreta fino alla rivelazione.'
        );
      }
      if (round.stage === 'reveal') {
        return ctrlFrame(state, playerId, waiting('Guarda la TV per la soluzione!'));
      }
      const answered = round.answers && round.answers[playerId];
      if (answered) {
        return ctrlFrame(state, playerId, waiting('Hai scelto ' + (answered === 'blu' ? 'BLU' : 'ROSSO') + (state.solo ? '.' : '. Attendi gli altri…')));
      }
      return ctrlFrame(
        state,
        playerId,
        '<p class="ctrl__label">Scegli la parola giusta</p>' +
          '<div class="ctrl__row ctrl__row--big">' +
          '<button class="btn btn--blue" type="button" data-act="ghigliottina" data-scelta="blu">BLU</button>' +
          '<button class="btn btn--red" type="button" data-act="ghigliottina" data-scelta="rosso">ROSSO</button>' +
          '</div>',
        'Chi sbaglia dimezza il proprio montepremi (' + (round.pots[playerId] || 0) + ' punti).'
      );
    }

    if (state.phase === 'musica') {
      if (round.finished) {
        return ctrlFrame(state, playerId, waiting('Il Giradischi d\'Oro è concluso!'));
      }
      const domanda = round.current;
      if (!domanda) {
        return ctrlFrame(state, playerId, waiting('Prossimo brano in arrivo…'));
      }
      if (round.stage === 'reveal') {
        return ctrlFrame(state, playerId, waiting('Rivelazione in corso… guarda la TV!'));
      }
      const mine = round.answers ? round.answers[playerId] : undefined;
      if (mine !== undefined) {
        return ctrlFrame(state, playerId, waiting('Risposta inviata. Attendi la rivelazione…'));
      }
      if (domanda.tipo === 'linea_tempo') {
        return ctrlFrame(
          state,
          playerId,
          '<p class="ctrl__label">Il brano è uscito prima o dopo il ' + esc(round.referenceYear) + '?</p>' +
            '<div class="ctrl__row ctrl__row--big">' +
            '<button class="btn btn--ghost" type="button" data-act="musica-answer" data-scelta="prima">Prima del ' + esc(round.referenceYear) + '</button>' +
            '<button class="btn btn--primary" type="button" data-act="musica-answer" data-scelta="dopo">Dopo il ' + esc(round.referenceYear) + '</button>' +
            '</div>',
          'Tempo: ' + round.remaining + '″'
        );
      }
      const buttons = (domanda.opzioni || [])
        .map(function (opt, index) {
          return (
            '<button class="color-btn color-btn--' + COLOR_NAMES[index] + '" type="button" data-act="musica-answer" data-scelta="' + index + '">' +
            '<span class="color-btn__letter">' + COLOR_LETTERS[index] + '</span>' +
            '<span class="color-btn__text">' + esc(opt) + '</span>' +
            '</button>'
          );
        })
        .join('');
      return ctrlFrame(
        state,
        playerId,
        '<p class="ctrl__label">' +
          (domanda.tipo === 'riconosci'
            ? riconosciDomanda(domanda)
            : domanda.modalita === 'artista' ? 'Chi canta questo brano?' : domanda.modalita === 'anno' ? 'In che anno è uscito?' : 'Qual è il titolo?') +
          '</p><div class="color-grid">' + buttons + '</div>',
        'Tempo: ' + round.remaining + '″ · ' + (state.solo ? 'rispondi in fretta per il bonus tempo!' : 'rispondi in fretta per il bonus!')
      );
    }
    return ctrlFrame(state, playerId, waiting('Attendi…'));
  }

  /* ==========================================================================
   *  Delegazione eventi (TV e telecomando)
   * ======================================================================== */

  function bindTvActions(container, handler) {
    if (!container || container.__tvBound) {
      return;
    }
    container.__tvBound = true;
    container.addEventListener('click', function (event) {
      const button = event.target && event.target.closest ? event.target.closest('[data-tv-action]') : null;
      if (!button) {
        return;
      }
      handler(button.getAttribute('data-tv-action'));
    });
    /* Telecomandi TV: alcuni browser non trasformano OK/Invio in un clic. */
    container.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      const button = event.target && event.target.closest ? event.target.closest('[data-tv-action]') : null;
      if (!button || button.disabled) {
        return;
      }
      event.preventDefault();
      handler(button.getAttribute('data-tv-action'));
    });
  }

  function bindControls(container, submitFn) {
    if (!container || container.__ctrlBound) {
      return;
    }
    container.__ctrlBound = true;
    container.addEventListener('click', function (event) {
      const button = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
      if (!button || button.disabled) {
        return;
      }
      const frame = button.closest('[data-player]');
      const playerId = frame ? frame.getAttribute('data-player') : null;
      const act = button.getAttribute('data-act');
      const body = frame || container;
      const input = function (id) {
        const el = body.querySelector('#' + id);
        return el ? el.value : '';
      };
      if (act === 'letter') {
        submitFn(playerId, { type: 'letter', letter: button.getAttribute('data-letter') });
      } else if (act === 'solve') {
        submitFn(playerId, { type: 'solve', text: input('ctrl-solve') });
      } else if (act === 'catena-esito') {
        submitFn(playerId, { type: 'catena_esito', esito: button.getAttribute('data-esito') });
      } else if (act === 'pacco') {
        submitFn(playerId, { type: 'pacco_pick', numero: Number(button.getAttribute('data-numero')) });
      } else if (act === 'offerta') {
        submitFn(playerId, { type: 'offerta_vote', voto: button.getAttribute('data-voto') });
      } else if (act === 'ghigliottina') {
        submitFn(playerId, { type: 'ghigliottina_answer', scelta: button.getAttribute('data-scelta') });
      } else if (act === 'finale') {
        submitFn(playerId, { type: 'ghigliottina_finale', testo: input('ctrl-finale') });
      } else if (act === 'musica-answer') {
        const raw = button.getAttribute('data-scelta');
        const value = raw === 'prima' || raw === 'dopo' ? raw : Number(raw);
        submitFn(playerId, { type: 'musica_answer', scelta: value });
      }
    });
    container.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      const target = event.target;
      if (!target) {
        return;
      }
      /* OK/Invio del telecomando su un pulsante della pulsantiera. */
      const actButton = target.closest ? target.closest('[data-act]') : null;
      if (actButton && !actButton.disabled) {
        event.preventDefault();
        actButton.click();
        return;
      }
      if (event.key !== 'Enter' || !target.id) {
        return;
      }
      const frame = target.closest('[data-player]');
      const playerId = frame ? frame.getAttribute('data-player') : null;
      if (target.id === 'ctrl-solve') {
        event.preventDefault();
        submitFn(playerId, { type: 'solve', text: target.value });
      } else if (target.id === 'ctrl-finale') {
        event.preventDefault();
        submitFn(playerId, { type: 'ghigliottina_finale', testo: target.value });
      }
    });
  }

  /* ==========================================================================
   *  Sessione HOST / TAVOLO: timer, audio, avanzamento automatico
   * ======================================================================== */

  function createSession(config) {
    const mode = config.mode || 'host';
    const game = config.game;
    const stageEl = config.stageEl;
    const controlsEl = config.controlsEl || null;
    const storage = config.storage || null;
    const onToast = config.onToast || function () {};
    const onEnded = config.onEnded || function () {};
    let timer = null;
    let revealTimer = null;
    let autoNextTimer = null;
    let audioHandle = null;
    let audioKey = null;
    let destroyed = false;
    let lastEndingKey = null;

    function stopAudio() {
      if (audioHandle) {
        try {
          audioHandle.stop();
        } catch (error) {
          /* ignora */
        }
        audioHandle = null;
      }
      audioKey = null;
    }

    function syncAudio(state) {
      const Audio = global.CatenaAudio;
      const round = state.round;
      if (!round || round.phase !== 'musica' || round.stage !== 'playing' || !round.current || state.paused) {
        if (audioHandle) {
          stopAudio();
        }
        audioKey = null;
        return;
      }
      const key = (state.phaseIndex + 1) + ':' + round.qIndex;
      if (audioKey === key) {
        return;
      }
      stopAudio();
      audioKey = key;
      if (!Audio) {
        return;
      }
      const domanda = round.current;
      const traccia = domanda.traccia;
      if (!traccia) {
        return;
      }
      try {
        if (Audio.unlock) {
          Audio.unlock();
        }
        const options = {};
        if (traccia.tipo === 'audio' && storage) {
          options.packId = round.packId;
          options.resolveAudio = function (file) {
            return storage.getAudioUrl(round.packId, file);
          };
        }
        audioHandle = Audio.playTraccia(traccia, options);
      } catch (error) {
        audioHandle = null;
      }
    }

    function captureInputs() {
      const active = global.document.activeElement;
      const saved = [];
      [stageEl, controlsEl].forEach(function (root) {
        if (!root) {
          return;
        }
        Array.prototype.forEach.call(root.querySelectorAll('input[type="text"]'), function (input) {
          /* Nel Tavolo unico due giocatori hanno campi con lo stesso id
           * (es. ctrl-finale): salviamo anche il riquadro del giocatore per
           * ripristinare il valore nel campo giusto. */
          const frame = input.closest ? input.closest('[data-player]') : null;
          saved.push({
            id: input.id,
            playerId: frame ? frame.getAttribute('data-player') : null,
            value: input.value,
            focused: active === input,
            selection: input.selectionStart
          });
        });
      });
      return saved;
    }

    function restoreInputs(saved) {
      saved.forEach(function (item) {
        if (!item.id || !controlsEl) {
          return;
        }
        let scope = controlsEl;
        if (item.playerId) {
          scope = null;
          Array.prototype.forEach.call(controlsEl.querySelectorAll('[data-player]'), function (frame) {
            if (!scope && frame.getAttribute('data-player') === item.playerId) {
              scope = frame;
            }
          });
          if (!scope) {
            return;
          }
        }
        const input = scope.querySelector('#' + item.id);
        if (!input) {
          return;
        }
        input.value = item.value;
        if (item.focused) {
          input.focus();
          try {
            const pos = Math.min(item.value.length, item.selection === null ? item.value.length : item.selection);
            input.setSelectionRange(pos, pos);
          } catch (error) {
            /* ignora */
          }
        }
      });
    }

    function render(state) {
      const saved = captureInputs();
      if (stageEl) {
        stageEl.innerHTML = renderTv(state);
      }
      if (controlsEl) {
        if (state && state.phase !== 'ending') {
          const html = state.players
            .map(function (p) {
              return renderControls(state, p.id, game.getPrivateState(p.id));
            })
            .join('');
          controlsEl.innerHTML = html;
          controlsEl.classList.toggle('is-duo', (state.players || []).length > 1);
        } else {
          controlsEl.innerHTML = '';
        }
      }
      restoreInputs(saved);
    }

    function clearTimers() {
      if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = null;
      }
      if (autoNextTimer) {
        clearTimeout(autoNextTimer);
        autoNextTimer = null;
      }
    }

    function scheduleAuto(state) {
      clearTimers();
      if (!state || state.finished || state.paused) {
        return;
      }
      const round = state.round;
      if (!round) {
        return;
      }
      if ((round.phase === 'musica' || round.phase === 'ghigliottina') && round.stage === 'reveal') {
        revealTimer = setTimeout(function () {
          revealTimer = null;
          if (destroyed) {
            return;
          }
          const changed = game.advance();
          if (changed) {
            sync();
          }
        }, 3600);
        return;
      }
      if (round.finished && mode === 'host') {
        autoNextTimer = setTimeout(function () {
          autoNextTimer = null;
          if (destroyed) {
            return;
          }
          game.nextPhase();
          sync();
        }, 6500);
      }
    }

    function sync() {
      if (destroyed) {
        return null;
      }
      const state = game.getPublicState();
      syncAudio(state);
      render(state);
      scheduleAuto(state);
      if (state.phase === 'ending') {
        const key = state.players.map(function (p) { return p.id + ':' + p.score; }).join('|');
        if (lastEndingKey !== key) {
          lastEndingKey = key;
          sfxForResult(true, 'win');
          onEnded(state);
        }
      }
      if (typeof config.onState === 'function') {
        config.onState(state);
      }
      return state;
    }

    function submit(playerId, action) {
      if (destroyed) {
        return { ok: false, error: 'Sessione chiusa.' };
      }
      if (game.isPaused()) {
        onToast('La partita è in pausa. Riprendi dalla TV.', 'error');
        return { ok: false, error: 'La partita è in pausa.' };
      }
      const res = game.submit(playerId, action);
      if (!res || !res.ok) {
        onToast((res && res.error) || 'Mossa non valida.', 'error');
        sfxForResult(false);
        return res;
      }
      const ev = res.event || {};
      if (ev.ok === false) {
        sfxForResult(false);
        if (ev.message) {
          onToast(ev.message, 'error');
        }
      } else if (ev.kind === 'pacco-pick') {
        sfxForResult(true, 'cash');
      } else if (ev.kind === 'ruota-solved' || ev.kind === 'ghigliottina-finale' || ev.kind === 'catena-esito' || ev.kind === 'musica-reveal') {
        sfxForResult(true, 'correct');
      } else if (ev.kind === 'offerta-result') {
        sfxForResult(true, 'reveal');
      } else {
        sfxForResult(true, 'select');
      }
      sync();
      return res;
    }

    function tvAction(action) {
      if (destroyed) {
        return;
      }
      if (action === 'next-phase') {
        game.nextPhase();
        sync();
      } else if (action === 'advance') {
        game.advance();
        sync();
      } else if (action === 'pause') {
        game.setPaused(true);
        clearTimers();
        stopAudio();
        sync();
      } else if (action === 'resume') {
        game.setPaused(false);
        sync();
      } else if (action === 'time-minus' || action === 'time-plus') {
        const res = game.adjustTime(action === 'time-plus' ? 10 : -10);
        if (!res || !res.ok) {
          onToast((res && res.error) || 'Timer non regolabile in questa fase.', 'error');
          sfxForResult(false);
        } else {
          sfxForResult(true, 'select');
        }
        sync();
      } else if (action === 'restart') {
        stopAll();
        onEnded(game.getPublicState(), 'restart');
      } else if (action === 'exit') {
        stopAll();
        onEnded(game.getPublicState(), 'exit');
      }
    }

    function stopAll() {
      destroyed = true;
      clearTimers();
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      stopAudio();
    }

    timer = setInterval(function () {
      if (destroyed || game.isPaused()) {
        return;
      }
      const changed = game.tick(1);
      if (changed) {
        sync();
      }
    }, 1000);

    sync();

    return {
      mode: mode,
      game: game,
      submit: submit,
      tvAction: tvAction,
      sync: sync,
      destroy: stopAll,
      getPublicState: function () {
        return game.getPublicState();
      },
      getPrivateState: function (playerId) {
        return game.getPrivateState(playerId);
      }
    };
  }

  global.CatenaGameUi = {
    renderTv: renderTv,
    renderControls: renderControls,
    bindTvActions: bindTvActions,
    bindControls: bindControls,
    createSession: createSession
  };
})(typeof window !== 'undefined' ? window : this);
