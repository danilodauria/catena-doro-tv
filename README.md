# Catena d'Oro: TV Party Edition

**Autore:** Danilo D'Auria · **Motore:** v1.13.0 · Codice MIT · Quiz CC BY-SA 4.0

Quiz multiplayer da salotto ispirato ai grandi format televisivi italiani
(*L'Eredità*, *Affari Tuoi*, *La Ruota della Fortuna*, *Reazione a Catena*).

- **100% offline-first**: gira tutto nel browser (HTML5, CSS3, JavaScript ES6+).
  Nessun backend, nessun database remoto, nessun file audio esterno.
- **Zero dipendenze obbligatorie**: si ospita gratis su **GitHub Pages**.
- **Dual-screen**: Smart TV come schermo principale (HOST), smartphone come
  controller (CLIENT), oppure modalità a tavolo unico con un solo dispositivo.
- **Quiz musicale incluso**: quinta fase "Il Giradischi d'Oro" con 28 melodie
  originali sintetizzate in Web Audio API, sfide a 4 pulsanti colorati (stile
  SongPop), linea del tempo da ordinare (stile Hitster), la pagina **Riconosci**
  (cantanti, attori e film musicali da indovinare) e supporto per MP3 propri
  caricati dall'utente.
- **Aggiornamenti granulari**: il Motore di Gioco (Core App) e i singoli
  pacchetti quiz si aggiornano o eliminano in modo indipendente.

> **Stato del progetto — STEP 1, 2 e 3 completati (Core 1.13.0).**
> Il gioco è completo: PWA (manifest + icone + Service Worker), catalogo e
> sette pacchetti quiz: i quattro ufficiali alla 1.1.0 (tre classici con 7 set
> per fase e quello musicale `musica.json` con 10 sfide) più tre nuovi alla
> 1.0.0 (Bambini e Famiglia, Sport, Enogastronomia, 5 set per fase),
> interfaccia TV/telefono/tavolo (`index.html`, `style.css`, `js/app.js`,
> `js/game-ui.js`), motore audio (`js/audio-engine.js`), gestione offline e
> aggiornamenti granulari (`js/storage-updater.js`), **guide PDF
> auto-aggiornanti** (`js/guide-pdf-kit.js`, `js/guide-pdf.js`,
> `tools/build-guide.js`, `docs/`), rete con codice stanza
> (`js/network.js`), codici QR locali offline (`js/lean-qr.js`), motore delle 5
fasi (`js/game-engine.js`) e **Neura**,
> conduttrice virtuale opzionale (`js/neura.js`, spenta di default).

### Classificazione per età

**Gioco adatto a tutti — equivalente PEGI 3 / 3+.** Catena d'Oro non contiene
violenza, linguaggio offensivo, scene spaventose, acquisti né simulazioni di
gioco d'azzardo con denaro: è un quiz di cultura, spettacolo e musica adatto a
tutte le età. La dicitura è un'autodichiarazione basata sui contenuti (il
gioco non possiede una certificazione PEGI ufficiale) e corrisponde alla
fascia **PEGI 3** prevista dal sistema europeo PEGI, richiamato in Italia dalle
linee guida AGCOM sulla pubblicità ai minori. Il libretto PDF dedica alla
classificazione un capitolo intero con i riferimenti normativi.

---

## Alberatura del repository

```
catena-doro/
├── index.html                  # [STEP 2] Schermo HOST, controller, modali Guida e Offline
├── .nojekyll                   # GitHub Pages serve i file così come sono
├── style.css                   # [STEP 2] Interfaccia TV 10-foot e controller
├── manifest.json               # [STEP 1] Manifest PWA (TV, Android, iOS)
├── sw.js                       # [STEP 1] Service Worker (Core 1.13.0)
├── compatibilita.html          # Pagina TV senza JavaScript: Fire TV, Chromecast, HDMI, Cast
├── README.md                   # [STEP 1] Questo file
├── LICENSE                     # [STEP 1] MIT (codice) + nota CC BY-SA (dati)
├── docs/
│   ├── guida-catena-doro.pdf   # Libretto di istruzioni completo (generato)
│   ├── guida-rapida.pdf        # Guida rapida (generata)
│   └── guida-meta.json         # Versione, pagine e sha256 delle guide
├── tools/
│   └── build-guide.js          # Rigenera i PDF in docs/ (Node, zero dipendenze)
├── .github/workflows/
│   ├── pages.yml               # Robot: controlli, pubblicazione e verifica del sito
│   └── aggiorna-guida.yml      # Robot: rigenera i PDF, li committa e ripubblica
├── icons/
│   ├── icon.svg                # [STEP 1] Icona vettoriale
│   ├── icon-192.png            # [STEP 1] Icona PWA 192x192
│   ├── icon-512.png            # [STEP 1] Icona PWA 512x512
│   ├── icon-maskable-512.png   # [STEP 1] Icona maskable (Android / TV)
│   ├── apple-touch-icon.png    # [STEP 1] Icona iOS 180x180
│   ├── og-preview.png          # Anteprima 1200x630 per i link condivisi
│   └── logo-guide.jpg          # Logo incorporato nelle guide PDF
├── js/
│   ├── audio-engine.js         # [STEP 2] Web Audio API: effetti, melodie, MP3
│   ├── storage-updater.js      # [STEP 2] IndexedDB, catalogo, aggiornamenti
│   ├── guide-pdf-kit.js        # [STEP 2] Scrittore PDF 1.4 e disegni vettoriali
│   ├── guide-pdf.js            # [STEP 2] Contenuti e runtime delle guide PDF
│   ├── app.js                  # [STEP 2] Interfaccia: ruoli, offline, guida, audio, stanza
│   ├── network.js              # [STEP 3] Stanza: BroadcastChannel locale + WebRTC/PeerJS
│   ├── game-engine.js          # [STEP 3] Motore delle 5 fasi: turni, punti, timer
│   ├── game-ui.js              # [STEP 3] Disegno TV/telecomando e sessione host
│   ├── lean-qr.js              # [STEP 3] Libreria QR locale (lean-qr 2.7.4, MIT, offline)
│   ├── lean-qr.LICENSE.txt     # Licenza MIT di lean-qr
│   └── neura.js                # [STEP 4] Neura, conduttrice virtuale opzionale (offline)
└── data/
    ├── catalog.json            # [STEP 1] Indice versioni Core + pacchetti + guide
    ├── LICENSE.md              # [STEP 1] Licenza CC BY-SA 4.0 dei dati
    └── packs/
        ├── base.json           # [STEP 1] Pacchetto Base
        ├── cinema-tv.json      # [STEP 1] Pacchetto Cinema & TV
        ├── cultura.json        # [STEP 1] Pacchetto Cultura Generale
        ├── musica.json         # [STEP 1] Pacchetto Musicale: Il Giradischi d'Oro
        ├── bambini.json        # Pacchetto Bambini e Famiglia
        ├── sport.json          # Pacchetto Sport
        ├── enogastronomia.json # Pacchetto Enogastronomia
        └── audio/              # [STEP 1] Cartella per MP3 propri (.gitkeep)
```

