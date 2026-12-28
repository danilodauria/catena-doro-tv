/* ============================================================================
 *  CATENA D'ORO: TV Party Edition — js/network.js
 *  ---------------------------------------------------------------------------
 *  Rete ibrida a zero dipendenze, con la TV come unico "server" di gioco:
 *
 *   1) TRASPORTO LOCALE (BroadcastChannel)
 *      Funziona sempre, offline, tra schede/finestre dello stesso browser sullo
 *      stesso dispositivo. È ideale per provare il gioco e per la modalità
 *      "telecomando in un'altra scheda" (es. tablet in modalità desktop).
 *
 *   2) STANZA ONLINE (WebRTC DataChannel + segnalazione PeerJS-compatibile)
 *      I telefoni sulla stessa Wi-Fi (o su reti diverse) si collegano alla TV
 *      con un codice stanza di 4 lettere. Il canale dati è diretto (P2P): dopo
 *      lo scambio iniziale nessun dato di gioco passa da internet.
 *      Se il broker non è raggiungibile (modalità aereo, rete isolate) la stanza
 *      resta attiva sul trasporto locale senza errori bloccanti.
 *
 *  Protocollo (JSON):
 *    { room, from, to, t, data }
 *    t: 'join' | 'welcome' | 'state' | 'action' | 'leave' | 'ping'
 *    - from: 'host' oppure clientId
 *    - to:   'host', 'all' oppure clientId
 *
 *  API:
 *    CatenaNetwork.makeRoomCode()
 *    CatenaNetwork.createHost({ room, onJoin, onAction, onLeave, onStatus, online })
 *        -> { room, broadcast(getData), send(clientId, t, data), close(),
 *             status(), clients() }
 *    CatenaNetwork.joinRoom({ room, name, onState, onFeedback, onStatus, onClose })
 *        -> Promise<{ clientId, playerId, room, transport, send(action), leave() }>
 *
 *  Licenza: MIT (vedi LICENSE)
 * ========================================================================== */

