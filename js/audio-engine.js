/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — audio-engine.js
 *  ---------------------------------------------------------------------------
 *  Motore audio basato solo su Web Audio API (nessun file esterno obbligatorio):
 *   - Effetti sonori sintetizzati (click, risposte, timer, fanfara, Dottore...)
 *   - Sintetizzatore melodie per la fase "Il Giradischi d'Oro":
 *       strumenti: chiptune (8-bit), piano, synth
 *       formato nota: [nome, durata in battiti]  es. ["E5", 0.5], ["R", 1]
 *   - Lettura tracce MP3 dell'utente tramite risolutore esterno (Blob IndexedDB)
 *
 *  API pubblica: window.CatenaAudio
 *  Licenza: MIT (vedi LICENSE)
 * ============================================================================
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'catena-doro-audio';
  const DEFAULT_SETTINGS = { volume: 0.8, muted: false };
  const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NOTE_PATTERN = /^([A-G])([#b]?)(-?\d)$/;
  const INSTRUMENTS = ['chiptune', 'piano', 'synth'];

  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let unlocked = false;
  let listenersBound = false;
  let settings = loadSettings();

  /* Handle di riproduzione attivi (musica e tracce audio) */
  const activeHandles = new Set();

  /* --------------------------------------------------------------------------
   *  Utility
   * ------------------------------------------------------------------------ */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function emit(name, detail) {
    try {
      if (global.document) {
        global.document.dispatchEvent(new global.CustomEvent(name, { detail: detail }));
      }
    } catch (error) {
      /* ambiente senza CustomEvent: ignora */
    }
  }

  function loadSettings() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const volume = Number(parsed.volume);
        return {
          volume: Number.isFinite(volume) ? clamp(volume, 0, 1) : DEFAULT_SETTINGS.volume,
          muted: Boolean(parsed.muted)
        };
      }
    } catch (error) {
      /* localStorage non disponibile */
    }
    return { volume: DEFAULT_SETTINGS.volume, muted: DEFAULT_SETTINGS.muted };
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

  /* --------------------------------------------------------------------------
   *  Contesto audio e volume
   * ------------------------------------------------------------------------ */

  function audioContextClass() {
    return global.AudioContext || global.webkitAudioContext || null;
  }

  function ensureContext() {
    if (ctx) {
      return ctx;
    }
    const Ctor = audioContextClass();
    if (!Ctor) {
      return null;
    }
    try {
      ctx = new Ctor();
    } catch (error) {
      ctx = null;
      return null;
    }
    masterGain = ctx.createGain();
    masterGain.gain.value = settings.muted ? 0 : settings.volume;
    masterGain.connect(ctx.destination);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.95;
    musicGain.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 1.0;
    sfxGain.connect(masterGain);

    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', function () {
        emit('catena:audio-changed', getState());
      });
    }
    return ctx;
  }

  function applyVolume() {
    if (!ctx || !masterGain) {
      return;
    }
    const target = settings.muted ? 0 : settings.volume;
    try {
      masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
    } catch (error) {
      masterGain.gain.value = target;
    }
  }

  /** Sblocca il contesto audio (va chiamato dopo un gesto dell'utente). */
  async function unlock() {
    const c = ensureContext();
    if (!c) {
      return false;
    }
    try {
      if (c.state !== 'running') {
        await c.resume();
      }
    } catch (error) {
      return false;
    }
    if (c.state === 'running' && !unlocked) {
      unlocked = true;
      emit('catena:audio-unlocked', getState());
      emit('catena:audio-changed', getState());
    }
    return c.state === 'running';
  }

  function getState() {
    return {
      supported: Boolean(audioContextClass()),
      unlocked: unlocked,
      contextState: ctx ? ctx.state : 'sospeso',
      volume: settings.volume,
      muted: settings.muted
    };
  }

  function setVolume(value) {
    const v = Number(value);
    if (!Number.isFinite(v)) {
      return settings;
    }
    settings.volume = clamp(v, 0, 1);
    saveSettings();
    applyVolume();
    emit('catena:audio-changed', getState());
    return getState();
  }

  function setMuted(muted) {
    settings.muted = Boolean(muted);
    saveSettings();
    applyVolume();
    emit('catena:audio-changed', getState());
    return getState();
  }

  function toggleMute() {
    return setMuted(!settings.muted);
  }

  /* --------------------------------------------------------------------------
   *  Note musicali
   * ------------------------------------------------------------------------ */

  function noteToMidi(name) {
    if (typeof name !== 'string') {
      return null;
    }
    const match = NOTE_PATTERN.exec(name.trim());
    if (!match) {
      return null;
    }
    const semitone = NOTE_SEMITONES[match[1]];
    if (semitone === undefined) {
      return null;
    }
    const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
    const octave = parseInt(match[3], 10);
    const midi = (octave + 1) * 12 + semitone + accidental;
    return midi >= 0 && midi <= 127 ? midi : null;
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function countBeats(sequence) {
    if (!Array.isArray(sequence)) {
      return 0;
    }
    let total = 0;
    for (let i = 0; i < sequence.length; i++) {
      const item = sequence[i];
      if (Array.isArray(item)) {
        const beats = Number(item[1]);
        if (Number.isFinite(beats) && beats > 0) {
          total += beats;
        }
      }
    }
    return total;
  }

  /** Durata stimata di una traccia, in secondi. */
  function estimateTracciaDuration(traccia) {
    if (!traccia || typeof traccia !== 'object') {
      return 0;
    }
    if (traccia.tipo === 'audio') {
      return Number(traccia.durata) > 0 ? Number(traccia.durata) : 0;
    }
    const bpm = Number(traccia.bpm) > 0 ? clamp(Number(traccia.bpm), 30, 260) : 120;
    const beats = Math.max(countBeats(traccia.melodia), countBeats(traccia.basso), 1);
    return beats * (60 / bpm);
  }

  /* --------------------------------------------------------------------------
   *  Sintesi delle note
   * ------------------------------------------------------------------------ */

  /**
   * Crea una singola nota sintetizzata.
   * instrument: "chiptune" | "piano" | "synth" | "bass-chiptune" | "bass-piano" | "bass-synth"
   * Ritorna { stop() } per interrompere subito la nota.
   */
  function createNote(c, destination, instrument, freq, when, dur, level) {
    const isBass = instrument.indexOf('bass-') === 0;
    const base = isBass ? instrument.slice(5) : instrument;
    const levelValue = Number.isFinite(level) ? level : 1;

    if (base === 'piano') {
      const osc = c.createOscillator();
      osc.type = isBass ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, when);
      const harm = c.createOscillator();
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, when);
      const g = c.createGain();
      const hg = c.createGain();
      hg.gain.value = isBass ? 0 : 0.22;
      const peak = Math.max(0.0002, (isBass ? 0.26 : 0.2) * levelValue);
      const releaseAt = when + Math.max(0.24, dur + (isBass ? 0.08 : 0.35));
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, releaseAt);
      osc.connect(g);
      if (!isBass) {
        harm.connect(hg);
        hg.connect(g);
      }
      g.connect(destination);
      osc.start(when);
      harm.start(when);
      const stopAt = releaseAt + 0.06;
      osc.stop(stopAt);
      harm.stop(stopAt);
      return {
        stop: function () {
          try {
            osc.stop();
            harm.stop();
          } catch (error) {
            /* già ferma */
          }
        }
      };
    }

    if (base === 'synth') {
      const osc = c.createOscillator();
      osc.type = isBass ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, when);
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(
        isBass ? 600 : Math.min(4200, Math.max(700, freq * 5)),
        when
      );
      filter.Q.value = isBass ? 0.7 : 1.1;
      const g = c.createGain();
      const peak = Math.max(0.0002, (isBass ? 0.24 : 0.13) * levelValue);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.02);
      g.gain.setTargetAtTime(peak * 0.55, when + 0.03, 0.12);
      g.gain.setTargetAtTime(0.0001, when + Math.max(0.05, dur * 0.9), 0.04);
      osc.connect(filter);
      filter.connect(g);
      g.connect(destination);
      osc.start(when);
      osc.stop(when + dur + 0.3);
      return {
        stop: function () {
          try {
            osc.stop();
          } catch (error) {
            /* già ferma */
          }
        }
      };
    }

    /* chiptune (predefinito) */
    const osc2 = c.createOscillator();
    osc2.type = isBass ? 'triangle' : 'square';
    osc2.frequency.setValueAtTime(freq, when);
    const g2 = c.createGain();
    const peak2 = Math.max(0.0002, (isBass ? 0.24 : 0.11) * levelValue);
    g2.gain.setValueAtTime(0.0001, when);
    g2.gain.linearRampToValueAtTime(peak2, when + 0.012);
    g2.gain.setTargetAtTime(peak2 * 0.62, when + 0.02, 0.09);
    g2.gain.setTargetAtTime(0.0001, when + Math.max(0.03, dur * 0.92), 0.03);
    osc2.connect(g2);
    g2.connect(destination);
    osc2.start(when);
    osc2.stop(when + dur + 0.15);
    return {
      stop: function () {
        try {
          osc2.stop();
        } catch (error) {
          /* già ferma */
        }
      }
    };
  }

  /** Programma una sequenza di note; ritorna { endTime, nodes }. */
  function scheduleVoice(c, destination, sequence, startTime, secPerBeat, instrument, level) {
    const nodes = [];
    let cursor = startTime;
    if (!Array.isArray(sequence)) {
      return { endTime: startTime, nodes: nodes };
    }
    for (let i = 0; i < sequence.length; i++) {
      const entry = sequence[i];
      if (!Array.isArray(entry) || entry.length < 2) {
        continue;
      }
      const beats = Number(entry[1]);
      if (!Number.isFinite(beats) || beats <= 0) {
        continue;
      }
      const spent = beats * secPerBeat;
      const name = String(entry[0]);
      if (name !== 'R') {
        const midi = noteToMidi(name);
        if (midi !== null) {
          const node = createNote(
            c,
            destination,
            instrument,
            midiToFreq(midi),
            cursor,
            Math.max(0.05, spent * 0.96),
            level
          );
          if (node) {
            nodes.push(node);
          }
        }
      }
      cursor += spent;
    }
    return { endTime: cursor, nodes: nodes };
  }

  /* --------------------------------------------------------------------------
   *  Riproduzione tracce (sintesi e MP3)
   * ------------------------------------------------------------------------ */

  function failedHandle(error) {
    return {
      kind: 'music',
      duration: 0,
      loop: false,
      stop: function () {},
      finished: Promise.resolve({ ok: false, error: error || 'Riproduzione non disponibile' })
    };
  }

  function playSynthTraccia(c, traccia, options) {
    const bpm = Number(traccia.bpm) > 0 ? clamp(Number(traccia.bpm), 30, 260) : 120;
    const secPerBeat = 60 / bpm;
    const instrument = INSTRUMENTS.indexOf(traccia.strumento) !== -1 ? traccia.strumento : 'chiptune';
    const melodia = Array.isArray(traccia.melodia) ? traccia.melodia : [];
    const basso = Array.isArray(traccia.basso) ? traccia.basso : [];
    const duration = Math.max(countBeats(melodia), countBeats(basso), 1) * secPerBeat;
    const volume = Number.isFinite(Number(options.volume)) ? clamp(Number(options.volume), 0, 2) : 1;
    const loop = Boolean(options.loop);

    let stopped = false;
    let finishedResolved = false;
    let resolveFinished;
    const finished = new Promise(function (resolve) {
      resolveFinished = resolve;
    });

    const output = c.createGain();
    output.gain.value = 0.9 * volume;
    output.connect(musicGain);

    const nodes = [];
    const timers = [];

    function finish(result) {
      if (finishedResolved) {
        return;
      }
      finishedResolved = true;
      resolveFinished(result);
    }

    function teardown() {
      timers.forEach(function (timer) {
        clearTimeout(timer);
      });
      nodes.splice(0).forEach(function (node) {
        try {
          node.stop();
        } catch (error) {
          /* ignora */
        }
      });
      try {
        output.disconnect();
      } catch (error) {
        /* ignora */
      }
      activeHandles.delete(handle);
    }

    function scheduleIteration(startAt, first) {
      if (stopped) {
        return;
      }
      const t0 = Math.max(startAt, c.currentTime + 0.05);
      const melody = scheduleVoice(c, output, melodia, t0, secPerBeat, instrument, 1);
      const bass = basso.length
        ? scheduleVoice(c, output, basso, t0, secPerBeat, 'bass-' + instrument, 1)
        : null;
      if (melody.nodes.length) {
        nodes.push.apply(nodes, melody.nodes);
      }
      if (bass && bass.nodes.length) {
        nodes.push.apply(nodes, bass.nodes);
      }
      const endTime = Math.max(melody.endTime, bass ? bass.endTime : 0);

      if (loop) {
        const waitMs = Math.max(40, (endTime - c.currentTime) * 1000 - 15);
        timers.push(
          setTimeout(function () {
            if (!stopped) {
              scheduleIteration(c.currentTime + 0.02, false);
            }
          }, waitMs)
        );
      } else if (first) {
        const waitMs = Math.max(0, (endTime - c.currentTime) * 1000);
        timers.push(
          setTimeout(function () {
            if (!stopped) {
              stopped = true;
              teardown();
              finish({ ok: true });
            }
          }, waitMs)
        );
      }
    }

    const handle = {
      kind: 'music',
      duration: duration,
      loop: loop,
      finished: finished,
      stop: function () {
        if (stopped && finishedResolved) {
          return;
        }
        stopped = true;
        teardown();
        finish({ ok: true, stopped: true });
      }
    };

    activeHandles.add(handle);
    scheduleIteration(c.currentTime + 0.08, true);
    return handle;
  }

  function playAudioTraccia(c, traccia, options) {
    let stopped = false;
    let finishedResolved = false;
    let audio = null;
    let sourceNode = null;
    let gainNode = null;
    let stopTimer = null;
    let resolveFinished;
    const finished = new Promise(function (resolve) {
      resolveFinished = resolve;
    });

    function finish(result) {
      if (!finishedResolved) {
        finishedResolved = true;
        resolveFinished(result);
      }
    }

    function cleanup() {
      if (stopTimer) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      try {
        if (sourceNode) {
          sourceNode.disconnect();
        }
      } catch (error) {
        /* ignora */
      }
      try {
        if (gainNode) {
          gainNode.disconnect();
        }
      } catch (error) {
        /* ignora */
      }
      if (audio) {
        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch (error) {
          /* ignora */
        }
      }
      activeHandles.delete(handle);
    }

    function stopNow(result) {
      if (stopped) {
        return;
      }
      stopped = true;
      cleanup();
      finish(result || { ok: true, stopped: true });
    }

    function fail(message) {
      if (stopped) {
        return;
      }
      stopped = true;
      cleanup();
      finish({ ok: false, error: message });
    }

    const handle = {
      kind: 'music',
      duration: Number(traccia.durata) > 0 ? Number(traccia.durata) : 0,
      loop: false,
      finished: finished,
      stop: function () {
        stopNow({ ok: true, stopped: true });
      }
    };

    const resolveAudio = options.resolveAudio;
    if (typeof resolveAudio !== 'function') {
      finish({ ok: false, error: 'Nessun risolutore audio disponibile per gli MP3' });
      return handle;
    }

    Promise.resolve()
      .then(function () {
        return resolveAudio(traccia.file);
      })
      .then(function (url) {
        if (stopped) {
          return;
        }
        if (!url) {
          throw new Error('File audio non trovato in memoria');
        }
        const AudioCtor = global.Audio || global.HTMLAudioElement;
        if (!AudioCtor) {
          throw new Error('Riproduttore audio non disponibile');
        }
        audio = new AudioCtor();
        audio.preload = 'auto';
        audio.src = url;

        gainNode = c.createGain();
        gainNode.gain.value = Number.isFinite(Number(options.volume))
          ? clamp(Number(options.volume), 0, 2)
          : 1;
        gainNode.connect(musicGain);

        let connected = false;
        try {
          sourceNode = c.createMediaElementSource(audio);
          sourceNode.connect(gainNode);
          connected = true;
        } catch (error) {
          connected = false;
        }
        if (!connected) {
          audio.volume = clamp(gainNode.gain.value, 0, 1);
          try {
            gainNode.disconnect();
          } catch (error) {
            /* ignora */
          }
          gainNode = null;
        }

        audio.addEventListener('ended', function () {
          if (!stopped) {
            stopped = true;
            cleanup();
            finish({ ok: true });
          }
        });
        audio.addEventListener('error', function () {
          if (!stopped) {
            fail('Impossibile leggere il file audio');
          }
        });

        const startAt = Math.max(0, Number(traccia.inizio) || 0);
        const clipLength = Number(traccia.durata) > 0 ? Number(traccia.durata) : 0;

        const begin = function () {
          if (stopped) {
            return;
          }
          try {
            if (startAt > 0) {
              audio.currentTime = startAt;
            }
          } catch (error) {
            /* ignora */
          }
          const promise = audio.play();
          if (promise && typeof promise.catch === 'function') {
            promise.catch(function (error) {
              if (!stopped) {
                fail(
                  'Riproduzione bloccata dal browser' +
                    (error && error.message ? ': ' + error.message : '')
                );
              }
            });
          }
          if (clipLength > 0) {
            stopTimer = setTimeout(function () {
              if (!stopped) {
                stopNow({ ok: true });
              }
            }, clipLength * 1000);
          }
        };

        if (audio.readyState >= 1) {
          begin();
        } else {
          audio.addEventListener('loadedmetadata', begin, { once: true });
        }
      })
      .catch(function (error) {
        if (!stopped) {
          fail(error && error.message ? error.message : String(error));
        }
      });

    activeHandles.add(handle);
    return handle;
  }

  /**
   * Riproduce una traccia (sintesi o MP3).
   * options: { volume, loop, packId, resolveAudio(file) -> Promise<url> }
   * Ritorna un handle: { duration, loop, stop(), finished: Promise<{ok, error?}> }
   */
  function playTraccia(traccia, options) {
    options = options || {};
    const c = ensureContext();
    if (!c) {
      return failedHandle('Web Audio API non disponibile su questo dispositivo');
    }
    if (c.state === 'suspended') {
      c.resume().catch(function () {});
    }
    if (!traccia || typeof traccia !== 'object') {
      return failedHandle('Traccia non valida');
    }
    if (traccia.tipo === 'audio') {
      return playAudioTraccia(c, traccia, options);
    }
    return playSynthTraccia(c, traccia, options);
  }

  function stopAll() {
    Array.from(activeHandles).forEach(function (handle) {
      try {
        handle.stop();
      } catch (error) {
        /* ignora */
      }
    });
    activeHandles.clear();
  }

  /* --------------------------------------------------------------------------
   *  Effetti sonori sintetizzati
   * ------------------------------------------------------------------------ */

  function sfxTone(c, opts) {
    const t = c.currentTime + (opts.start || 0);
    const dur = opts.dur || 0.1;
    const osc = c.createOscillator();
    osc.type = opts.type || 'square';
    osc.frequency.setValueAtTime(opts.freq, t);
    if (opts.toFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.toFreq), t + dur);
    }
    const g = c.createGain();
    const gain = opts.gain || 0.12;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function sfxNoise(c, opts) {
    const t = c.currentTime + (opts.start || 0);
    const dur = opts.dur || 0.3;
    const length = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(opts.from || 400, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.to || 2600), t + dur);
    const g = c.createGain();
    const gain = opts.gain || 0.15;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function arpeggio(c, freqs, opts) {
    opts = opts || {};
    freqs.forEach(function (freq, index) {
      sfxTone(c, {
        freq: freq,
        type: opts.type || 'triangle',
        start: (opts.start || 0) + index * (opts.step || 0.085),
        dur: opts.dur || 0.16,
        gain: opts.gain || 0.13
      });
    });
  }

  const SFX = {
    click: function (c) {
      sfxTone(c, { freq: 700, toFreq: 520, type: 'square', dur: 0.055, gain: 0.09 });
    },
    nav: function (c) {
      sfxTone(c, { freq: 520, toFreq: 760, type: 'sine', dur: 0.09, gain: 0.1 });
    },
    select: function (c) {
      sfxTone(c, { freq: 880, type: 'triangle', dur: 0.08, gain: 0.12 });
      sfxTone(c, { freq: 1320, type: 'triangle', start: 0.055, dur: 0.1, gain: 0.1 });
    },
    correct: function (c) {
      arpeggio(c, [523.25, 659.25, 783.99, 1046.5], { type: 'triangle', step: 0.085, dur: 0.18, gain: 0.14 });
    },
    win: function (c) {
      arpeggio(c, [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98], {
        type: 'square',
        step: 0.13,
        dur: 0.26,
        gain: 0.11
      });
    },
    wrong: function (c) {
      sfxTone(c, { freq: 311, toFreq: 196, type: 'sawtooth', dur: 0.3, gain: 0.12 });
      sfxTone(c, { freq: 233, toFreq: 147, type: 'sawtooth', start: 0.12, dur: 0.32, gain: 0.1 });
    },
    tick: function (c) {
      sfxTone(c, { freq: 1200, type: 'square', dur: 0.028, gain: 0.06 });
    },
    urgent: function (c) {
      sfxTone(c, { freq: 1500, type: 'square', dur: 0.05, gain: 0.09 });
    },
    timeout: function (c) {
      arpeggio(c, [196, 155, 110], { type: 'sawtooth', step: 0.2, dur: 0.24, gain: 0.13 });
    },
    reveal: function (c) {
      arpeggio(c, [880, 1175, 1568], { type: 'sine', step: 0.07, dur: 0.12, gain: 0.11 });
    },
    cash: function (c) {
      sfxTone(c, { freq: 1568, toFreq: 2093, type: 'triangle', dur: 0.12, gain: 0.12 });
      sfxTone(c, { freq: 2093, type: 'triangle', start: 0.08, dur: 0.16, gain: 0.11 });
    },
    whoosh: function (c) {
      sfxNoise(c, { dur: 0.34, gain: 0.13, from: 400, to: 2600 });
    },
    spin: function (c) {
      sfxTone(c, { freq: 900, toFreq: 600, type: 'square', dur: 0.05, gain: 0.07 });
      sfxNoise(c, { dur: 0.07, gain: 0.05, from: 1800, to: 900 });
    },
    buzz: function (c) {
      sfxTone(c, { freq: 170, toFreq: 120, type: 'sawtooth', dur: 0.32, gain: 0.14 });
    },
    pass: function (c) {
      sfxTone(c, { freq: 500, toFreq: 380, type: 'triangle', dur: 0.1, gain: 0.1 });
      sfxTone(c, { freq: 380, toFreq: 300, type: 'triangle', start: 0.1, dur: 0.12, gain: 0.09 });
    },
    doctor: function (c) {
      sfxTone(c, { freq: 880, type: 'square', dur: 0.16, gain: 0.1 });
      sfxTone(c, { freq: 880, type: 'square', start: 0.2, dur: 0.16, gain: 0.1 });
      sfxTone(c, { freq: 990, type: 'square', start: 0.5, dur: 0.16, gain: 0.1 });
      sfxTone(c, { freq: 990, type: 'square', start: 0.7, dur: 0.16, gain: 0.1 });
    }
  };

  /** Suona un effetto sonoro per nome. Ritorna true se avviato. */
  function playSfx(name) {
    const c = ensureContext();
    if (!c) {
      return false;
    }
    if (c.state === 'suspended') {
      c.resume().catch(function () {});
    }
    const definition = SFX[name];
    if (!definition) {
      return false;
    }
    try {
      definition(c);
      return true;
    } catch (error) {
      return false;
    }
  }

  /* --------------------------------------------------------------------------
   *  Inizializzazione
   * ------------------------------------------------------------------------ */

  function init() {
    if (!listenersBound && global.document) {
      listenersBound = true;
      ['pointerdown', 'keydown', 'touchstart'].forEach(function (eventName) {
        global.document.addEventListener(
          eventName,
          function () {
            unlock();
          },
          { capture: true, passive: true }
        );
      });
    }
    return getState();
  }

  global.CatenaAudio = {
    init: init,
    unlock: unlock,
    getState: getState,
    setVolume: setVolume,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playSfx: playSfx,
    playTraccia: playTraccia,
    stopAll: stopAll,
    stopMusic: stopAll,
    estimateTracciaDuration: estimateTracciaDuration,
    noteToMidi: noteToMidi,
    midiToFreq: midiToFreq,
    SFX_NAMES: Object.keys(SFX)
  };
})(typeof window !== 'undefined' ? window : this);