Tutti i file elencati sono presenti e funzionanti.

---

## Pubblicazione automatica su GitHub Pages

Il gioco è pubblicato dal robot `.github/workflows/pages.yml` su GitHub Pages
all'indirizzo:

```
https://danilodauria.github.io/catena-doro/
```

Ogni push sul branch `main` fa partire tutto da solo:

1. **Test e pubblicazione** (`pages.yml`): controlla la sintassi JavaScript,
   verifica che `sw.js`, `data/catalog.json`, `js/storage-updater.js`,
   `docs/guida-meta.json` e `index.html` abbiano la stessa versione, rigenera
   le guide PDF (prova), pubblica il sito con `actions/deploy-pages` e infine
   controlla che online ci siano davvero lo `sw.js` di quella versione, la
   pagina con «Motore v…» e i PDF con la stessa impronta sha256 del repository.
2. **Aggiorna guide PDF** (`aggiorna-guida.yml`): quando cambiano `sw.js`,
   `js/guide-pdf*.js`, `data/catalog.json`, `data/packs/*.json`,
   `icons/logo-guide.jpg` o `tools/build-guide.js`, rigenera i PDF, li committa
   in `docs/` e chiede a `pages.yml` di ripubblicare il sito.

### Procedura di pubblicazione passo passo

1. Carica il progetto in un repository pubblico, nella radice del branch `main`.
2. Apri **Settings → Pages → Build and deployment** e scegli **Source: GitHub Actions** (non «Deploy from a branch»: il sito lo pubblica il robot).
3. Fai un push su `main` (oppure avvia a mano **Actions → Test e pubblicazione → Run workflow**).
4. Il robot `pages.yml` esegue tre lavori: **Verifiche** (sintassi JavaScript; stessa versione in `sw.js`, `data/catalog.json`, `js/storage-updater.js`, `docs/guida-meta.json` e `index.html`; rigenerazione di prova dei PDF), **Pubblicazione** (artefatto senza `.github/` e `tools/`, poi `actions/deploy-pages`) e **Il sito serve la versione giusta** (controlla online `sw.js`, «Motore v…» e i PDF con la stessa impronta sha256 del repository).
5. Il robot `aggiorna-guida.yml` parte quando cambiano `sw.js`, `js/guide-pdf*.js`, `data/catalog.json`, `data/packs/*.json`, `icons/logo-guide.jpg` o `tools/build-guide.js`: rigenera i PDF, li committa in `docs/` e chiede a `pages.yml` di ripubblicare.
6. Attendi la spunta verde su entrambi i robot nella scheda **Actions**. Per un altro account: fai un fork o copia il repository e ripeti i punti 1-2; il sito sarà su `https://<utente>.github.io/<repository>/`.

Tutti i percorsi sono relativi: l'app funziona sia in radice sia in una
sottocartella come quella di GitHub Pages.

### Controlli online: Service Worker e guide PDF

Dopo la pubblicazione, o dopo un aggiornamento, apri il sito in Chrome o Edge e fai questi controlli (F12 → **Application**):

| Controllo | Cosa deve succedere |
| --- | --- |
| Versione | Il footer mostra «Motore v1.13.0» e in **Gestione Offline → Stato del gioco** il Service Worker è «Attivo» e il catalogo è «v1.13.0». |
| Service Worker | In **Service Workers** c'è `sw.js` con stato *activated and is running* e scope uguale alla cartella del sito; la pagina è controllata (`navigator.serviceWorker.controller` presente). |
| Cache | In **Cache Storage** compare `catena-doro-core-1.13.0` con i file del Motore (`index.html`, `style.css`, `js/*`, icone, `manifest.json`) e le due guide in `docs/`; dopo aver scaricato i quiz compaiono anche `catena-doro-packs` e `catena-doro-meta`. |
| Prova offline | In **Gestione Offline** installa i pacchetti, poi F12 → **Network** → **Offline** e ricarica con F5: l'app si riapre dalla cache, il badge dice «Offline» e si gioca. |
| Guide PDF | Nel pannello **Libretto PDF** lo stato è «Guida aggiornata e pronta» con la versione del Motore; **Apri e visiona** e **Scarica PDF** funzionano per libretto e guida rapida. |
| Link diretti | `docs/guida-catena-doro.pdf`, `docs/guida-rapida.pdf` e `docs/guida-meta.json` rispondono 200 sotto l'indirizzo del sito e `guida-meta.json` riporta la stessa versione. |
| Aggiornamento | Nuova versione: ricarica due volte (o F12 → Service Workers → Unregister) e premi **Controlla aggiornamenti**; la guida si rigenera da sola e la versione coincide in footer, Gestione Offline e PDF. |

> **Nota HTTPS**: il Service Worker richiede HTTPS (o `http://localhost`).
> GitHub Pages fornisce HTTPS in automatico, quindi l'installazione PWA e il
> funzionamento offline sono attivi senza configurazione.

---

## Installazione e avvio sui dispositivi

### Smart TV (Samsung Tizen, LG webOS, Android TV, Google TV)

Sì, se il browser interno della TV è recente. Il browser della TV apre l'app e
mostra lo schermo condiviso; il telecomando muove il riquadro dorato con le
frecce, **OK/Invio** conferma, **Indietro/Esc** chiude i pannelli o torna alla
schermata precedente. Il pulsante **Schermo intero** in alto ingrandisce la
pagina a tutto schermo.

**Browser interni delle Smart TV: compatibilità e soluzione.** Il gioco usa
funzioni JavaScript e CSS moderne (`async/await`, griglia CSS). Molti browser
installati nelle TV più vecchie non le leggono: la pagina può restare ferma,
mostrare «Errore pagina» oppure non superare il collegamento HTTPS (TLS/SNI).
In quel caso nessuna modifica al sito basta: si gioca con un dispositivo
collegato via HDMI o trasmettendo lo schermo.

| TV o dispositivo | Motore interno | Esito | Soluzione |
| --- | --- | --- | --- |
| Samsung Tizen 2020+ (5.5 o più recente) | Chromium 69+ | Funziona | Apri il browser della TV |
| Samsung Tizen 2018–2019 (4.0 / 5.0) | Chromium 56–63 | Parziale (grafica semplificata) | Meglio un dispositivo HDMI |
| Samsung Tizen 2015–2017 (2.3 / 2.4 / 3.0) | WebKit / Chromium 47 | Non funziona | Fire TV Stick, dispositivo HDMI o Cast |
| LG webOS 2020+ (5.x o più recente) | Chromium 68+ | Funziona | Apri il browser della TV |
| LG webOS 2018–2019 (4.x) | Chromium 53 | Non funziona (manca `async/await`) | Fire TV Stick, dispositivo HDMI o Cast |
| LG webOS 2016–2017 o precedente (3.x / 2.x) | Chromium 38 / WebKit | Non funziona | Fire TV Stick, dispositivo HDMI o Cast |
| Android TV / Google TV (Chrome o WebView aggiornati) | Chromium recente | Funziona | Aggiorna Chrome / Android WebView o installa Firefox |
| Fire TV Stick (browser Silk o Firefox aggiornati) | Chromium recente | Funziona | Apri Silk o Firefox |
| Philips, Hisense, TCL e altri con browser proprietario vecchio | vario | Spesso non funziona | Dispositivo HDMI o Cast dallo schermo di telefono/PC |