(function (global) {
  'use strict';

  const CHANNEL_NAME = 'catena-doro-net-v1';
  const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const PEER_PREFIX = 'catena-doro-';
  const PEER_BROKER = 'wss://0.peerjs.com:443/peerjs';
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' }
  ];

  /* --------------------------------------------------------------------------
   *  Utility
   * ------------------------------------------------------------------------ */

  function makeRoomCode() {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    return code;
  }

  function makeClientId(prefix) {
    return (prefix || 'c') + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function hasBroadcastChannel() {
    return typeof global.BroadcastChannel === 'function';
  }

  function hasWebRTC() {
    return typeof global.RTCPeerConnection === 'function';
  }

  function hasWebSocket() {
    return typeof global.WebSocket === 'function';
  }

  /** Capacità del browser per la stanza online: WebRTC (canale diretto) e WebSocket (abbinamento). */
  function hostCapabilities() {
    const webrtc = hasWebRTC();
    const websocket = hasWebSocket();
    return {
      webrtc: webrtc,
      websocket: websocket,
      broadcast: hasBroadcastChannel(),
      online: webrtc && websocket,
      missing: [!webrtc ? 'webrtc' : null, !websocket ? 'websocket' : null].filter(Boolean)
    };
  }

  function peerIdFor(room, suffix) {
    return PEER_PREFIX + String(room).toLowerCase() + '-' + suffix;
  }

  function parseSdp(sdp) {
    if (!sdp) {
      return null;
    }
    if (typeof sdp === 'string') {
      try {
        return JSON.parse(sdp);
      } catch (error) {
        return { type: 'offer', sdp: sdp };
      }
    }
    return sdp;
  }

  /* --------------------------------------------------------------------------
   *  Canale di segnalazione PeerJS-compatibile (WebSocket)
   *  Implementa solo lo scambio OFFER / ANSWER / CANDIDATE via broker.
   * ------------------------------------------------------------------------ */

  function BrokerConnection(id, handlers) {
    this.id = id;
    this.handlers = handlers || {};
    this.ws = null;
    this.open = false;
    this.closed = false;
    this.heartbeat = null;
  }

  BrokerConnection.prototype.connect = function () {
    const self = this;
    return new Promise(function (resolve) {
      if (!hasWebSocket()) {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = function (ok) {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };
      try {
        const token = Math.random().toString(36).slice(2, 12);
        const url =
          PEER_BROKER + '?key=peerjs&id=' + encodeURIComponent(self.id) +
          '&token=' + encodeURIComponent(token) + '&version=1.11.6';
        const ws = new global.WebSocket(url);
        self.ws = ws;
        const timer = setTimeout(function () {
          finish(false);
        }, 6000);
        ws.onopen = function () {
          /* il server conferma con {type:'OPEN'} */
        };
        ws.onmessage = function (event) {
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch (error) {
            return;
          }
          if (!msg || !msg.type) {
            return;
          }
          if (msg.type === 'OPEN') {
            self.open = true;
            clearTimeout(timer);
            self.startHeartbeat();
            finish(true);
            return;
          }
          if (msg.type === 'HEARTBEAT') {
            return;
          }
          if (msg.type === 'ERROR') {
            if (self.handlers.onError) {
              self.handlers.onError(msg.payload || msg);
            }
            return;
          }
          if (self.handlers.onSignal) {
            self.handlers.onSignal(msg);
          }
        };
        ws.onerror = function () {
          clearTimeout(timer);
          finish(false);
        };
        ws.onclose = function () {
          clearTimeout(timer);
          self.open = false;
          self.stopHeartbeat();
          finish(false);
          if (!self.closed && self.handlers.onClose) {
            self.handlers.onClose();
          }
        };
      } catch (error) {
        finish(false);
      }
    });
  };

  /** Il broker PeerJS chiude le connessioni inattive: invia un battito ogni 20 s. */
  BrokerConnection.prototype.startHeartbeat = function () {
    const self = this;
    this.stopHeartbeat();
    this.heartbeat = setInterval(function () {
      if (self.open && !self.closed) {
        self.send({ type: 'HEARTBEAT' });
      }
    }, 20000);
  };

  BrokerConnection.prototype.stopHeartbeat = function () {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  };

  BrokerConnection.prototype.send = function (message) {
    if (!this.ws || this.ws.readyState !== 1) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(message));
      return true;
    } catch (error) {
      return false;
    }
  };

  BrokerConnection.prototype.close = function () {
    this.closed = true;
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close();
      } catch (error) {
        /* ignora */
      }
    }
  };

  /* --------------------------------------------------------------------------
   *  Peer WebRTC: una connessione dati per client
   * ------------------------------------------------------------------------ */

  function PeerLink(pc, channel, broker, remoteId, connectionId, handlers) {
    this.pc = pc;
    this.channel = channel;
    this.broker = broker;
    this.remoteId = remoteId;
    this.connectionId = connectionId;
    this.handlers = handlers || {};
    this.ready = false;
    this.closeNotified = false;
    const self = this;
    pc.onicecandidate = function (event) {
      if (event.candidate && self.broker) {
        self.broker.send({
          type: 'CANDIDATE',
          dst: self.remoteId,
          payload: {
            candidate: event.candidate,
            type: 'data',
            connectionId: self.connectionId
          }
        });
      }
    };
    pc.onconnectionstatechange = function () {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        self.notifyClose();
      }
    };
    this.attachChannel(channel);
  }

  /** Avvisa la chiusura una sola volta (canale e stato della connessione possono coesistere). */
  PeerLink.prototype.notifyClose = function () {
    this.ready = false;
    if (this.closeNotified) {
      return;
    }
    this.closeNotified = true;
    if (this.handlers.onClose) {
      this.handlers.onClose();
    }
  };

  PeerLink.prototype.attachChannel = function (channel) {
    const self = this;
    if (!channel || this.attached) {
      return;
    }
    this.attached = true;
    this.channel = channel;
    channel.onopen = function () {
      self.ready = true;
      if (self.handlers.onOpen) {
        self.handlers.onOpen();
      }
    };
    channel.onmessage = function (event) {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      if (self.handlers.onMessage) {
        self.handlers.onMessage(data, self);
      }
    };
    channel.onclose = function () {
      self.notifyClose();
    };
  };

  PeerLink.prototype.send = function (data) {
    if (!this.channel || this.channel.readyState !== 'open') {
      return false;
    }
    try {
      this.channel.send(JSON.stringify(data));
      return true;
    } catch (error) {
      return false;
    }
  };

  PeerLink.prototype.close = function () {
    try {
      if (this.channel) {
        this.channel.close();
      }
      this.pc.close();
    } catch (error) {
      /* ignora */
    }
  };

  /* --------------------------------------------------------------------------
   *  HOST
   * ------------------------------------------------------------------------ */

  function createHost(options) {
    options = options || {};
    const room = String(options.room || makeRoomCode()).toUpperCase();
    const host = {
      room: room,
      online: false,
      local: false,
      closed: false
    };
    const localClients = new Set();
    const peerLinks = new Map(); /* clientId -> PeerLink */
    const pendingOffers = new Map(); /* connectionId -> {src, pc, candidateQueue} */
    const hostInstance = Math.random().toString(36).slice(2) + Date.now().toString(36);
    let broker = null;
    let bc = null;
    const self = host;

    function statusInfo() {
      return {
        room: room,
        local: self.local,
        online: self.online,
        transport: self.online ? 'online' : self.local ? 'locale' : 'nessuno',
        clients: clientIds()
      };
    }

    function emitStatus() {
      if (typeof options.onStatus === 'function') {
        try {
          options.onStatus(statusInfo());
        } catch (error) {
          /* ignora */
        }
      }
    }

    function clientIds() {
      const ids = new Set();
      localClients.forEach(function (id) {
        ids.add(id);
      });
      peerLinks.forEach(function (link, id) {
        if (link.ready) {
          ids.add(id);
        }
      });
      return Array.from(ids);
    }

    function handleIncoming(message, reply, viaLocal) {
      if (!message || message.room !== room || self.closed) {
        return;
      }
      const data = message.data || {};
      const from = message.from;
      if (message.t === 'ping') {
        /* Battito del telefono: se la TV non risponde o si è riavviata, il
         * telefono chiude il collegamento e si ricollega da solo. */
        if (from) {
          reply({ room: room, from: 'host', to: from, t: 'pong', data: { hostInstance: hostInstance } });
        }
        return;
      }
      if (message.t === 'join') {
        const clientId = String(from || '');
        if (!clientId) {
          return;
        }
        let result;
        try {
          result = options.onJoin ? options.onJoin({ clientId: clientId, name: data.name }) : { ok: true };
        } catch (error) {
          result = { ok: false, error: error && error.message ? error.message : String(error) };
        }
        if (result && result.ok) {
          if (viaLocal) {
            localClients.add(clientId);
          }
          reply({ room: room, from: 'host', to: clientId, t: 'welcome', data: Object.assign({}, result, { hostInstance: hostInstance }) });
          emitStatus();
        } else {
          reply({
            room: room,
            from: 'host',
            to: clientId,
            t: 'welcome',
            data: { ok: false, error: (result && result.error) || 'Ingresso non consentito' }
          });
        }
        return;
      }
      if (message.t === 'action') {
        if (typeof options.onAction === 'function') {
          options.onAction({ clientId: from, action: data.action || data });
        }
        return;
      }
      if (message.t === 'leave') {
        if (viaLocal) {
          localClients.delete(from);
        }
        if (typeof options.onLeave === 'function') {
          options.onLeave({ clientId: from });
        }
        emitStatus();
      }
    }

    /* --- Trasporto locale (BroadcastChannel) --- */
    if (hasBroadcastChannel()) {
      try {
        bc = new global.BroadcastChannel(CHANNEL_NAME);
        self.local = true;
        bc.onmessage = function (event) {
          handleIncoming(event.data, function (out) {
            try {
              bc.postMessage(out);
            } catch (error) {
              /* ignora */
            }
          }, true);
        };
      } catch (error) {
        self.local = false;
      }
    }

    /* --- Trasporto online (broker + WebRTC) --- */
    function setupBroker() {
      if (!hasWebRTC()) {
        return;
      }
      const hostId = peerIdFor(room, 'host');
      broker = new BrokerConnection(hostId, {
        onSignal: function (msg) {
          if (msg.type === 'OFFER') {
            acceptOffer(msg);
          } else if (msg.type === 'CANDIDATE') {
            const payload = msg.payload || {};
            const pending = pendingOffers.get(payload.connectionId);
            if (pending) {
              if (pending.pc.remoteDescription && pending.pc.remoteDescription.type) {
                pending.pc.addIceCandidate(payload.candidate).catch(function () {});
              } else {
                pending.candidates.push(payload.candidate);
              }
            }
          }
        },
        onError: function () {
          /* ignora errori non bloccanti del broker */
        },
        onClose: function () {
          self.online = false;
          emitStatus();
        }
      });
      broker
        .connect()
        .then(function (ok) {
          self.online = ok;
          emitStatus();
        })
        .catch(function () {
          self.online = false;
          emitStatus();
        });
    }

    function acceptOffer(msg) {
      const payload = msg.payload || {};
      const src = msg.src;
      const connectionId = payload.connectionId || 'dc_' + src;
      try {
        const pc = new global.RTCPeerConnection({ iceServers: ICE_SERVERS });
        const pending = { src: src, pc: pc, candidates: [], connectionId: connectionId };
        pendingOffers.set(connectionId, pending);
        pc.ondatachannel = function (event) {
          const link = new PeerLink(pc, event.channel, broker, src, connectionId, {
            onMessage: function (data) {
              /* il primo messaggio utile è sempre 'join': registriamo il client */
              if (data && data.from) {
                pending.clientId = data.from;
                peerLinks.set(data.from, link);
              }
              if (data && data.t === 'leave') {
                pending.leftNotified = true;
              }
              handleIncoming(data, function (out) {
                link.send(out);
              }, false);
            },
            onClose: function () {
              if (pending.clientId && peerLinks.get(pending.clientId) === link) {
                peerLinks.delete(pending.clientId);
              }
              pendingOffers.delete(connectionId);
              /* Canale caduto senza messaggio di uscita: per la TV è un'uscita. */
              if (pending.clientId && !pending.leftNotified && typeof options.onLeave === 'function') {
                options.onLeave({ clientId: pending.clientId });
              }
              emitStatus();
            }
          });
          pending.link = link;
        };
        const offerSdp = parseSdp(payload.sdp);
        pc.setRemoteDescription(offerSdp)
          .then(function () {
            return pc.createAnswer();
          })
          .then(function (answer) {
            return pc.setLocalDescription(answer).then(function () {
              broker.send({
                type: 'ANSWER',
                dst: src,
                payload: {
                  sdp: { type: 'answer', sdp: pc.localDescription.sdp },
                  type: 'data',
                  connectionId: connectionId,
                  browser: 'catena-doro'
                }
              });
              pending.candidates.splice(0).forEach(function (cand) {
                pc.addIceCandidate(cand).catch(function () {});
              });
            });
          })
          .catch(function () {
            pendingOffers.delete(connectionId);
          });
      } catch (error) {
        /* ignora */
      }
    }

    if (options.online !== false && global.navigator && global.navigator.onLine !== false) {
      setupBroker();
    }

    /* --- API host --- */

    /** Invia lo stato personalizzato a tutti i client collegati (locale + online). */
    host.broadcast = function (buildForClient) {
      if (self.closed) {
        return;
      }
      clientIds().forEach(function (clientId) {
        let data;
        try {
          data = buildForClient(clientId);
        } catch (error) {
          return;
        }
        if (!data) {
          return;
        }
        const out = { room: room, from: 'host', to: clientId, t: 'state', data: data };
        const link = peerLinks.get(clientId);
        if (link && link.ready) {
          link.send(out);
        } else if (bc) {
          try {
            bc.postMessage(out);
          } catch (error) {
            /* ignora */
          }
        }
      });
    };

    /** Invia un messaggio mirato a un solo client. */
    host.send = function (clientId, t, data) {
      const out = { room: room, from: 'host', to: clientId, t: t, data: data };
      const link = peerLinks.get(clientId);
      if (link && link.ready) {
        link.send(out);
      } else if (bc) {
        try {
          bc.postMessage(out);
        } catch (error) {
          /* ignora */
        }
      }
    };

    host.status = statusInfo;
    host.clients = clientIds;
    host.close = function () {
      self.closed = true;
      if (bc) {
        try {
          bc.postMessage({ room: room, from: 'host', to: 'all', t: 'leave', data: { host: true } });
          bc.close();
        } catch (error) {
          /* ignora */
        }
      }
      peerLinks.forEach(function (link) {
        link.close();
      });
      peerLinks.clear();
      pendingOffers.forEach(function (pending) {
        try {
          pending.pc.close();
        } catch (error) {
          /* ignora */
        }
      });
      pendingOffers.clear();
      if (broker) {
        broker.close();
      }
      self.online = false;
      self.local = false;
      emitStatus();
    };

    emitStatus();
    return host;
  }

  /* --------------------------------------------------------------------------
   *  CLIENT (telefono / telecomando)
   * ------------------------------------------------------------------------ */

  function joinRoom(options) {
    options = options || {};
    const room = String(options.room || '').toUpperCase().trim();
    const name = String(options.name || '').trim().slice(0, 16) || 'Giocatore';
    const clientId = makeClientId('c');

    return new Promise(function (resolve, reject) {
      if (!/^[A-Z0-9]{4}$/.test(room)) {
        reject(new Error('Il codice stanza deve avere 4 caratteri (lettere e numeri).'));
        return;
      }
      const state = {
        settled: false,
        welcome: null,
        hostInstance: '',
        bc: null,
        broker: null,
        pc: null,
        channel: null,
        usedOnline: false,
        closed: false
      };
      let timeout = null;
      let keepalive = null;
      let lastHostSeen = 0;
      let keepaliveNotified = false;

      function stopKeepalive() {
        if (keepalive) {
          clearInterval(keepalive);
          keepalive = null;
        }
      }

      function cleanup() {
        if (timeout) {
          clearTimeout(timeout);
          timeout = null;
        }
      }

      function failAll(message) {
        if (state.settled) {
          return;
        }
        state.settled = true;
        shutdown(true);
        reject(new Error(message));
      }

      function reportStatus(extra) {
        if (typeof options.onStatus === 'function') {
          try {
            options.onStatus(Object.assign({ room: room, clientId: clientId }, state.welcome ? { connected: true } : {}, extra || {}));
          } catch (error) {
            /* ignora */
          }
        }
      }

      function handleMessage(message) {
        if (!message || message.room !== room || state.closed) {
          return;
        }
        if (message.to && message.to !== clientId && message.to !== 'all') {
          return;
        }
        lastHostSeen = Date.now();
        if (message.t === 'pong') {
          const hid = message.data && message.data.hostInstance;
          if (state.hostInstance && hid && hid !== state.hostInstance) {
            stopKeepalive();
            shutdown(false);
            if (!keepaliveNotified && typeof options.onClose === 'function') {
              keepaliveNotified = true;
              options.onClose('Connessione con la TV interrotta.');
            }
          }
          return;
        }
        if (message.t === 'welcome') {
          if (state.settled) {
            return;
          }
          const data = message.data || {};
          if (!data.ok) {
            failAll(data.error || 'Ingresso rifiutato dalla TV.');
            return;
          }
          state.welcome = data;
          state.hostInstance = data.hostInstance || '';
          cleanup();
          state.settled = true;
          /* Battito ogni 2,5 s: se la TV non risponde per 9 s, il telefono
           * chiude il collegamento e l'app avvia la riconnessione automatica. */
          stopKeepalive();
          lastHostSeen = Date.now();
          keepalive = setInterval(function () {
            if (state.closed) {
              stopKeepalive();
              return;
            }
            sendEnvelope({ room: room, from: clientId, to: 'host', t: 'ping', data: {} }, false);
            if (Date.now() - lastHostSeen > 9000) {
              stopKeepalive();
              shutdown(false);
              if (!keepaliveNotified && typeof options.onClose === 'function') {
                keepaliveNotified = true;
                options.onClose('Connessione con la TV interrotta.');
              }
            }
          }, 2500);
          reportStatus({ connected: true });
          resolve(api);
          return;
        }
        if (message.t === 'state') {
          if (typeof options.onState === 'function') {
            options.onState(message.data || {});
          }
          return;
        }
        if (message.t === 'feedback') {
          if (typeof options.onFeedback === 'function') {
            options.onFeedback(message.data || {});
          }
          return;
        }
        if (message.t === 'leave' && message.data && message.data.host) {
          if (!state.settled) {
            failAll('La TV ha chiuso la stanza.');
            return;
          }
          shutdown(false);
          if (typeof options.onClose === 'function') {
            options.onClose('La TV ha chiuso la stanza.');
          }
        }
      }

      function channelOpen() {
        return Boolean(state.channel && state.channel.readyState === 'open');
      }

      /**
       * Invia un messaggio al host. Se il canale diretto (online) è aperto,
       * si usa solo quello; altrimenti si usa il trasporto locale. Con
       * both=true (solo per il primo 'join') si prova anche il locale, così
       * una TV sulla stessa macchina risponde comunque.
       */
      function sendEnvelope(message, both) {
        let sent = false;
        if (channelOpen()) {
          try {
            state.channel.send(JSON.stringify(message));
            sent = true;
          } catch (error) {
            /* ignora */
          }
        }
        if (state.bc && (both || !channelOpen())) {
          try {
            state.bc.postMessage(message);
            sent = true;
          } catch (error) {
            /* ignora */
          }
        }
        return sent;
      }

      function sendJoin(both) {
        sendEnvelope({ room: room, from: clientId, to: 'host', t: 'join', data: { name: name } }, both !== false);
        reportStatus({ transport: channelOpen() ? 'online' : 'locale' });
      }

      function tryLocal() {
        if (!hasBroadcastChannel()) {
          return;
        }
        try {
          state.bc = new global.BroadcastChannel(CHANNEL_NAME);
          state.bc.onmessage = function (event) {
            handleMessage(event.data);
          };
          sendJoin();
        } catch (error) {
          state.bc = null;
        }
      }

      function tryOnline() {
        if (!hasWebRTC() || !hasWebSocket() || (global.navigator && global.navigator.onLine === false)) {
          return;
        }
        const hostPeerId = peerIdFor(room, 'host');
        const myPeerId = peerIdFor(room, 'c-' + clientId);
        const broker = new BrokerConnection(myPeerId, {
          onSignal: function (msg) {
            if (msg.type === 'ANSWER') {
              const payload = msg.payload || {};
              const sdp = parseSdp(payload.sdp);
              if (!state.pc || !sdp) {
                return;
              }
              state.pc
                .setRemoteDescription(sdp)
                .then(function () {
                  (pendingCandidates.splice(0)).forEach(function (cand) {
                    state.pc.addIceCandidate(cand).catch(function () {});
                  });
                  sendJoin();
                })
                .catch(function () {
                  /* ignora */
                });
            } else if (msg.type === 'CANDIDATE') {
              const payload = msg.payload || {};
              const candidate = payload.candidate;
              if (!candidate) {
                return;
              }
              if (state.pc && state.pc.remoteDescription && state.pc.remoteDescription.type) {
                state.pc.addIceCandidate(candidate).catch(function () {});
              } else {
                pendingCandidates.push(candidate);
              }
            }
          },
          onError: function () {},
          onClose: function () {
            if (state.channel) {
              state.channel.close();
            }
            state.channel = null;
          }
        });
        const pendingCandidates = [];
        state.broker = broker;
        broker
          .connect()
          .then(function (ok) {
            if (!ok) {
              return;
            }
            const pc = new global.RTCPeerConnection({ iceServers: ICE_SERVERS });
            state.pc = pc;
            pc.onicecandidate = function (event) {
              if (event.candidate) {
                broker.send({
                  type: 'CANDIDATE',
                  dst: hostPeerId,
                  payload: { candidate: event.candidate, type: 'data', connectionId: 'dc_' + clientId }
                });
              }
            };
            const channel = pc.createDataChannel('catena', { ordered: true });
            state.channel = channel;
            let onlineNotified = false;
            channel.onopen = function () {
              state.usedOnline = true;
              sendJoin(false);
              reportStatus({ transport: 'online' });
            };
            channel.onmessage = function (event) {
              let data;
              try {
                data = JSON.parse(event.data);
              } catch (error) {
                return;
              }
              handleMessage(data);
            };
            channel.onclose = function () {
              state.channel = null;
              if (state.usedOnline && state.welcome && !state.closed && !onlineNotified) {
                onlineNotified = true;
                shutdown(false);
                if (typeof options.onClose === 'function') {
                  options.onClose('Connessione con la TV interrotta.');
                }
              } else if (!state.closed) {
                reportStatus({ transport: 'locale' });
              }
            };
            return pc
              .createOffer()
              .then(function (offer) {
                return pc.setLocalDescription(offer);
              })
              .then(function () {
                broker.send({
                  type: 'OFFER',
                  dst: hostPeerId,
                  payload: {
                    sdp: { type: 'offer', sdp: pc.localDescription.sdp },
                    type: 'data',
                    connectionId: 'dc_' + clientId,
                    /* 'label' è obbligatorio per il broker PeerJS: senza, scarta l'OFFER */
                    label: 'dc_' + clientId,
                    browser: 'catena-doro',
                    serialization: 'binary',
                    reliable: true,
                    metadata: null
                  }
                });
              });
          })
          .catch(function () {
            /* ignora */
          });
      }

      /** Chiude tutto una sola volta; postLeave=true avvisa la TV che stiamo uscendo. */
      function shutdown(postLeave) {
        if (state.closed) {
          return;
        }
        state.closed = true;
        cleanup();
        stopKeepalive();
        const leaveMsg = { room: room, from: clientId, to: 'host', t: 'leave', data: {} };
        if (postLeave && channelOpen()) {
          try {
            state.channel.send(JSON.stringify(leaveMsg));
          } catch (error) {
            /* ignora */
          }
        }
        if (state.bc) {
          try {
            if (postLeave) {
              state.bc.postMessage(leaveMsg);
            }
            state.bc.close();
          } catch (error) {
            /* ignora */
          }
        }
        ['channel', 'pc', 'broker'].forEach(function (key) {
          if (state[key]) {
            try {
              state[key].close();
            } catch (error) {
              /* ignora */
            }
          }
        });
        state.bc = null;
        state.channel = null;
        state.pc = null;
        state.broker = null;
      }

      const api = {
        clientId: clientId,
        room: room,
        name: name,
        get playerId() {
          return state.welcome ? state.welcome.playerId : null;
        },
        get transport() {
          return state.channel && state.channel.readyState === 'open' ? 'online' : 'locale';
        },
        send: function (action) {
          return sendEnvelope({ room: room, from: clientId, to: 'host', t: 'action', data: { action: action } }, false);
        },
        leave: function () {
          shutdown(true);
        }
      };

      tryLocal();
      tryOnline();

      timeout = setTimeout(function () {
        if (!state.settled) {
          failAll('Nessuna TV ha risposto con il codice ' + room + '. Controlla il codice, che la TV sia in sala d\'attesa e che TV e telefono abbiano internet per l\'abbinamento.');
        }
      }, 6000);
    });
  }

  global.CatenaNetwork = {
    makeRoomCode: makeRoomCode,
    createHost: createHost,
    joinRoom: joinRoom,
    hasBroadcastChannel: hasBroadcastChannel,
    hasWebRTC: hasWebRTC,
    hasWebSocket: hasWebSocket,
    hostCapabilities: hostCapabilities
  };
})(typeof window !== 'undefined' ? window : this);