Soluzioni che funzionano sempre con una TV anche vecchia:

1. **Fire TV Stick** (o Fire TV Cube) collegato a una porta HDMI: apri Silk o
   Firefox e vai all'indirizzo del gioco.
2. **Chromecast con Google TV** oppure **PC/portatile collegato via HDMI**: da
   Chrome sul PC o su Android usa menu → **Cast** → **Trasmetti scheda**.
3. **Specchio schermo (Miracast, AirPlay, Smart View, Screen Share)**: apri il
   gioco sul telefono o sul PC e duplica lo schermo sulla TV. Con i telefoni
   dei giocatori si usa la modalità **TV · Conduttore** sul dispositivo
   specchiato.
4. **Android TV**: aggiorna Chrome e Android WebView dalle impostazioni, oppure
   installa Firefox; se il browser resta vecchio, usa una chiavetta HDMI.

Se il browser della TV è troppo vecchio, il gioco mostra un riquadro
«Browser della TV non compatibile» con queste indicazioni al posto della
rotellina di avvio. In più c'è la pagina **`compatibilita.html`**: HTML
semplice e nessun JavaScript, si legge anche sui browser TV più vecchi e
riporta tutte le soluzioni (Fire TV Stick, Chromecast con Google TV, HDMI,
Cast, specchio schermo, Tavolo unico).

Due modi per giocare sulla TV:

- **Con i telefoni (TV · Conduttore):** nella sala d'attesa TV compare un
  codice QR. Inquadrandolo con la fotocamera del telefono si apre il Telecomando
  con il link `?role=controller&room=CODICE` e il codice già scritto: basta
  inserire il nome e premere **Collegati alla TV**. Sotto il QR compare anche
  lo stesso link in forma testuale, con il pulsante **Copia link**: chi non può
  inquadrare il QR lo copia o lo apre direttamente dallo smartphone. Il pulsante
  **Schermata «Collegati» a tutto schermo** apre sulla TV una schermata grande con
  il codice, il QR, il link e il numero (e i nomi) dei giocatori collegati,
  aggiornati mentre i telefoni entrano; si chiude con Esc/Indietro o da sola
  quando parte la partita. In alternativa i telefoni
  entrano con il codice a 4 lettere. Serve internet per l'abbinamento e un
  browser TV con WebRTC/WebSocket. Il QR è generato offline dalla libreria
  locale `js/lean-qr.js` (MIT, ~7 kB, nessuna dipendenza; licenza in
  `js/lean-qr.LICENSE.txt`). Durante la partita il telefono tiene lo schermo
  acceso (Screen Wake Lock) e, quando arriva una nuova domanda del Giradischi
  d'Oro, vibra, suona un breve avviso e mostra il riquadro «Nuova domanda!».
  Offerte, scelte e turni senza domanda non vibrano. In partita la TV ha i
  pulsanti **Pausa**/**Riprendi** (fermano timer, audio e avanzamenti
  automatici) e **−10″**/**+10″** per regolare il timer attivo. Nella sala
  d'attesa e nel Tavolo unico il menu **Durata dei timer** sceglie Corto,
  Normale, Lungo o Doppio prima di iniziare. La partita in corso si salva
  da sola sul dispositivo e riparte **in automatico** dopo un ricaricamento
  della TV o del telefono: nessuna domanda. La TV riusa lo stesso codice
  stanza; il telefono rientra da solo con lo stesso nome e riprende il
  proprio giocatore, riprovando per circa due minuti se la TV non risponde.
  Uscire dalla partita scarta il salvataggio; dopo 24 ore il salvataggio
  scade.
- **Solo TV (Tavolo unico):** nessun telefono e nessuna rete. Dalla Home scegli
  **Tavolo unico**, oppure dalla sala d'attesa premi **Gioca su questa TV
  (Tavolo unico)**. I comandi delle due squadre compaiono sotto la fase e si
  usano con il telecomando. Per scrivere codice stanza, nome, nomi delle
  squadre, soluzione della Ruota e Parola Finale porta il riquadro su un campo
  e premi **OK**: si apre la **tastiera interna a grandi tasti** (frecce per
  scegliere il tasto, OK per scrivere, Indietro/Esc per chiudere). Con una
  tastiera USB o un mouse puoi anche scrivere direttamente.
- **Promemoria pacchetti:** se non ci sono pacchetti quiz installati, sulla TV
  (sala d'attesa e Tavolo unico) compare un promemoria con il pulsante **Apri
  Gestione Offline**. Scarica almeno il Pacchetto Base prima di giocare.

Passi:

1. Apri il browser della TV (Samsung Internet, LG Browser, Chrome su Android TV).
2. Vai all'indirizzo GitHub Pages dell'app. Dalla schermata iniziale premi
   **Apri la pagina TV (?role=host)**: la regia TV si apre subito, senza
   scrivere l'indirizzo a mano. In alternativa aggiungi `?role=host`
   all'indirizzo.
3. Scegli il ruolo con il telecomando (frecce + OK).
4. (Facoltativo) Apri il menu del browser e scegli **Installa app** / **Aggiungi
   alla schermata Home** se la TV lo permette: l'icona "Catena d'Oro" comparirà
   nella barra delle app.
5. (Facoltativo) Premi **Schermo intero** nella barra in alto.

Se il browser della TV non supporta WebRTC o WebSocket, la sala d'attesa mostra
un avviso rosso con il motivo (WebRTC mancante, WebSocket mancante o entrambi)
e il pulsante **Gioca su questa TV (Tavolo unico)**. In alternativa usa un
PC/telefono collegato alla TV via HDMI o Chromecast.

### Amazon Fire TV / Fire TV Stick

1. Apri il browser **Amazon Silk**.
2. Vai all'indirizzo GitHub Pages dell'app.
3. Menu di Silk → **Aggiungi ai preferiti** (oppure **Aggiungi alla schermata
   Home** se disponibile nella tua versione di Fire OS).
4. Per un avvio più rapido, aggiungi il segnalibro alla riga delle app.

**Giocare con un solo smartphone (Fire TV + telefono):**

1. Accendi il Fire TV Stick e apri Silk o Firefox all'indirizzo del gioco.
2. Premi **Apri la pagina TV (?role=host)** e scegli **TV · Conduttore**.
3. Nella sala d'attesa compare il codice stanza e il QR.
4. Sul telefono apri la fotocamera e inquadra il QR: si apre il Telecomando con il
codice già scritto.
5. Inserisci il nome e premi **Collegati alla TV**.
6. Non usare Cast, AirPlay o lo specchio schermo: il telefono deve fare solo il
   telecomando.

### Chromecast / Google TV

1. Da Chrome su PC o Android: menu → **Cast**, scegli il dispositivo
   Chromecast e seleziona **Trasmetti scheda** (Cast tab). Sullo schermo della
   TV compare la pagina HOST.
2. In alternativa, apri l'app direttamente nella scheda di Chrome sul
   dispositivo collegato alla TV.
3. Il suono arriva dalla TV; gli smartphone dei giocatori si collegano come
   controller (vedi sotto).

**Giocare con un solo smartphone (Chromecast con Google TV + telefono):**

1. Accendi il Chromecast con Google TV e installa un browser da Google Play
   (TV Bro, Puffin TV Browser o Chrome, se disponibile).
2. Apri il browser e vai all'indirizzo del gioco.
3. Premi **Apri la pagina TV (?role=host)** e scegli **TV · Conduttore**.
4. Nella sala d'attesa compare il codice stanza e il QR.
5. Sul telefono apri la fotocamera e inquadra il QR: si apre il Telecomando con il
   codice già scritto.
6. Inserisci il nome e premi **Collegati alla TV**.
7. Se non hai un browser sul Chromecast, usa Cast da un PC o da un secondo
   dispositivo per la schermata TV; il telefono resta telecomando. Non specchiare
   lo schermo del telefono su cui giochi.

### Tablet e smartphone Android

1. Apri l'indirizzo dell'app in **Chrome**.
2. Tocca il menu (⋮) → **Installa app** / **Aggiungi alla schermata Home**.
3. Conferma: l'app viene installata come PWA con icona, avvio in finestra
   dedicata e funzionamento offline.

### iPhone e iPad (iOS / iPadOS)

1. Apri l'indirizzo dell'app in **Safari**.
2. Tocca il tasto **Condividi** → **Aggiungi alla schermata Home**.
3. Conferma con **Aggiungi**. Da questo momento l'app si apre a tutto schermo
   e funziona senza rete.
4. L'icona usata è `icons/apple-touch-icon.png` (180x180).

### Modalità a tavolo unico (nessun abbinamento di rete)

In assenza di Wi-Fi o di telefoni, l'app prevede una modalità **tavolo unico**
con un solo dispositivo (TV, PC o tablet): scegli due nomi squadra e gioca le
5 fasi con i comandi di entrambe le squadre sotto lo schermo della TV.

---

## Come si gioca

### TV · Conduttore
1. Apri l'app sulla TV e scegli **TV · Conduttore**. Compare un codice stanza
di 4 lettere (es. `K7MP`).
2. I giocatori entrano dal telefono con **Smartphone · Telecomando** e il codice.
Compare l'elenco dei collegati (fino a 8) e premi **Inizia la partita**.
3. La TV mostra le 5 fasi in sequenza; chi si collega a partita iniziata entra
come giocatore aggiuntivo.

### Smartphone · Telecomando
Ogni giocatore è una squadra. Il telefono mostra solo i comandi della fase
attiva: tastiera delle lettere e "Risolvi" nella Ruota, parola segreta e
"Indovinato/Passa" nell'Intesa (solo per chi suggerisce), pacchi numerati e
voto Accetta/Rifiuta nei Pacchi, pulsanti Blu/Rosso e Parola Finale nella
Ghigliottina, pulsanti colorati A/B/C/D (o Prima/Dopo) nel Giradischi d'Oro.
Le risposte inviate non compaiono sulla TV fino alla rivelazione.

### Le 5 fasi in breve
| Fase | Come si gioca | Punti |
| --- | --- | --- |
| 1. La Ruota degli Indizi | A turno si sceglie una lettera: le consonanti trovate danno punti, le vocali costano. Si può tentare la soluzione: +10 se giusta, altrimenti passa il turno. | +punti_consonante per consonante, −costo_vocale per vocale, +10 soluzione completa |
| 2. L'Intesa a Catena | Il suggeritore vede la parola segreta sul telefono e fa indovinare la squadra senza dire le parole vietate (60 secondi per passo). | +10 per ogni parola indovinata |
| 3. I Pacchi Imprevisto | A turno si apre un pacco (bonus o malus); poi tutta la stanza vota l'offerta speciale (maggioranza). | Somma o sottrazione dei punti del pacco e dell'offerta |
| 4. L'Ultima Ghigliottina | Per ogni coppia Blu/Rosso tutti rispondono: giusto +10, sbagliato dimezza il proprio montepremi. Poi la Parola Finale in 45 secondi. | +10 per coppia; Parola Finale: il proprio montepremi |
| 5. Il Giradischi d'Oro | Parte il brano: nella sfida a 4 risposte chi indovina per primo prende base + bonus tempo; nella linea del tempo si sceglie Prima o Dopo l'anno di riferimento. | base (10) + bonus_tempo (5) |

La TV mostra una schermata di riepilogo automatica tra una fase e l'altra; al
termine compare la classifica con la premiazione e il pulsante **Nuova partita**.

### Come si collegano TV e telefoni (STEP 3)
- **Trasporto locale** (`BroadcastChannel`): sempre attivo, offline, tra schede
dello stesso browser/dispositivo. Ideale per provare il gioco e per il
telecomando in un'altra scheda.
- **Stanza online** (WebRTC DataChannel + broker di segnalazione compatibile
PeerJS): i telefoni sulla stessa Wi-Fi o su reti diverse entrano con il codice
a 4 lettere. I dati di gioco viaggiano diretti telefono-TV (P2P). Se il broker
non è raggiungibile (modalità aereo) resta attivo il solo trasporto locale,
senza bloccare il gioco o il Tavolo unico.
- La TV è l'unica autorità: valida le mosse, gestisce turni, timer e punti; il
telefono invia solo azioni (`letter`, `solve`, `pacco_pick`, ecc.).

### Prova del collegamento online con due dispositivi reali (stessa Wi-Fi)

Servono una TV (o un PC) e un telefono sulla stessa Wi-Fi, con internet attivo per pochi secondi: serve solo per l'abbinamento. Dopo, i dati di gioco passano direttamente tra i due dispositivi.

1. Apri l'indirizzo GitHub Pages del gioco sulla TV e scegli **Regia TV**: il badge rete deve dire **Rete: online + locale**. Trascrivi il codice di 4 lettere.
2. Apri lo stesso indirizzo sul telefono, scegli **Smartphone · Telecomando**, scrivi codice e nome e premi **Collegati alla TV**.
3. Entro 1-2 secondi il telefono mostra **Collegato alla TV - rete online** e sulla TV compare il giocatore. Ripeti con un secondo telefono.
4. Premi **Inizia la partita** e controlla che punteggi e schermate restino allineati. Prova anche: il telefono esce con **Cambia ruolo**, sparisce dalla TV e rientra con il codice.

Se non si collegano:

| Cosa vedi | Causa probabile | Cosa fare |
| --- | --- | --- |
| TV: «Errore pagina» o il gioco non si apre | Browser interno della TV troppo vecchio (manca `async/await` o CSS moderno) oppure collegamento HTTPS non supportato (TLS/SNI). | Usa un dispositivo HDMI recente (Fire TV Stick, Chromecast con Google TV, portatile) o trasmetti lo schermo dal telefono/PC. Su Android TV aggiorna Chrome/WebView o installa Firefox. |
| TV: avviso rosso «Collegamento con i telefoni non disponibile» | Il browser della TV non ha WebRTC (canale diretto) o WebSocket (abbinamento iniziale). | Premi **Gioca su questa TV (Tavolo unico)**; oppure usa un browser TV più recente o un PC collegato via HDMI. |
| TV: «Rete: solo locale (niente internet...)» | La TV non raggiunge il broker di segnalazione (manca internet, VPN, proxy o firewall). | Prova un altro sito sulla TV, spegni VPN e proxy, riprova da un'altra rete (ad esempio l'hotspot del telefono). Senza internet resta il Tavolo unico. |
| Telefono: «Nessuna TV ha risposto con il codice...» | Codice sbagliato, TV non in sala d'attesa, telefono senza internet o rete che blocca il collegamento diretto. | Ricontrolla il codice (4 caratteri, senza I e O), la sala d'attesa e internet sul telefono; spegni la VPN e usa la stessa Wi-Fi. |
| Telefono: «Il codice stanza deve avere 4 caratteri...» | Codice incompleto o con simboli. | Scrivi 4 lettere o numeri, per esempio `ABCD`. |
| Telefono: «La stanza è piena (massimo 8 giocatori)» | Ci sono già 8 giocatori collegati. | Attendi oppure riapri la Regia TV per un nuovo codice. |
| Telefono: «Ingresso rifiutato dalla TV» | La TV ha cambiato ruolo o chiuso la stanza. | Tieni la TV sulla sala d'attesa e riprova con il codice mostrato. |
| Telefono: «Connessione con la TV interrotta» | TV chiusa, schermo spento, Wi-Fi caduta o rete che blocca il traffico diretto. | Il telefono riprova da solo per circa due minuti. Tieni lo schermo della TV acceso e avvicina i dispositivi alla Wi-Fi; se non basta, rientra con il codice. |
| Telefono: «La TV ha chiuso la stanza» | La TV è uscita dalla sala d'attesa. | Riapri la sala d'attesa sulla TV e usa il nuovo codice. |
| Si collega, ma il canale non regge | Wi-Fi aziendale o ospite, reti diverse o 4G con firewall. | Usa la stessa Wi-Fi di casa oppure gioca in Tavolo unico. |

La stessa prova, in forma breve, è nel libretto PDF al paragrafo 13.1, con la tabella dei controlli 13.2.

---

## Giocatore singolo automatico, scelta pacchetti e icona

- **Riconoscimento automatico:** la TV conta gli smartphone collegati alla stanza.
  Con **un solo telefono** la partita passa in modalità **Giocatore singolo**:
  testi al singolare, nessun passaggio di turno, Intesa a Catena con indizio al
  posto della parola segreta, offerte decise dal giocatore, premiazione con
  punteggio finale. Con due o più telefoni resta il Multiplayer. Se entra un
  secondo telefono durante la partita, il gioco torna Multiplayer e lo segnala.
- **Tavolo unico:** il menu **Giocatori** permette di scegliere Due squadre o
  Giocatore singolo.
- **Pacchetti in gioco:** nella sala d'attesa TV e nel Tavolo unico puoi
  togliere la spunta ai pacchetti che non vuoi e lasciare solo quelli nuovi
  (Bambini e Famiglia, Sport, Enogastronomia) per provarli subito.
- **Sfide per fase:** menu con 1 (partita breve), 2 o 3 sfide per ciascuna fase.
- **Icona della ruota:** ruota ricentrata con margini su tutti i lati, sia per
  l'icona normale sia per quella maskable; aggiornati anche logo guida e SVG.

## Prepara il gioco, Torneo e Aiuto rapido

- **Prepara il gioco (un tocco):** il pulsante nella Home, nella sala d'attesa,
  nel Tavolo unico e in Gestione Offline scarica in sequenza tutti i pacchetti
  mancanti o da aggiornare. Durante il download mostra l'avanzamento
  («Preparazione 2/7 · Sport»). Se il download si interrompe, si riparte dal
  pulsante. A download finito i quiz funzionano anche senza internet.
- **Torneo su più serate:** dal pulsante **Torneo** (Home, sala d'attesa TV,
  Tavolo unico) si crea un torneo con un nome. Alla premiazione di ogni partita
  (TV + telefoni oppure Tavolo unico) i punti si sommano ai giocatori o alle
  squadre con lo stesso nome; il pannello mostra classifica, partite giocate e
  le ultime 4 partite. I dati restano nel browser del dispositivo
  (`localStorage`, chiave `catena-doro-torneo`). Si può azzerare la classifica
  mantenendo il nome oppure chiudere il torneo.
- **Aiuto rapido dentro il gioco:** il pulsante **Aiuto** nella barra in alto
  (e **Aiuto rapido** nella Home) apre una guida essenziale in HTML, anche
  offline: partire in 3 mosse, collegare TV e telefoni, soluzioni per TV
  vecchie, Fire TV e Chromecast, le 5 fasi in breve, torneo e guide.
- **Novità di questa versione:** nel pannello **Guida PDF** compare un riquadro
  con versione e note del catalogo (`core.notes`), così dopo un aggiornamento si
  vede subito cosa è cambiato.

## Anteprima dei link condivisi

`index.html` include i tag Open Graph e Twitter Card con titolo, descrizione e
immagine `icons/og-preview.png` (1200x630). Condividendo il link su WhatsApp,
Telegram o social compare l'anteprima con il nome del gioco invece del solo
indirizzo. Gli URL canonici puntano a `https://danilodauria.github.io/catena-doro/`.

## Neura, la conduttrice virtuale (opzionale, spenta di default)

**Idea.** Un conduttore in più, sempre disponibile, che accompagna la serata
con una voce e una didascalia: presenta le fasi, commenta le lettere trovate,
i pacchi aperti, le risposte giuste e la premiazione. Non cambia nessuna regola
e non sostituisce il conduttore umano: lo affianca.

**Come funziona.**
- Tutte le battute sono **scritte a mano** in `js/neura.js` (italiano, adatte a
tutti): nessuna intelligenza artificiale online, nessun servizio esterno,
nessun dato inviato. Funziona in modalità aereo e con i pacchetti installati.
- La voce usa la **sintesi vocale già presente nel browser** (Web Speech API,
voce italiana se disponibile). Se il browser non la supporta o non ha voci
italiane, resta la didascalia colorata sulla TV (barra viola «Neura»).
- Neura legge solo lo stato pubblico della partita: non vede le risposte
segrete dei telefoni e non può modificare punteggi o turni.
- **Interruttore «Neura»** nella barra in alto: `Neura: spenta` → `Neura: attiva`.
La scelta è salvata nel browser (`localStorage`, chiave `catena-doro-neura`) e
vale anche dopo la chiusura. Si può spegnere in qualsiasi momento.
- Nei telefoni (telecomandi) Neura non compare: parla solo sulla TV e nel
Tavolo unico.

**Perché spenta di default.** Il gioco deve restare identico a prima per chi
preferisce il classico conduttore umano o un browser TV senza sintesi vocale.

---

## Funzionamento offline e aggiornamenti granulari

### Come funziona la cache

| Risorsa | Strategia | Cache |
| --- | --- | --- |
| Core App (`index.html`, `style.css`, `js/*`, icone, `docs/*.pdf`, manifest) | Cache-First | `catena-doro-core-<versione>` |
| `data/catalog.json` | Network-First con fallback offline | `catena-doro-meta` |
| `data/packs/*` (JSON e risorse audio) | Cache-First su cache dinamica | `catena-doro-packs` |
| Navigazione | Cache-First su `index.html` | `catena-doro-core-<versione>` |

- **Primo caricamento online**: il Service Worker precachea tutti i file del
  Core. I pacchetti quiz si scaricano dal pannello *Gestione Offline &
  Aggiornamenti* e vengono salvati in `IndexedDB` (per i metadati, il
  contenuto e gli MP3 come Blob) e nella cache dinamica del Service Worker
  (per il recupero dei file).
- **Modalità aereo / Wi-Fi isolato**: l'app si apre dalla cache del Core, i
  quiz arrivano da `IndexedDB`, la rete multiplayer locale funziona via WebRTC
  P2P senza internet.
- **Richieste esterne** (broker PeerJS, server STUN/TURN): non vengono
  intercettate dal Service Worker.

### Aggiornamenti separati

Quando l'utente è online e apre il pannello *Gestione Offline & Aggiornamenti*:

1. La UI scarica `data/catalog.json` (sempre fresco online).
2. **Core App**: confronta `core.version` del catalogo con la versione del
   Service Worker (`GET_VERSION`). Se sono diverse mostra "Aggiorna motore di
   gioco". L'aggiornamento installa il nuovo `sw.js`; al termine la UI invia
   `SKIP_WAITING` e ricarica la pagina. La vecchia cache del Core viene
   eliminata in `activate`, mentre i pacchetti quiz restano in memoria.
3. **Singoli pacchetti quiz**: per ogni pacchetto del catalogo la UI confronta
   la versione con quella salvata in `IndexedDB` e permette di:
   - **scaricare** (nuovo pacchetto),
   - **aggiornare** (versione diversa),
   - **eliminare** (per risparmiare spazio).

   Il download usa il messaggio `CACHE_PACK` verso il Service Worker, che
   forza il download dalla rete, valida il JSON e aggiorna `catena-doro-packs`.
   Se il pacchetto elenca `assets` (ad esempio gli MP3 della fase musicale),
   la UI invia anche `CACHE_ASSETS` e salva i file come Blob in `IndexedDB`.
   L'eliminazione usa `DELETE_PACK` e cancella anche i Blob dal database.

### Messaggi del Service Worker

| Messaggio | Risposta (MessagePort) | Effetto |
| --- | --- | --- |
| `{ type: 'GET_VERSION' }` | `{ ok, coreVersion, caches, cachedPacks }` | Legge la versione del Core e lo stato delle cache |
| `{ type: 'SKIP_WAITING' }` | `{ ok, coreVersion }` | Attiva subito il nuovo Service Worker |
| `{ type: 'CACHE_PACK', url }` | `{ ok, url, id, version }` | Scarica e mette in cache un pacchetto quiz |
| `{ type: 'CACHE_ASSETS', urls: [...] }` | `{ ok, results: [{ url, ok, error? }] }` | Scarica e mette in cache le risorse di un pacchetto (MP3, OGG, WAV, ...) |
| `{ type: 'DELETE_PACK', url }` | `{ ok, removed }` | Rimuove un pacchetto dalla cache dinamica |
| `{ type: 'CLEAR_PACKS' }` | `{ ok }` | Svuota tutta la cache dei pacchetti |

`url` deve puntare a un file `.json` sotto `data/packs/` della stessa origine
dell'app. Per `CACHE_ASSETS` sono ammessi anche `.mp3`, `.ogg`, `.wav`, `.m4a`,
`.aac` e `.webm`, sempre sotto `data/packs/`. Il Service Worker rifiuta
qualsiasi altro percorso.

### Allineamento delle versioni

- `sw.js` → `CORE_VERSION`
- `data/catalog.json` → `core.version`
- `js/storage-updater.js` (STEP 2) → `CORE_VERSION`

Versione attuale del Core: `1.13.0` (include la fase musicale con la pagina
Riconosci, i pacchetti ufficiali 1.1.0 e i tre nuovi pacchetti 1.0.0, Prepara il
gioco, il Torneo su più serate, l'Aiuto rapido, il riquadro Novità, la pagina
compatibilita.html, l'anteprima dei link, le guide PDF, gli STEP 3 completi,
Neura, il collegamento online verificato e la Modalità TV con telecomando,
schermo intero e Tavolo unico diretto sulla TV).
Quando si pubblica una nuova versione del Core, questi tre valori vanno
incrementati insieme (es. `1.13.0` → `1.14.0`). Ogni pacchetto quiz ha invece la
propria `version`: basta cambiare quella nel file del pacchetto e in
`catalog.json` per far comparire l'aggiornamento nel pannello.

---

## Guide PDF che si aggiornano da sole

Il gioco include due guide in formato PDF 1.4, generate **senza librerie
esterne** dallo stesso codice che gira nel browser:

| Guida | File pubblico | Contenuto |
| --- | --- | --- |
| Libretto di istruzioni completo | `docs/guida-catena-doro.pdf` | ~21 pagine: copertina con logo, indice, installazione su TV/telefono/tablet, ruoli, le 5 fasi con esempi visivi (ruota, tasselli della frase, pulsanti colorati, schermo segreto, griglia pacchi, linea del tempo, ghigliottina), punteggi, musica, uso offline e aggiornamenti, classificazione per età con riferimenti PEGI/AGCOM, creazione pacchetti, prova rapida del collegamento online con TV e telefono reali e tabella dei controlli, FAQ, crediti |
| Guida rapida | `docs/guida-rapida.pdf` | ~3 pagine: preparazione in 2 minuti, schema delle 5 fasi, punteggi e consigli per il conduttore, pronta da stampare |

### Come si aggiornano automaticamente

La guida viene composta **dai dati vivi del gioco** (versione del Motore,
`data/catalog.json` e pacchetti installati) e ha una «firma» che cambia quando
cambia uno di questi elementi:

1. **Nel browser** (`js/guide-pdf.js`): all'avvio e a ogni evento
   `catena:packs-changed`, `catena:network-changed` (ritorno online) o
   `catena:sw-state`, il runtime calcola la firma `core|pacchetti catalogo|pacchetti installati`.
   Se è diversa da quella salvata in IndexedDB (chiave `guide`), rigenera
   entrambe le guide, le salva come Blob e aggiorna i pulsanti del pannello
   *Guida PDF* (Apri e visiona / Scarica PDF). Il pulsante **Rigenera ora**
   forza il ricontrollo. I file scaricati si chiamano
   `catena-doro-libretto-completo-v<versione>.pdf` e
   `catena-doro-guida-rapida-v<versione>.pdf`.
2. **Nel repository** (`tools/build-guide.js` + `.github/workflows/aggiorna-guida.yml`):
   a ogni push su `main` che tocchi `sw.js`, `js/guide-pdf*.js`, `data/catalog.json`,
   `data/packs/*.json`, `icons/logo-guide.jpg` o `tools/build-guide.js`, GitHub
   Actions esegue `node tools/build-guide.js`, committa i PDF rigenerati in
   `docs/` (insieme a `docs/guida-meta.json` con versione, pagine e sha256) e
   chiede a `pages.yml` di ripubblicare il sito. Lo script verifica anche che
   `CORE_VERSION` di `sw.js`, `core.version` del catalogo e `CORE_VERSION` di
   `js/storage-updater.js` siano allineati.
3. **In locale**: dopo aver modificato quiz o versione, lancia
   `node tools/build-guide.js` per aggiornare subito le copie in `docs/`.

Nel pannello *Guida PDF* (icona nella barra superiore o pulsante nella Home)
ogni guida si può **aprire e visionare** nel browser, **scaricare** e quindi
**stampare** (A4 verticale, «Adatta alla pagina»). In più restano sempre
disponibili le copie statiche `docs/guida-catena-doro.pdf` e
`docs/guida-rapida.pdf`, precaricate dal Service Worker e quindi consultabili
anche offline.

---

## Formato dei pacchetti quiz

Ogni pacchetto è un file JSON in `data/packs/`. Contenuto minimo (schema 1):

```json
{
  "schema": 1,
  "id": "base",
  "name": "Pacchetto Base",
  "version": "1.0.0",
  "releasedAt": "2026-12-21",
  "license": "CC BY-SA 4.0",
  "language": "it-IT",
  "description": "Descrizione breve.",
  "assets": [],
  "licenzaAudio": "Solo per pacchetti con file audio (vedi Fase 5).",
  "noteLegali": "Note facoltative su autori e diritti dei contenuti.",
  "fasi": {
    "ruota": [],
    "catena": [],
    "pacchi": [],
    "ghigliottina": [],
    "musica": []
  }
}
```

Un pacchetto può contenere solo alcune fasi: per esempio `musica.json` ha solo
`fasi.musica`, mentre i pacchetti classici non hanno la fase musicale. Il
motore di gioco ignora le fasi assenti. `assets` e `licenzaAudio` servono solo
se il pacchetto include file audio (vedi Fase 5).

### Fase 1 — La Ruota degli Indizi (`fasi.ruota`)

| Campo | Tipo | Significato |
| --- | --- | --- |
| `id` | stringa | Identificativo univoco del set |
| `categoria` | stringa | Categoria mostrata sul tabellone |
| `frase` | stringa | Soluzione in maiuscolo (spazi e apostrofi ammessi) |
| `suggerimento` | stringa | Indizio per il conduttore |
| `punti_consonante` | numero | Punti per ogni consonante rivelata |
| `costo_vocale` | numero | Punti sottratti per acquistare una vocale |

### Fase 2 — L'Intesa a Catena (`fasi.catena`)

Ogni set ha `id`, `titolo`, `durata` (secondi, 60) e `passi` (3 elementi).
Ogni passo ha:

- `parola`: la parola segreta mostrata solo sul telefono del suggeritore;
- `categoria`: area tematica;
- `indizio`: frase di aiuto per il suggeritore;
- `vietate`: elenco di parole che il suggeritore non può dire.

### Fase 3 — I Pacchi Imprevisto (`fasi.pacchi`)

Ogni set ha `id`, `titolo`, `pacchi` (10 elementi) e `offerte` (da 3 a 4 elementi).

- **Pacco**: `{ "numero": 1, "tipo": "bonus" | "malus", "punti": 5,
  "descrizione": "..." }`. Un pacco bonus aggiunge `punti` alla squadra che lo
  sceglie; un pacco malus li sottrae.
- **Offerta**: `{ "id", "titolo", "testo", "accetta": effetto, "rifiuta":
  effetto }`. Le squadre votano ACCETTA o RIFIUTA; l'effetto scelto viene
  applicato dal motore di gioco.
- **Effetto**: `{ "tipo", "valore", "bersaglio" }` con:
  - `tipo: "aggiungi"` → somma `valore` al bersaglio;
  - `tipo: "sottrai"` → toglie `valore` al bersaglio (minimo 0);
  - `tipo: "trasferisci"` → toglie `valore` alla squadra avversaria in testa e
    li aggiunge alla squadra di turno;
  - `tipo: "nulla"` → nessun effetto;
  - `bersaglio: "squadra"` (squadra di turno), `"tutte"` (tutte le squadre),
    `"leader_avversario"` (usato con `trasferisci`).

### Fase 4 — L'Ultima Ghigliottina (`fasi.ghigliottina`)

Ogni set ha `id`, `titolo`, `montepremi` (punti iniziali), `coppie` (5
elementi), `indizi` (le 5 parole corrette, in ordine), `soluzione_finale`,
`nota` (spiegazione dei legami per il conduttore).

Ogni coppia è `{ "numero": 1, "blu": "PAROLA", "rosso": "PAROLA",
"corretta": "blu" | "rosso" }`. Lo smartphone mostra i pulsanti Blu e Rosso;
una risposta errata dimezza il montepremi. Le cinque parole corrette formano
gli indizi per la **Parola Finale**, che i giocatori inviano in segreto dal
telefono negli ultimi 45 secondi.

### Fase 5 — Il Giradischi d'Oro (`fasi.musica`)

Quiz musicale in stile gioco da tavolo più sfida veloce a pulsanti. La TV fa
sentire il brano e mostra 4 riquadri colorati; lo smartphone diventa la
pulsantiera (Rosso, Blu, Giallo, Verde). I brani del pacchetto ufficiale sono
**melodie originali** suonate dal browser con la Web Audio API: nessun MP3
protetto da copyright, tutto offline.

Ogni set ("sfida") ha `id`, `titolo`, `decennio`, `durata_turno` (secondi),
`punti` (`{ "base": 10, "bonus_tempo": 5 }`) e `domande` (da 4 a 6 elementi;
i brani sintetizzati ufficiali ne hanno 5, le schede Riconosci 6).

Ogni domanda ha:

| Campo | Tipo | Significato |
| --- | --- | --- |
| `id` | stringa | Identificativo univoco |
| `tipo` | `"scelta"`, `"linea_tempo"` o `"riconosci"` | Sfida a 4 risposte, collocazione sulla linea del tempo o scheda Riconosci |
| `modalita` | `"titolo"`, `"artista"`, `"anno"`, `"riconosci"` | Cosa bisogna indovinare |
| `titolo`, `artista`, `anno`, `genere` | testo / numero | Metadati del brano (per Riconosci: `titolo` = nome del soggetto) |
| `traccia` | oggetto | Come suonare il brano (vedi sotto); assente in Riconosci |
| `opzioni` | array di 4 stringhe | Solo per `tipo: "scelta"` o `"riconosci"`: le 4 risposte |
| `corretta` | numero 0–3 | Solo per `tipo: "scelta"` o `"riconosci"`: indice della risposta giusta |
| `istruzione` | stringa | Solo per `linea_tempo`: testo mostrato sul telefono |
| `categoria`, `soggetto`, `indizio`, `spiegazione` | stringhe | Solo per `tipo: "riconosci"`: tipo di soggetto (`Cantante`, `Attore`, `Film`), nome da indovinare, indizio mostrato sulla TV e spiegazione dopo la risposta |

**Le due modalità di gioco**

- **Scelta (stile SongPop)** — TV: il brano parte e compaiono 4 riquadri
  colorati; smartphone: 4 pulsanti giganti Rosso, Blu, Giallo e Verde. Prende
  punti chi risponde giusto, con bonus se risponde in fretta.
- **Linea del tempo (stile Hitster)** — ogni squadra ha una linea del tempo
  con i brani già indovinati. Parte il nuovo brano: dal telefono la squadra
  sceglie in quale posizione inserirlo tra quelli già presenti. Se l'anno è
  giusto, il brano entra in linea e vale punti; altrimenti passa il turno. Il
  primo brano di ogni squadra apre la linea senza sfida.
- **Riconosci (cantanti, attori e film musicali)** — la TV mostra un indizio
  scritto e 4 risposte colorate; lo smartphone mostra gli stessi 4 pulsanti.
  Non c'è musica da ascoltare: si indovina il cantante, l'attore o il film
  musicale descritto dalla scheda. Il pacchetto musicale 1.1.0 ha tre sfide
  Riconosci (6 schede ciascuna). Gli indizi e le spiegazioni sono testi
  originali; non ci sono immagini, testi di canzoni o fotogrammi.

**Traccia sintetizzata (Web Audio API)**

```json
"traccia": {
  "tipo": "sintesi",
  "bpm": 120,
  "strumento": "chiptune",
  "melodia": [["E5", 0.5], ["G5", 0.5], ["E5", 1], ["R", 1]],
  "basso": [["C3", 2], ["C3", 2]]
}
```

- `strumento`: `"chiptune"` (onda quadra, stile 8-bit), `"piano"` (timbro
  morbido) o `"synth"` (onda a dente di sega con filtro).
- `melodia` e `basso`: elenco di coppie `[nota, durata]`. La durata è in
  battiti (1 = un quarto); `R` è una pausa. Le note usano la notazione
  internazionale con ottava: `C4` è il Do centrale (La4 = 440 Hz).
- Il motore (`js/audio-engine.js`, STEP 2) calcola la frequenza con
  `freq = 440 * 2^((midi - 69) / 12)` e programma le note a partire da
  `AudioContext.currentTime`. Non serve nessun file audio esterno.

**Traccia da MP3 (musica propria)**

```json
"traccia": {
  "tipo": "audio",
  "file": "audio/mio-brano.mp3",
  "inizio": 12,
  "durata": 20,
  "volume": 0.9
}
```

- `file` è un percorso relativo alla cartella `data/packs/` (esempio:
  `audio/mio-brano.mp3` corrisponde a `data/packs/audio/mio-brano.mp3`).
- `inizio` e `durata` sono in secondi: il gioco fa partire il brano dal punto
  scelto e lo ferma dopo `durata` secondi (di solito il ritornello).
- Il file MP3 non viene letto da internet durante il gioco: al download del
  pacchetto il motore lo salva in `IndexedDB` come Blob e lo riproduce offline
  con `URL.createObjectURL()`. Così funziona anche in modalità aereo e non
  dipende dalle richieste Range del browser.

### Musica MP3 personalizzata

1. Metti i tuoi MP3 in `data/packs/audio/`.
2. Nel JSON del pacchetto imposta `"assets": ["audio/mio-brano.mp3"]` e usa
   `traccia.tipo: "audio"` con lo stesso percorso nel campo `file`.
3. Imposta `"licenzaAudio"` con la licenza dei tuoi file (es. `"CC0 1.0"`,
   `"CC BY 4.0"`, `"Creata da me, uso libero"`).
4. Pubblica. Al download del pacchetto, `js/storage-updater.js` (STEP 2) invia
   al Service Worker `CACHE_ASSETS` per i file elencati in `assets` e li copia
   in `IndexedDB`: da quel momento il pacchetto è offline al 100%.
5. In alternativa, senza pubblicare nulla, il pannello *Gestione Offline &
   Aggiornamenti* permette di importare un pacchetto locale: scegli il file
   JSON e gli MP3 dal dispositivo e restano solo nella memoria del browser.

Regole sui diritti: carica solo musica che hai creato tu, che è di pubblico
dominio o che hai il diritto di usare. Non caricare registrazioni commerciali
di altri artisti.

### Aggiungere un nuovo pacchetto

1. Crea `data/packs/nome-pack.json` seguendo lo schema qui sopra (almeno 5 set
   per ogni fase che il pacchetto offre).
2. Aggiungi una voce in `data/catalog.json` con `id`, `name`, `version`,
   `file`, `bytes`, `minCoreVersion` e `sets`.
3. Aumenta `version` ogni volta che modifichi il contenuto.
4. Pubblica su GitHub Pages: il nuovo pacchetto comparirà nel pannello
   *Gestione Offline & Aggiornamenti*.

---

## Come contribuire

1. Apri una *issue* per proporre domande, correzioni o nuove funzionalità.
2. Fai un *fork* del repository e crea un branch (`git checkout -b
   nuovo-pacchetto`).
3. Aggiungi o correggi i pacchetti in `data/packs/` e aggiorna
   `data/catalog.json`.
4. Verifica che i JSON siano validi (ad esempio con `python3 -m json.tool
   data/packs/base.json`).
5. Apri una *pull request* con una descrizione chiara delle modifiche.

Linee guida per i contenuti:

- lingua italiana, tono adatto a un gioco in famiglia;
- niente domande ambigue: ogni coppia della ghigliottina deve avere una sola
  risposta corretta e `nota` deve spiegare i legami;
- per la fase musicale: solo melodie originali, niente trascrizioni di brani
  protetti da diritto d'autore; per gli MP3 carica solo musica tua o libera e
  dichiara la licenza in `licenzaAudio`;
- evita riferimenti offensivi, politici o a persone reali;
- i testi dei pacchetti sono rilasciati con licenza CC BY-SA 4.0: accettando
  una pull request accetti di pubblicare i contenuti con la stessa licenza.

---

## Licenza duale

- **Codice** (`index.html`, `style.css`, `sw.js`, `manifest.json`, `js/*.js`,
  icone e script): **MIT License** — vedi [LICENSE](LICENSE).
- **Dati e contenuti dei quiz** (`data/catalog.json`, `data/packs/*.json`):
  **CC BY-SA 4.0** — vedi [data/LICENSE.md](data/LICENSE.md).
- **File audio caricati dall'utente** (es. MP3 in `data/packs/audio/`):
  seguono la licenza indicata nel campo `licenzaAudio` del pacchetto.

Puoi usare, modificare e ridistribuire il progetto liberamente, anche per
scopi commerciali, rispettando le condizioni delle rispettive licenze.

---

## Disclaimer

I nomi dei format televisivi citati (*L'Eredità*, *Affari Tuoi*, *La Ruota
della Fortuna*, *Reazione a Catena*) appartengono ai rispettivi titolari.
Questo progetto è un gioco amatoriale indipendente e non è affiliato,
sponsorizzato o approvato da tali titolari.
