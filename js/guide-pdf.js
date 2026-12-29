/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — guide-pdf.js
 *  ---------------------------------------------------------------------------
 *  Costruisce le guide PDF (Libretto completo e Guida rapida) a partire dai
 *  dati del catalogo e dei pacchetti quiz installati.
 *
 *  Funziona in due modi:
 *   1) Browser: window.CatenaGuide genera e conserva i PDF in IndexedDB e li
 *      rigenera da solo quando cambia il Core o un pacchetto quiz.
 *   2) Node (tools/build-guide.js): genera i PDF statici in docs/.
 *
 *  Licenza: MIT (vedi LICENSE)
 * ============================================================================
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./guide-pdf-kit.js'));
  } else {
    root.CatenaGuide = factory(root.CatenaPdfKit);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (kit) {
  'use strict';

  const PALETTE = kit.PALETTE;
  const PAGE_W = kit.PAGE_W;
  const PAGE_H = kit.PAGE_H;

  const AGE_LABEL = 'Adatto a tutti - equivalente PEGI 3';
  const GUIDE_META_KEY = 'guide';
  const PACK_PHASES = ['ruota', 'catena', 'pacchi', 'ghigliottina', 'musica'];
  const PHASE_LABELS = {
    ruota: "Fase 1 - La Ruota degli Indizi",
    catena: "Fase 2 - L'Intesa a Catena",
    pacchi: 'Fase 3 - I Pacchi Imprevisto',
    ghigliottina: "Fase 4 - L'Ultima Ghigliottina",
    musica: "Fase 5 - Il Giradischi d'Oro"
  };
  const PHASE_SHORT = {
    ruota: 'Ruota',
    catena: 'Catena',
    pacchi: 'Pacchi',
    ghigliottina: 'Ghigliottina',
    musica: 'Musica'
  };

  /* --------------------------------------------------------------------------
   *  Utility per i contenuti
   * ------------------------------------------------------------------------ */

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatDate(iso) {
    const date = iso ? new Date(iso) : new Date();
    if (isNaN(date.getTime())) {
      return String(iso || '');
    }
    return (
      pad2(date.getDate()) + '/' + pad2(date.getMonth() + 1) + '/' + date.getFullYear() +
      ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
    );
  }

  function formatKb(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) {
      return value + ' B';
    }
    return Math.round(value / 102.4) / 10 + ' KB';
  }

  function packSetCounts(pack) {
    const counts = {};
    const fasi = (pack && pack.fasi) || {};
    Object.keys(fasi).forEach(function (phase) {
      if (Array.isArray(fasi[phase])) {
        counts[phase] = fasi[phase].length;
      }
    });
    return counts;
  }

  function packTotalSets(pack) {
    const counts = packSetCounts(pack);
    return Object.keys(counts).reduce(function (sum, key) {
      return sum + counts[key];
    }, 0);
  }

  function packPhasesLabel(pack) {
    return Object.keys(packSetCounts(pack))
      .map(function (key) {
        return PHASE_SHORT[key] || key;
      })
      .join(', ');
  }

  function packExamples(pack) {
    const fasi = (pack && pack.fasi) || {};
    const out = [];
    if (fasi.ruota && fasi.ruota[0]) {
      out.push('Ruota: «' + fasi.ruota[0].frase + '» (' + fasi.ruota[0].categoria + ')');
    }
    if (fasi.catena && fasi.catena[0] && fasi.catena[0].passi && fasi.catena[0].passi[0]) {
      out.push('Catena: «' + fasi.catena[0].passi[0].parola + '» - ' + fasi.catena[0].passi[0].indizio);
    }
    if (fasi.pacchi && fasi.pacchi[0] && fasi.pacchi[0].pacchi && fasi.pacchi[0].pacchi[0]) {
      const pacco = fasi.pacchi[0].pacchi[0];
      out.push(
        'Pacchi: pacco n. ' + pacco.numero + ' «' + pacco.descrizione + '» (' +
          (pacco.tipo === 'bonus' ? '+' : '-') + pacco.punti + ' punti)'
      );
    }
    if (fasi.ghigliottina && fasi.ghigliottina[0]) {
      out.push('Ghigliottina: soluzione «' + fasi.ghigliottina[0].soluzione_finale + '» - ' + fasi.ghigliottina[0].nota);
    }
    if (fasi.musica && fasi.musica[0] && Array.isArray(fasi.musica[0].domande) && fasi.musica[0].domande[0]) {
      const domanda = fasi.musica[0].domande[0];
      out.push(
        "Musica: «" + domanda.titolo + '» di ' + domanda.artista + ' (' + domanda.anno + '), sfida «' +
          fasi.musica[0].titolo + '»'
      );
    }
    return out;
  }

  /* --------------------------------------------------------------------------
   *  Elementi grafici comuni
   * ------------------------------------------------------------------------ */

  function exampleFrame(ctx, title, height, drawFn) {
    const doc = ctx.doc;
    const x = doc.margin.left;
    const width = doc.contentWidth;
    const totalH = height + 30;
    doc.ensure(totalH + 6);
    if (totalH > PAGE_H - doc.margin.top - doc.margin.bottom) {
      doc.newPage(false);
    }
    const yTop = doc.y;
    doc.rect(x, yTop, width, totalH, { fill: PALETTE.panel, radius: 9, stroke: PALETTE.line, lineWidth: 0.7 });
    doc.text(title.toUpperCase(), x + 12, yTop + 9, { size: 7.8, bold: true, color: PALETTE.goldDark });
    drawFn(doc, x + 12, yTop + 24, width - 24);
    doc.y = yTop + totalH + 9;
  }

  function stepList(ctx, steps) {
    const doc = ctx.doc;
    steps.forEach(function (step, index) {
      const size = 10.1;
      const lineH = size * 1.42;
      const x = doc.margin.left;
      const width = doc.contentWidth;
      const title = step.title || '';
      const body = step.text || '';
      const lines = kit.wrapText(body, width - 34, size, false);
      const blockH = 17 + lines.length * lineH + 5;
      doc.ensure(Math.min(blockH, 50));
      const yTop = doc.y;
      doc.circle(x + 11, yTop + 9, 11, { fill: PALETTE.gold, stroke: PALETTE.goldDark, lineWidth: 1 });
      doc.text(String(index + 1), x + 11, yTop + 3.4, { size: 10.5, bold: true, color: PALETTE.navy, align: 'center' });
      if (title) {
        doc.text(title, x + 30, yTop + 1, { size: 10.4, bold: true, color: PALETTE.navy });
        doc.y += 16;
      }
      lines.forEach(function (line) {
        doc.ensure(lineH);
        doc.text(line, x + 30, doc.y, { size: size, color: PALETTE.ink });
        doc.y += lineH;
      });
      doc.y += 5;
    });
    doc.y += 3;
  }

  function phaseChip(ctx, label, x, yTop) {
    return ctx.doc.badge(label, x, yTop, { fill: PALETTE.navy2, color: PALETTE.gold, size: 8.2 });
  }

  /* --------------------------------------------------------------------------
   *  Copertina e retrocopertina
   * ------------------------------------------------------------------------ */

  function drawCover(ctx, subtitle) {
    const doc = ctx.doc;
    doc.pageBackground(PALETTE.navy);
    doc.circle(PAGE_W / 2, 250, 176, { stroke: PALETTE.navy3, width: 1.2 });
    doc.circle(PAGE_W / 2, 250, 148, { stroke: PALETTE.navy3, width: 1 });
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      doc.circle(PAGE_W / 2 + Math.cos(angle) * 163, 250 + Math.sin(angle) * 163, 2.2, { fill: PALETTE.goldDark });
    }
    if (ctx.logo) {
      doc.drawImage(ctx.logo, PAGE_W / 2 - 68, 172, 136, 136);
    } else {
      kit.drawWheel(doc, PAGE_W / 2, 250, 84);
    }
    doc.text("CATENA D'ORO", PAGE_W / 2, 374, { size: 37, bold: true, color: PALETTE.gold, align: 'center' });
    doc.text('TV Party Edition', PAGE_W / 2, 424, { size: 17, color: PALETTE.cream, align: 'center' });
    doc.rect(PAGE_W / 2 - 136, 456, 272, 28, { fill: PALETTE.gold, radius: 14 });
    doc.text(subtitle, PAGE_W / 2, 465, { size: 10.5, bold: true, color: PALETTE.navy, align: 'center' });
    doc.text('Il quiz multiplayer italiano per TV e smartphone', PAGE_W / 2, 508, {
      size: 11.5,
      color: PALETTE.cream,
      align: 'center'
    });
    doc.text('5 fasi di gioco  -  2-6 squadre  -  100% offline', PAGE_W / 2, 527, {
      size: 10,
      color: PALETTE.muted,
      align: 'center'
    });
    doc.text("Un progetto di Danilo D'Auria", PAGE_W / 2, 545, {
      size: 9.4,
      color: PALETTE.gold,
      align: 'center'
    });
    const chips = ['Adatto a tutti - 3+', 'Nessuna pubblicità', 'Nessun acquisto in-app', 'Nessun dato personale'];
    const chipWidths = chips.map(function (c) { return kit.measure(c, 8.2, true) + 18; });
    const totalChips = chipWidths.reduce(function (a, b) { return a + b; }, 0) + 7 * (chips.length - 1);
    let chipX = (PAGE_W - totalChips) / 2;
    chips.forEach(function (chip, index) {
      doc.badge(chip, chipX, 562 + (index > 1 ? 0 : 26) - 26 + 0, { fill: index === 0 ? PALETTE.green : PALETTE.navy3, color: index === 0 ? PALETTE.white : PALETTE.gold });
      chipX += chipWidths[index] + 7;
    });
    doc.rect(70, 700, PAGE_W - 140, 1, { fill: PALETTE.navy3 });
    doc.text('Versione motore ' + ctx.coreVersion, PAGE_W / 2, 714, { size: 9.4, color: PALETTE.muted, align: 'center' });
    doc.text('Guida generata il ' + formatDate(ctx.generatedAt) + ' - si aggiorna con il gioco e con i quiz', PAGE_W / 2, 729, {
      size: 8.6,
      color: PALETTE.muted,
      align: 'center'
    });
    doc.text("Codice MIT  -  Contenuti quiz CC BY-SA 4.0  -  I format TV citati appartengono ai rispettivi titolari", PAGE_W / 2, 782, {
      size: 7.6,
      color: PALETTE.navy3,
      align: 'center'
    });
  }

  function drawBackCover(ctx) {
    const doc = ctx.doc;
    doc.newPage(false);
    doc.noFooter.add(doc.pages.length - 1);
    doc.pageBackground(PALETTE.navy);
    if (ctx.logo) {
      doc.drawImage(ctx.logo, PAGE_W / 2 - 40, 230, 80, 80);
    }
    doc.text("CATENA D'ORO", PAGE_W / 2, 330, { size: 24, bold: true, color: PALETTE.gold, align: 'center' });
    doc.text('TV Party Edition - Guida ufficiale', PAGE_W / 2, 364, { size: 11, color: PALETTE.cream, align: 'center' });
    doc.text('Ruota degli Indizi - Intesa a Catena - Pacchi Imprevisto', PAGE_W / 2, 420, {
      size: 9.6,
      color: PALETTE.gold,
      align: 'center'
    });
    doc.text("Ultima Ghigliottina - Il Giradischi d'Oro", PAGE_W / 2, 438, {
      size: 9.6,
      color: PALETTE.gold,
      align: 'center'
    });
    doc.text('Questa guida viene rigenerata automaticamente a ogni aggiornamento', PAGE_W / 2, 520, {
      size: 9.2,
      color: PALETTE.cream,
      align: 'center'
    });
    doc.text('del Motore di Gioco (Core App) o dei pacchetti quiz installati.', PAGE_W / 2, 536, {
      size: 9.2,
      color: PALETTE.cream,
      align: 'center'
    });
    doc.text('Motore ' + ctx.coreVersion + ' - aggiornata il ' + formatDate(ctx.generatedAt), PAGE_W / 2, 570, {
      size: 8.6,
      color: PALETTE.muted,
      align: 'center'
    });
    doc.text("Un progetto di Danilo D'Auria", PAGE_W / 2, 592, {
      size: 10,
      bold: true,
      color: PALETTE.gold,
      align: 'center'
    });
    doc.text('Conduttrice virtuale opzionale: Neura (spenta di default)', PAGE_W / 2, 610, {
      size: 8.8,
      color: PALETTE.cream,
      align: 'center'
    });
    doc.text('Stampa questo libretto in formato A4, fronte e retro.', PAGE_W / 2, 660, {
      size: 9.2,
      color: PALETTE.cream,
      align: 'center'
    });
    doc.text('Scarica sempre la versione piu recente dal pannello Guida del gioco.', PAGE_W / 2, 682, {
      size: 8.2,
      color: PALETTE.muted,
      align: 'center'
    });
    doc.text("Progetto e testi: Danilo D'Auria - MIT (codice) - CC BY-SA 4.0 (dati dei quiz) - Nessuna affiliazione con i format TV citati.", PAGE_W / 2, 782, {
      size: 7.6,
      color: PALETTE.navy3,
      align: 'center'
    });
  }

  /* --------------------------------------------------------------------------
   *  Sezioni del libretto completo
   * ------------------------------------------------------------------------ */

  function sectionIntro(ctx) {
    const doc = ctx.doc;
    doc.newPage(false);
    doc.heading('1. Benvenuti in Catena d\'Oro', 1);
    doc.paragraph(
      "Catena d'Oro: TV Party Edition è un quiz multiplayer da salotto ispirato ai grandi format televisivi italiani. " +
        'La TV o il PC collegato allo schermo fanno da tabellone (HOST), mentre gli smartphone diventano pulsantiere ' +
        'personalizzate (CLIENT). Non serve internet: dopo il primo avvio tutto funziona offline, anche in modalità aereo ' +
        'o su una rete Wi-Fi locale senza collegamento esterno.'
    );
    doc.paragraph(
      'Il gioco riunisce cinque fasi: quattro ispirate ai quiz televisivi classici (Ruota degli Indizi, Intesa a Catena, ' +
        "Pacchi Imprevisto, Ultima Ghigliottina) e una fase musicale originale (Il Giradischi d'Oro) con melodie " +
        'sintetizzate dal browser. Si gioca da 2 a 6 squadre.'
    );
    doc.heading('1.1 Scheda rapida', 2);
    doc.table({
      columns: [
        { label: 'Voce', width: 132 },
        { label: 'Dettaglio', width: doc.contentWidth - 132 }
      ],
      rows: [
        ['Giocatori', 'Da 2 a 6 squadre (consigliate 2-4 persone per squadra).'],
        ['Età', AGE_LABEL + '. Contenuti per tutti; sotto i 6 anni serve un adulto che legga le domande.'],
        ['Durata', 'Circa 60-120 minuti per una partita completa con tutte le fasi (regolabile).'],
        ['Dispositivi', 'Smart TV, Fire TV, Chromecast/Google TV, PC, tablet e smartphone.'],
        ['Connessione', 'Nessuna per giocare offline. Internet serve solo per scaricare quiz e aggiornamenti.'],
        ['Costo', 'Gratuito. Nessuna pubblicità, nessun acquisto in-app, nessun abbonamento.'],
        ['Dati personali', 'Nessun account e nessun tracciamento. I dati di gioco restano sul dispositivo.']
      ],
      fontSize: 8.9
    });
    doc.heading('1.2 Come funziona il libretto', 2);
    doc.bullets([
      { title: 'Capitoli 2-3: installazione e comandi', text: 'cosa fare per iniziare su TV, Fire TV, Chromecast, Android, iPhone e tavolo unico.' },
      { title: 'Capitoli 4-8: le cinque fasi', text: 'regole passo passo, punteggi ed esempi visivi per ogni fase.' },
      { title: 'Capitoli 9-10: offline, aggiornamenti e guida automatica', text: 'come funzionano i pacchetti quiz e perché questo PDF resta sempre aggiornato.' },
      { title: 'Capitoli 11-12: classificazione per età e sicurezza', text: 'perché il gioco è adatto a tutti (equivalente PEGI 3) e cosa contiene.' },
      { title: 'Capitoli 13-15: pacchetti, problemi comuni, licenze e glossario', text: 'contenuti dei quiz, soluzioni rapide e crediti.' }
    ]);
    doc.callout(
      'In tre parole',
      "TV = tabellone gigante e conduttore. Telefoni = pulsanti colorati, tastiera enigmistica e schermata segreta. " +
        'Squadre = da 2 a 6, ognuna con un nome. Obiettivo = totalizzare più punti nelle cinque fasi.'
    );
  }

  function sectionSetup(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('2. Installazione e primo avvio passo passo', 1);
    stepList(ctx, [
      {
        title: 'Apri il gioco sulla TV',
text: "Apri il browser della TV (Samsung Internet, LG Browser, Chrome su Android TV/Google TV) o Amazon Silk su Fire TV e vai all'indirizzo GitHub Pages del progetto. Su PC collegato via HDMI, usa Chrome, Edge o Firefox. Il browser interno deve essere recente: in caso di errore pagina o schermata bloccata usa un dispositivo HDMI (Fire TV Stick, Chromecast con Google TV, portatile) oppure trasmetti lo schermo dal telefono o dal PC."
      },
      {
        title: 'Installa la PWA (facoltativo ma consigliato)',
        text: 'Menu del browser - "Installa app" oppure "Aggiungi alla schermata Home". Su iPhone/iPad: Safari - Condividi - Aggiungi alla schermata Home. L\'icona "Catena d\'Oro" comparirà tra le app e si aprirà a tutto schermo.'
      },
      {
        title: 'Apri Gestione Offline & Aggiornamenti',
        text: 'Tocca il pulsante in alto a destra. Poi premi "Controlla aggiornamenti": il gioco confronta il Motore e i pacchetti quiz installati con il catalogo online.'
      },
      {
        title: 'Scarica i pacchetti quiz che vuoi usare',
        text: 'Il modo più rapido è il pulsante Prepara il gioco nella Home: scarica in un tocco tutti i quiz mancanti. In alternativa apri Gestione Offline e scegli i singoli pacchetti: Base, Cinema & TV, Cultura Generale, Musicale, Bambini e Famiglia, Sport, Enogastronomia. Ogni pacchetto si salva in memoria (IndexedDB) e nella cache del Service Worker: da quel momento non serve più internet.'
      },
      {
        title: 'Apri la guida PDF o l\'aiuto rapido',
        text: 'Dallo stesso pannello o dal pulsante "Guida" apri il Libretto completo o la Guida rapida: puoi vederli a schermo, scaricarli e stamparli. Si rigenerano da soli quando installi, aggiorni o elimini un quiz o aggiorni il motore. Il pulsante Aiuto nella barra in alto apre la guida essenziale dentro il gioco, anche offline; il pannello Guida mostra anche il riquadro Novità di questa versione.'
      },
      {
        title: 'Scegli lo schermo TV e avvia la partita',
        text: 'Dalla schermata iniziale puoi premere "Apri la pagina TV (?role=host)" per aprire subito la regia TV, oppure scegliere "TV · Conduttore" se usi i telefoni come telecomandi. Scegli "Tavolo unico" se giochi sulla sola TV con il suo telecomando: nella sala d\'attesa il pulsante "Gioca su questa TV (Tavolo unico)" porta direttamente al gioco a tavolo unico. Nella sala d\'attesa TV compare anche un codice QR: inquadrandolo con la fotocamera del telefono si apre il Telecomando con il codice stanza già scritto.'
      },
      {
        title: 'Collega i telefoni come telecomandi',
        text: "Ogni giocatore apre lo stesso indirizzo sul proprio smartphone e sceglie \"Telecomando\": pulsantiera colorata, tastiera enigmistica e schermata segreta compaiono in base alla fase. In alternativa si usa il codice stanza a 4 lettere quando internet è attivo, oppure si inquadra il codice QR mostrato sulla TV: apre il Telecomando con il codice già inserito."
      },
      {
        title: 'Gioca, aggiorna, rigioca',
        text: "Quando vuoi novità, torna in Gestione Offline: puoi aggiornare solo il Motore, solo alcuni pacchetti o eliminarne altri per liberare spazio. La guida PDF e i dati del gioco si aggiornano in automatico."
      }
    ]);

    exampleFrame(ctx, 'Esempio: schermata iniziale con le tre modalità', 128, function (d, x, y, w) {
      kit.drawHomeMockup(d, x, y, w);
    });

    doc.heading("2.1 Le tre modalità di gioco", 2);
    doc.table({
      columns: [
        { label: 'Modalità', width: 102 },
        { label: 'Come funziona', width: 236, align: 'left' },
        { label: 'Quando usarla', width: doc.contentWidth - 338 }
      ],
      rows: [
        ['Schermo TV + Telecomandi (HOST + CLIENT)', 'La TV mostra tabellone, ruota, pacchi, timer e musica. I telefoni sulla stessa rete locale o abbinati via QR/codice diventano pulsantiere segrete.', 'Serata classica: ognuno ha il suo telefono.'],
        ['Online con codice stanza', 'La TV mostra un codice di 4 lettere e un codice QR; i telefoni inquadrano il QR (oppure inseriscono il codice) e si collegano (broker gratuito PeerJS quando c\'è internet).', 'Amici a distanza o reti Wi-Fi diverse.'],
        ['Cavo HDMI / Tavolo unico', 'Un solo schermo: le squadre si passano il dispositivo o usano mouse/tastiera/telecomando. Nessun abbinamento di rete.', 'Nessun telefono, cameretta, TV senza rete.']
      ],
      fontSize: 8.7
    });
    doc.callout(
      'Prima di giocare: audio',
      "I browser bloccano i suoni finché non tocchi lo schermo. Tocca un pulsante qualsiasi (o il pulsante Audio nella barra in alto) per sbloccare altoparlanti ed effetti sonori. Se non senti nulla, controlla il volume del dispositivo e il cursore Volume nella sezione Audio."
    );
  }

  function sectionCommands(ctx) {
    const doc = ctx.doc;
    doc.heading('3. Schermo TV, telecomando e comandi', 1);
    doc.paragraph(
      "Lo schermo HOST è pensato per essere letto dal divano: caratteri grandi, alto contrasto, colori forti, animazioni brevi e nessun testo piccolo indispensabile. Il telefono mostra solo ciò che serve in quel momento: per questo si parla di interfaccia a doppio schermo (dual-screen). Le schermate segrete (come la parola da far indovinare) compaiono solo sul telefono del giocatore di turno e restano nascoste sulla TV."
    );
    doc.heading('3.1 La pulsantiera colorata', 2);
    doc.paragraph(
      'I quattro colori sono sempre gli stessi su telefono e TV: Rosso, Blu, Giallo e Verde. Il significato cambia con la fase e viene sempre scritto sul pulsante, così non serves memorizzare nulla.'
    );
    doc.table({
      columns: [
        { label: 'Colore', width: 80 },
        { label: 'Significato nella fase', width: doc.contentWidth - 80 }
      ],
      rows: [
        ['Rosso', 'Risposta errata/rifiuto (Ghigliottina: parola di destra; canzone: prima risposta).'],
        ['Blu', 'Risposta corretta/scelta (Ghigliottina: parola di sinistra; canzone: seconda risposta).'],
        ['Giallo', 'PASSO (Intesa a Catena) e opzione 3 nelle sfide musicali.'],
        ['Verde', 'INDOVINATA, ACCETTA e opzione 4 nelle sfide musicali.']
      ],
      fontSize: 8.8
    });
    exampleFrame(ctx, 'Esempio: pulsantiera colorata sul telefono (verde = INDOVINATA, giallo = PASSO)', 72, function (d, x, y, w) {
      const buttonW = Math.min(210, (w - 40) / 2);
      kit.drawControllerButtons(d, x + 6, y + 2, buttonW, ['INDOVINATA', 'PASSO', 'ACCETTA', 'RIFIUTA'], true);
      kit.drawPhoneSecret(d, x + (w - 128) / 2 + 30, y - 4, 128, 132, 'ELEFANTE');
    });
    doc.heading('3.2 Tastiera enigmistica', 2);
    doc.bullets([
      'Nella Ruota degli Indizi il telefono mostra una tastiera con le 21 consonanti e le 5 vocali: tocca una consonante per chiamarla, una vocale per acquistarla.',
      "Tutte le lettere già chiamate si oscurano. La vocale costa punti; la consonante ne fa guadagnare per ogni occorrenza.",
      'Con "Risolvi" puoi tentare la frase completa: se è giusta incassi il premio, altrimenti perdi il turno.'
    ]);
    doc.heading('3.3 Schermata segreta (Privacy Mode)', 2);
    doc.paragraph(
      'Nell\'Intesa a Catena e nella Parola Finale della Ghigliottina le informazioni importanti sono visibili solo sul display di chi deve agire. La TV mostra un riquadro oscurato con la scritta "Schermata segreta attiva": chi indovina non vede la parola, mentre chi suggerisce legge parola, categoria e parole vietate sul proprio telefono.'
    );
    doc.heading('3.4 Navigazione senza mouse (TV e telecomandi)', 2);
    doc.bullets([
      'Tasti freccia del telecomando: spostano il riquadro evidenziato (bordo dorato) tra i pulsanti visibili nella schermata attiva.',
      'Invio o OK: attiva il pulsante evidenziato. Indietro/Esc: chiude il pannello aperto o torna alla schermata precedente.',
      'Campi di testo (codice stanza, nome, nomi delle squadre, soluzione della Ruota, Parola Finale): porta il riquadro dorato sul campo e premi OK. Si apre la tastiera interna a grandi tasti: frecce per spostarti tra i tasti, OK per scrivere, Cancella e Pulisci per correggere, Fatto o Indietro/Esc per chiudere.',
      'I pulsanti della barra in alto (Guida PDF, Schermo intero, Audio, Gestione Offline, Installa app) sono sempre raggiungibili con il telecomando.',
      'Pulsante "Schermo intero": ingrandisce la pagina a tutto schermo, utile sui televisori. Per uscire premi di nuovo lo stesso pulsante o il tasto Indietro.'
    ]);
    doc.heading('3.5 Giocare direttamente sulla TV, senza telefoni', 2);
    doc.paragraph(
      'Sì: il gioco funziona anche aprendo l\'indirizzo nel browser della TV, senza computer collegato. Dalla schermata iniziale il pulsante "Apri la pagina TV (?role=host)" apre direttamente la regia TV, senza scrivere l\'indirizzo a mano. Con i telefoni si sceglie "TV · Conduttore": nella sala d\'attesa TV un codice QR apre il Telecomando sul telefono con il codice stanza già scritto; sotto il QR compare anche lo stesso link in forma testuale, da aprire o copiare sul telefono se non si può inquadrare il QR (in alternativa si inserisce il codice a mano). Se il browser della TV non supporta WebRTC o WebSocket, la sala d\'attesa mostra un avviso rosso con il motivo e il pulsante "Gioca su questa TV (Tavolo unico)". In alternativa, o se non vuoi usare i telefoni, scegli "Tavolo unico" dalla Home: la TV mostra la fase e i comandi delle due squadre, che si spostano con il telecomando. Se non ci sono pacchetti installati, sulla TV compare un promemoria con il pulsante "Apri Gestione Offline": scarica almeno il Pacchetto Base prima di giocare.'
    );
    doc.callout(
      'Consiglio per il telecomando',
      'Per scrivere codice stanza, nome, nomi delle squadre, soluzione della Ruota e Parola Finale porta il riquadro dorato su un campo e premi OK: si apre la tastiera interna a grandi tasti, senza bisogno della tastiera del browser. Frecce per scegliere il tasto, OK per scrivere, Cancella e Pulisci per correggere, Fatto o Indietro/Esc per chiudere. Se colleghi una tastiera USB o un mouse, puoi anche scrivere direttamente nel campo. Per il resto bastano frecce e OK.'
    );
    doc.heading('3.6 Schermo sempre acceso e segnale di nuova domanda', 2);
    doc.bullets([
      'Durante la partita il telefono chiede al browser di tenere lo schermo acceso (Screen Wake Lock). Così lo smartphone non si blocca mentre aspetti la domanda e non perdi il turno.',
      'Se il browser non permette lo schermo acceso, sul telefono compare un avviso: evita il blocco automatico nelle impostazioni o tocca lo schermo ogni tanto.',
      'Quando arriva una nuova domanda del Giradischi d\'Oro (un nuovo brano, una linea del tempo o una scheda Riconosci) il telefono vibra, suona un breve avviso e mostra per qualche secondo il riquadro dorato «Nuova domanda!». Offerte, scelte e turni senza domanda non fanno vibrare il telefono.'
    ]);
    doc.heading('3.7 Schermata «Collegati» a tutto schermo sulla TV', 2);
    doc.bullets([
      'Nella sala d\'attesa TV il pulsante "Schermata «Collegati» a tutto schermo" apre una schermata grande, pensata per chi sta arrivando in sala: il codice stanza in caratteri giganti, il codice QR e il link diretto per il Telecomando.',
      'La schermata mostra anche il numero di giocatori collegati e i loro nomi. Il numero si aggiorna da solo ogni volta che un telefono entra o esce dalla stanza.',
      'Per aprire lo schermo intero del browser la schermata usa il pulsante premuto (serve un tocco o OK del telecomando). Se il browser non permette lo schermo intero, la schermata copre comunque tutta la pagina.',
      'Per chiudere la schermata premi Esc o Indietro sul telecomando, oppure il pulsante "Chiudi". La schermata si chiude da sola quando inizia la partita o quando cambi ruolo.'
    ]);
    doc.heading('3.8 Pausa e timer regolabile in partita', 2);
    doc.bullets([
      'Pausa: durante la partita, in alto sulla TV, il pulsante "Pausa" ferma i timer, l\'audio e gli avanzamenti automatici. La TV mostra il riquadro "Partita in pausa" e i telefoni non accettano risposte. Premi "Riprendi" per continuare da dove eri rimasto.',
      'Timer regolabile in partita: i pulsanti "−10″" e "+10″" vicino a "Pausa" tolgono o aggiungono 10 secondi al timer attivo della fase (Intesa a Catena, Parola Finale e Giradischi d\'Oro). Il timer resta tra 5 secondi e 10 minuti.',
      'Durata dei timer prima della partita: nella sala d\'attesa TV e nel Tavolo unico il menu "Durata dei timer" sceglie Corto (metà tempo), Normale, Lungo (volta e mezza) o Doppio (tempo doppio). Si applica alla partita che stai per iniziare e vale per tutti i turni a tempo.',
      'La pausa ferma anche il calcolo del bonus tempo del Giradischi d\'Oro: il tempo in pausa non conta.'
    ]);
    doc.heading('3.9 Ripresa automatica della partita', 2);
    doc.bullets([
      'Il gioco salva da solo la partita in corso sul dispositivo (memoria locale del browser). Se la TV o il telefono si bloccano, la pagina si ricarica o si chiude per un aggiornamento, alla riapertura il gioco riparte da solo dal punto salvato: nessuna domanda e nessuna conferma. Punteggi, fase, turni e secondi del timer sono quelli salvati; il tempo trascorso a pagina chiusa non viene scalato.',
      'TV · Conduttore: la TV riapre la stessa stanza con lo stesso codice e riprende la partita. I telefoni rientrano da soli con lo stesso nome: ogni telefono riprende il proprio giocatore con i suoi punti. Un telefono che entra con un nome nuovo diventa un giocatore aggiunto.',
      'Telefono: la stanza e il nome restano salvati. Se il collegamento con la TV cade o la pagina del telefono viene ricaricata, il telefono prova a rientrare da solo ogni due secondi per circa due minuti e mostra il messaggio "Riconnessione automatica". Quando la TV torna disponibile, il gioco riparte da dove era rimasto.',
      'Tavolo unico: ricaricando la pagina la partita riparte da sola dallo stesso punto.',
      'Uscire dalla partita con "Cambia ruolo", "Torna alla Home" o "Esci dalla stanza" scarta il salvataggio. I salvataggi più vecchi di 24 ore vengono scartati da soli; una partita conclusa cancella il salvataggio.'
    ]);
    doc.heading('3.10 Giocatore singolo automatico e scelta dei pacchetti', 2);
    doc.bullets([
      'Riconoscimento automatico: la TV conta gli smartphone collegati alla stanza. Con un solo telefono la partita passa da sola in modalità Giocatore singolo; con due o più telefoni resta Multiplayer. La sala d\'attesa mostra il riquadro «Riconosciuto: 1 smartphone · Giocatore singolo» o «Multiplayer».',
      'Cosa cambia in Giocatore singolo: i testi usano il singolare, non si parla di turni o attesa degli altri. Nella Ruota un errore non fa passare il turno. Nell\'Intesa a Catena il telefono mostra l\'indizio e il giocatore indovina la parola. Nei Pacchi l\'offerta la decide il giocatore e un eventuale trasferimento diventa un bonus. Nella Ghigliottina e nel Giradischi d\'Oro si risponde da soli e la premiazione mostra il punteggio finale.',
      'Se un secondo smartphone entra durante una partita già iniziata, il gioco torna in modalità Multiplayer e lo segnala.',
      'Scelta dei pacchetti: nella sala d\'attesa TV e nel Tavolo unico c\'è l\'elenco «Pacchetti in gioco» con una casella per ogni pacchetto installato. Togli la spunta ai pacchetti che non vuoi e lascia solo quelli nuovi, per esempio Bambini e Famiglia, Sport o Enogastronomia, per provarli subito.',
      'Sfide per fase: il menu «Sfide per fase» permette di scegliere 1 (partita breve), 2 o 3 sfide per ciascuna fase. Con piu sfide la partita dura di piu e usa piu quiz.',
      'Tavolo unico: il menu «Giocatori» permette di scegliere Due squadre oppure Giocatore singolo.'
    ]);
  }

  function sectionRuota(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading("4. Fase 1 - La Ruota degli Indizi", 1);
    doc.paragraph(
      "Ispirata a La Ruota della Fortuna. Sulla TV gira una ruota dorata e un tabellone mostra una frase misteriosa fatta di caselle vuote. Le squadre, a turno, chiamano consonanti, comprano vocali e tentano la soluzione. Lo smartphone diventa la tastiera enigmistica."
    );
    doc.heading('4.1 Come si gioca passo passo', 2);
    stepList(ctx, [
      { title: 'La squadra di turno gira la ruota', text: 'Sul telefono compare il pulsante "Gira la ruota": la ruota sceglie il valore della prossima consonante.' },
      { title: 'Chiama una consonante', text: 'Tocca una consonante sulla tastiera. Se compare nella frase, la casella si apre e la squadra guadagna il valore della ruota per ogni occorrenza; se non c\'e, il turno passa alla squadra successiva.' },
      { title: 'Compra una vocale', text: 'Le vocali costano punti (costo indicato dal set). Se la vocale e presente, si rivela; se non c\'e, si perdono comunque i punti e si passa il turno.' },
      { title: 'Tenta la soluzione', text: 'Quando la squadra pensa di sapere la frase, tocca "Risolvi" e scrive la soluzione sul telefono (resta segreta fino alla conferma sulla TV). Se e giusta incassa il premio e si chiude il set; se sbaglia paga una penalita e passa il turno.' },
      { title: 'Fine del set', text: 'La squadra che risolve la frase vince il set. Se il tempo o i tentativi finiscono, il conduttore puo mostrare la soluzione e si passa al set successivo.' }
    ]);
    exampleFrame(ctx, 'Esempio visivo: tabellone con D e P ancora nascoste, ruota e pulsanti sul telefono', 132, function (d, x, y, w) {
      const wheelSize = 100;
      kit.drawWheel(d, x + 52, y + 48, 36);
      kit.drawPhraseTiles(d, 'CHI DORME NON PIGLIA PESCI', 'DP', x + 118, y + 6, w - 130);
      d.rect(x + 118, y + 54, w - 130, 34, { fill: PALETTE.navy, radius: 7 });
      d.text('Suggerimento: avvertimento scherzoso per chi si distrae.', x + 128, y + 64, { size: 8.6, color: PALETTE.gold });
      d.rect(x + 118, y + 96, 58, 20, { fill: PALETTE.blue, radius: 6 });
      d.text('CONSONANTE', x + 147, y + 102, { size: 6.6, bold: true, color: PALETTE.white, align: 'center' });
      d.rect(x + 182, y + 96, 58, 20, { fill: PALETTE.yellow, radius: 6 });
      d.text('VOCALE', x + 211, y + 102, { size: 6.6, bold: true, color: PALETTE.navy, align: 'center' });
      d.rect(x + 246, y + 96, 58, 20, { fill: PALETTE.green, radius: 6 });
      d.text('RISOLVI', x + 275, y + 102, { size: 6.6, bold: true, color: PALETTE.white, align: 'center' });
    });
    doc.heading('4.2 Punteggio e consigli', 2);
    doc.bullets([
      'Ogni set indica punti per consonante (es. 150) e costo della vocale (es. 75): i valori crescono con la lunghezza della frase.',
      'Le squadre partono da zero punti nella fase; i punti della Ruota si sommano al totale generale.',
      'Consiglio per il conduttore: leggere il suggerimento ad alta voce solo dopo tre giri senza lettere, per tenere alta la suspense.'
    ]);
  }

  function sectionCatena(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading("5. Fase 2 - L'Intesa a Catena", 1);
    doc.paragraph(
      'Ispirata a Reazione a Catena. La TV mostra un timer gigante da 60 secondi, il punteggio e tre indicatori di "Passo". Sul telefono del suggeritore compare la parola segreta; chi deve indovinare non la vede, perche sulla TV resta oscurata.'
    );
    doc.heading('5.1 Come si gioca passo passo', 2);
    stepList(ctx, [
      { title: 'Scegliete il suggeritore e chi indovina', text: 'La squadra di turno decide chi guarda lo smartphone (suggeritore) e chi indovina. Il suggeritore legge parola, categoria e parole vietate nella Schermata segreta.' },
      { title: 'Il timer parte da 60 secondi', text: 'Il conduttore (o il pulsante di avvio) fa partire il turno. Da quel momento il suggeritore da indizi a voce, senza scrivere e senza usare le parole vietate.' },
      { title: 'Tre passi a disposizione', text: 'Ogni set ha 3 parole. Quando la squadra indovina tocca INDOVINata (verde) e si passa alla parola successiva; se non riesce tocca PASSO (giallo) e brucia un passo.' },
      { title: 'Punteggio e fine turno', text: 'Ogni parola indovinata vale 10 punti; se il tempo finisce o finiscono i passi, il turno passa alla squadra successiva. I bonus tempo premiano chi finisce prima.' }
    ]);
    exampleFrame(ctx, 'Esempio visivo: telefono del suggeritore (schermata segreta) e pulsanti giganti', 136, function (d, x, y, w) {
      kit.drawPhoneSecret(d, x + 6, y - 2, 132, 130, 'ELEFANTE');
      const bx = x + 160;
      d.rect(bx, y + 4, w - 170, 40, { fill: PALETTE.navy, radius: 9 });
      d.text('60', bx + 30, y + 11, { size: 22, bold: true, color: PALETTE.gold });
      d.text('secondi', bx + 70, y + 18, { size: 9, color: PALETTE.muted });
      d.text('Indizio: e il piu grande animale terrestre e ha una proboscide.', bx + 156, y + 17, { size: 8.3, color: PALETTE.cream });
      d.rect(bx, y + 52, (w - 170 - 8) / 2, 30, { fill: PALETTE.green, radius: 8 });
      d.text('INDOVINATA', bx + (w - 170 - 8) / 4, y + 61, { size: 8.8, bold: true, color: PALETTE.white, align: 'center' });
      d.rect(bx + (w - 170 - 8) / 2 + 8, y + 52, (w - 170 - 8) / 2, 30, { fill: PALETTE.yellow, radius: 8 });
      d.text('PASSO', bx + (w - 170 - 8) / 2 + 8 + (w - 170 - 8) / 4, y + 61, { size: 8.8, bold: true, color: PALETTE.navy, align: 'center' });
      d.text('Parole vietate: proboscide, zanne, Africa', bx, y + 94, { size: 8.2, color: PALETTE.muted });
      d.text('Passo 1 di 3 - Parola 1: ELEFANTE', bx, y + 109, { size: 8.2, bold: true, color: PALETTE.navy });
    });
    doc.callout('Regola d\'oro dell\'intesa', 'Il suggeritore non puo dire la parola, non puo usare parole della stessa famiglia e non puo usare le parole vietate. Bastano 15 secondi per parola: se vede che la squadra e bloccata, meglio un PASSO veloce.');
  }

  function sectionPacchi(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('6. Fase 3 - I Pacchi Imprevisto', 1);
    doc.paragraph(
      'Ispirata ad Affari Tuoi. Sulla TV ci sono 10 pacchi numerati e un tabellone con bonus e malus. Ogni squadra sceglie il proprio pacco dal telefono e vota ACCETTA (verde) o RIFIUTA (rosso) sulle offerte di scambio punti o penalita agli avversari. La "Chiamata del Dottore" aggiunge un colpo di scena.'
    );
    doc.heading('6.1 Come si gioca passo passo', 2);
    stepList(ctx, [
      { title: 'Scegliete il pacco', text: 'A turno, la squadra tocca sul telefono uno dei pacchi ancora chiusi (1-10). Il pacco si apre sulla TV e mostra se e un bonus o un malus, con i punti e la descrizione.' },
      { title: 'Bonus o malus', text: 'Un pacco bonus aggiunge i punti alla squadra; un pacco malus li sottrae (il totale non scende sotto zero).' },
      { title: 'L\'offerta del Dottore', text: 'Dopo alcuni pacchi aperti la TV mostra un\'offerta: la squadra vota ACCETTA o RIFIUTA dal telefono e l\'effetto scelto viene applicato subito. Se la squadra non e d\'accordo, decide la maggioranza dei giocatori presenti.' },
      { title: 'Fine dei pacchi', text: 'Quando tutti i pacchi sono aperti (o scade il numero di offerte), la fase termina e i punti entrano nel totale generale.' }
    ]);
    exampleFrame(ctx, 'Esempio visivo: griglia dei 10 pacchi con i pacchi 1, 4 e 7 gia aperti', 92, function (d, x, y, w) {
      kit.drawPackGrid(d, x, y, w, [1, 4, 7]);
      d.text('Pacco 4: BONUS +9 "Cena pagata da un amico"   -   Pacco 7: MALUS -2 "Pacco smarrito e poi ritrovato"', x, y + 58, { size: 8.2, color: PALETTE.muted });
    });
    doc.heading('6.2 Effetti delle offerte', 2);
    doc.table({
      columns: [
        { label: 'Effetto', width: 116 },
        { label: 'Cosa succede', width: doc.contentWidth - 116 }
      ],
      rows: [
        ['aggiungi / squadra', 'La squadra di turno riceve i punti indicati.'],
        ['aggiungi / tutte', 'Tutte le squadre ricevono i punti.'],
        ['sottrai / squadra', 'La squadra di turno perde i punti indicati (minimo 0).'],
        ['sottrai / tutte', 'Tutte le squadre perdono i punti indicati.'],
        ['trasferisci / leader avversario', 'La squadra avversaria in testa perde i punti e la squadra di turno li guadagna.'],
        ['nulla', 'Nessun effetto: si passa avanti.' ]
      ],
      fontSize: 8.7
    });
    doc.callout('La Chiamata del Dottore', 'Quando suona il telefono del Dottore (effetto sonoro "trillo"), la TV mostra un\'offerta speciale con due esiti possibili: uno per ACCETTA e uno per RIFIUTA. Conviene leggere bene entrambi prima di votare!');
  }

  function sectionGhigliottina(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading("7. Fase 4 - L'Ultima Ghigliottina", 1);
    doc.paragraph(
      'Ispirata a L\'Eredita. Sulla TV una scala verticale mostra 5 coppie di parole, una blu e una rossa. Lo smartphone diventa una pulsantiera Blu/Rosso: per ogni riga la squadra sceglie la parola che secondo lei si lega alla soluzione finale. Il montepremi si dimezza a ogni errore.'
    );
    doc.heading('7.1 Come si gioca passo passo', 2);
    stepList(ctx, [
      { title: 'Scegli la parola di ogni coppia', text: 'La squadra di turno tocca Blu o Rosso sul telefono per ciascuna delle 5 righe. La TV colora la scelta: verde se corretta, rossa se sbagliata. Ogni errore dimezza il montepremi (arrotondato per difetto, minimo 1).' },
      { title: 'Le cinque parole formano gli indizi', text: 'Le 5 parole corrette (una per riga) sono gli indizi che portano alla Parola Finale. Sono mostrate sul tabellone TV man mano che la squadra avanza.' },
      { title: 'Gli ultimi 45 secondi', text: 'Negli ultimi 45 secondi compare sul telefono un campo di testo: la squadra scrive in segreto la Parola Finale e la invia. Sulla TV resta nascosta finche il conduttore non rivela.' },
      { title: 'Risultato', text: 'Parola Finale giusta: la squadra incassa il montepremi rimasto. Parola Finale sbagliata: incassa meta montepremi (minimo 1). Chi non completa le coppie puo comunque tentare la Parola Finale, ma con il montepremi ridotto dagli errori.' }
    ]);
    exampleFrame(ctx, 'Esempio visivo: la ghigliottina con la coppia corretta evidenziata e la soluzione finale', 196, function (d, x, y, w) {
      const panelW = Math.min(300, w * 0.62);
      kit.drawGhigliottina(d, x, y - 4, panelW);
      const sx = x + panelW + 12;
      d.rect(sx, y, w - panelW - 12, 168, { fill: PALETTE.navy, radius: 9 });
      d.text('MONTE PREMI', sx + 12, y + 12, { size: 8.6, bold: true, color: PALETTE.gold });
      d.text('100', sx + 12, y + 26, { size: 24, bold: true, color: PALETTE.cream });
      d.text('Ogni errore dimezza:', sx + 12, y + 62, { size: 8.4, color: PALETTE.muted });
      d.text('100 -> 50 -> 25 -> 12 -> 6 -> 3', sx + 12, y + 76, { size: 8.8, bold: true, color: PALETTE.gold });
      d.rect(sx + 12, y + 98, w - panelW - 36, 56, { fill: PALETTE.goldSoft, radius: 7 });
      d.text('Pulsanti del telefono', sx + 20, y + 106, { size: 8, bold: true, color: PALETTE.navy });
      d.rect(sx + 20, y + 120, (w - panelW - 64) / 2, 24, { fill: PALETTE.blue, radius: 6 });
      d.text('BLU', sx + 20 + (w - panelW - 64) / 4, y + 127, { size: 8.4, bold: true, color: PALETTE.white, align: 'center' });
      d.rect(sx + 28 + (w - panelW - 64) / 2, y + 120, (w - panelW - 64) / 2, 24, { fill: PALETTE.red, radius: 6 });
      d.text('ROSSO', sx + 28 + (w - panelW - 64) / 2 + (w - panelW - 64) / 4, y + 127, { size: 8.4, bold: true, color: PALETTE.white, align: 'center' });
    });
  }

  function sectionMusica(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading("8. Fase 5 - Il Giradischi d'Oro (quiz musicale)", 1);
    doc.paragraph(
      'La fase musicale unisce tre idee amatissime dai party game: la sfida veloce a quattro risposte colorate (stile SongPop), la linea del tempo da ricostruire (stile Hitster) e la pagina Riconosci, con schede di cantanti, attori e film musicali da indovinare. I brani del pacchetto ufficiale sono composizioni originali sintetizzate dal browser con la Web Audio API: nessun file MP3 protetto da copyright e tutto funzionante offline.'
    );
    doc.heading('8.1 Le tre modalità', 2);
    doc.bullets([
      { title: 'Scelta (4 pulsanti colorati)', text: 'La TV fa partire il brano e mostra 4 riquadri colorati; lo smartphone mostra gli stessi 4 pulsanti Rosso, Blu, Giallo e Verde. Bisogna indovinare titolo, artista o anno. Rispondere in fretta fa guadagnare il bonus tempo.' },
      { title: 'Linea del tempo (stile Hitster)', text: 'Ogni squadra ha una linea del tempo con i brani gia indovinati. Parte un nuovo brano: dal telefono la squadra sceglie in quale posizione inserirlo, in base all\'anno. Se l\'anno e giusto il brano entra in linea e vale punti; altrimenti passa il turno. Il primo brano di ogni squadra apre la linea senza sfida.' },
      { title: 'Riconosci (cantanti, attori e film)', text: 'La TV mostra un indizio scritto e 4 risposte colorate; non c\'e musica da ascoltare. Lo smartphone mostra gli stessi 4 pulsanti. Si indovina il cantante, l\'attore o il film musicale descritto dalla scheda. Dopo la risposta compare una breve spiegazione.' }
    ]);
    exampleFrame(ctx, 'Esempio visivo: sfida a 4 risposte (la risposta corretta e il 1965) e linea del tempo', 150, function (d, x, y, w) {
      const options = ['1962', '1965', '1967', '1969'];
      const colors = [PALETTE.red, PALETTE.blue, PALETTE.yellow, PALETTE.green];
      const textColors = [PALETTE.white, PALETTE.white, PALETTE.navy, PALETTE.navy];
      const cw = (w - 24) / 4;
      d.text('In che anno e uscito "Baciami al Jukebox"?', x, y - 2, { size: 8.6, bold: true, color: PALETTE.navy });
      options.forEach(function (label, i) {
        const bx = x + i * (cw + 8);
        d.rect(bx, y + 14, cw, 30, { fill: colors[i], radius: 8 });
        d.text(label, bx + cw / 2, y + 22, { size: 12.5, bold: true, color: textColors[i], align: 'center' });
        if (i === 1) {
          d.text('corretta', bx + cw / 2, y + 47, { size: 7.4, bold: true, color: PALETTE.green, align: 'center' });
        }
      });
      kit.drawTimeline(d, x, y + 62, w, [
        { year: '1962', label: 'Cuore di Carta' },
        { year: '1965', label: 'Baciami al Jukebox', highlight: true },
        { year: '1967', label: 'La Ragazza del Molo' },
        { year: '1969', label: 'Fiori nel Vento' }
      ]);
    });
    doc.heading('8.2 Come suonano le melodie', 2);
    doc.table({
      columns: [
        { label: 'Strumento', width: 84 },
        { label: 'Suono e uso consigliato', width: doc.contentWidth - 84 }
      ],
      rows: [
        ['chiptune', 'Onda quadra e triangolare, stile 8-bit: perfetto per gli anni \'80 e \'90.'],
        ['piano', 'Timbro morbido con decadimento: adatto a ballate e anni \'60/2000.'],
        ['synth', 'Onda a dente di sega filtrata: ideale per disco, italo disco ed elettropop.']
      ],
      fontSize: 8.7
    });
    doc.paragraph(
      'Ogni traccia e descritta nel JSON del pacchetto con battiti per minuto (bpm), strumento, una sequenza "melodia" e una "basso" fatte di coppie [nota, durata in battiti]. Il motore audio del browser (js/audio-engine.js) converte le note in frequenze (La4 = 440 Hz) e le programma con AudioContext.currentTime: non serve scaricare nessun file.'
    );
    doc.heading('8.3 La pagina Riconosci (cantanti, attori e film musicali)', 2);
    doc.paragraph(
      'Nel pacchetto musicale ci sono tre sfide Riconosci: una sui cantanti, una sugli attori e una sui film musicali. Ogni scheda mostra un indizio originale con 4 nomi tra cui scegliere. Sono domande di cultura generale su personaggi e film reali: non contengono immagini, testi di canzoni o fotogrammi. Il conduttore puo scegliere la sfida con cui iniziare la fase musicale.'
    );
    doc.heading('8.4 Musica MP3 personale', 2);
    doc.paragraph(
      'Hai composto tu un brano o hai musica con licenza libera? Nel pacchetto puoi usare traccia.tipo "audio" con un file MP3 salvato in data/packs/audio/ ed elencato in assets. Al download del pacchetto il file viene copiato in IndexedDB come Blob: in partita viene letto offline da lì, senza internet. Imposta licenzaAudio nel pacchetto e carica solo musica tua o che hai il diritto di usare. In alternativa, dal pannello Gestione Offline puoi importare un pacchetto locale scegliendo il file JSON e gli MP3 dal dispositivo.'
    );
  }

  function sectionEnding(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('9. Come si vince e consigli per la serata', 1);
    doc.paragraph(
      'Ogni fase assegna punti alle squadre. I punti delle cinque fasi si sommano nel totale generale: vince la squadra che, al termine della partita, ha il punteggio piu alto. Il conduttore puo decidere quali fasi giocare e in che ordine; l\'ordine consigliato e quello dei capitoli (Ruota, Catena, Pacchi, Ghigliottina, Giradischi d\'Oro).'
    );
    doc.table({
      columns: [
        { label: 'Fase', width: 136 },
        { label: 'Come si guadagnano punti', width: doc.contentWidth - 136 }
      ],
      rows: [
        ['Ruota degli Indizi', 'Valore delle consonanti rivelate e premio per la soluzione della frase.'],
        ['Intesa a Catena', '10 punti per ogni parola indovinata, piu bonus tempo se si finisce prima dei 60 secondi.'],
        ['Pacchi Imprevisto', 'Punti dei pacchi bonus/malus e degli effetti delle offerte accettate o rifiutate.'],
        ['Ultima Ghigliottina', 'Montepremi del set, dimezzato a ogni errore; la parola finale giusta lo assegna alla squadra.'],
        ['Giradischi d\'Oro', 'Punti base per risposta corretta e bonus tempo; punti per ogni brano inserito bene nella linea del tempo.']
      ],
      fontSize: 8.8
    });
    doc.heading('9.1 Parita, varianti e fair play', 2);
    doc.bullets([
      { title: 'In caso di parita', text: 'Si gioca uno spareggio: il conduttore legge una coppia della Ghigliottina non usata e la prima squadra che risponde correttamente vince.' },
      { title: 'Partita breve (30-40 minuti)', text: 'Giocate Solo Ruota + Ghigliottina oppure solo Giradischi d\'Oro + Catena.' },
      { title: 'Con bambini piccoli', text: 'Un adulto fa da lettore per le domande scritte; le fasi Ruota, Intesa e Giradischi d\'Oro sono le piu adatte perche si basano su ascolto e parole semplici.' },
      { title: 'Fair play', text: 'Una sola risposta per turno, niente suggerimenti fuori dalle regole, il conduttore e arbitro e le sue decisioni sono definitive. Chi vince offre la rivincita!' }
    ]);
    doc.heading('9.2 Torneo su piu serate', 2);
    doc.paragraph(
      'Con lo stesso gruppo si puo giocare un torneo che somma i punti di piu partite. I dati restano nel browser del dispositivo: nessun account e nessun server.',
      { size: 8.8 }
    );
    doc.bullets([
      { title: 'Crea il torneo', text: 'Sulla Home, o dalla sala d\'attesa, premi Torneo, scrivi un nome e scegli Inizia torneo. Puoi iniziarlo anche durante una partita: conta quando la partita finisce.' },
      { title: 'Gioca le partite', text: 'Vanno bene sia TV + telefoni sia il Tavolo unico. Alla premiazione i punti si aggiungono ai giocatori o alle squadre con lo stesso nome (maiuscole e minuscole non contano).' },
      { title: 'Classifica e storico', text: 'Il pannello Torneo mostra classifica, numero di partite giocate e le ultime 4 partite con i punteggi.' },
      { title: 'Azzera o chiudi', text: 'Azzera punti svuota classifica e storico mantenendo il nome. Chiudi torneo elimina il torneo salvato sul dispositivo.' }
    ]);
    doc.callout('Ruolo del conduttore', 'Se non c\'e un conduttore dedicato, lo schermo TV guida la partita e una persona della squadra di turno legge ad alta voce le istruzioni. La TV mostra sempre cosa fare nella fase corrente e la guida rapida (2 pagine) basta per iniziare in 5 minuti.');
  }

  function sectionOffline(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('10. Offline, aggiornamenti e guida automatica', 1);
    doc.paragraph(
      'Catena d\'Oro e una Progressive Web App (PWA) senza server: dopo il primo caricamento online, il Service Worker (sw.js) salva il Motore di Gioco in cache e i quiz in IndexedDB. In modalita aereo o su una rete locale isolata il gioco funziona completamente.'
    );
    doc.heading('10.1 Cosa viene salvato e dove', 2);
    doc.table({
      columns: [
        { label: 'Elemento', width: 118 },
        { label: 'Dove viene salvato', width: 150 },
        { label: 'Come si aggiorna', width: doc.contentWidth - 268 }
      ],
      rows: [
        ['Motore di Gioco (Core App)', 'Cache del Service Worker (catena-doro-core-versione)', 'Aggiornamento dedicato dal pannello: si scarica il nuovo sw.js e si ricarica la pagina. I quiz restano installati.'],
        ['Catalogo (data/catalog.json)', 'Rete quando disponibile, copia in cache come riserva', 'Network-First: online si prende sempre la versione fresca.'],
        ['Pacchetti quiz (JSON)', 'IndexedDB + cache dinamica catena-doro-packs', 'Ogni pacchetto ha la sua versione: si puo scaricare, aggiornare o eliminare da solo.'],
        ['File MP3 personali', 'IndexedDB come Blob', 'Scaricati con il pacchetto e riprodotti offline.'],
        ['Guide PDF (questo libretto)', 'Generate nel browser e salvate in IndexedDB; copia pubblica in docs/', 'Si rigenerano da sole quando cambia il Core o un pacchetto installato.'],
        ['Partita in corso (ripresa automatica)', 'Memoria locale del browser (localStorage, chiavi catena-doro-partita e catena-doro-telefono)', 'Salvata da sola durante la partita e ripresa da sola al ricaricamento; scartata quando la partita finisce, quando si esce o dopo 24 ore.']
      ],
      fontSize: 8.4
    });
    doc.heading('10.2 Il pannello Gestione Offline & Aggiornamenti', 2);
    stepList(ctx, [
      { title: 'Prepara il gioco', text: 'Con un solo tocco scarica tutti i quiz mancanti o da aggiornare, uno dopo l\'altro, con l\'avanzamento visibile sul pulsante. Se il download si interrompe, premi di nuovo Prepara il gioco: riparte da dove era rimasto.' },
      { title: 'Controlla aggiornamenti', text: 'Confronta la versione del Motore installato con quella del catalogo e ogni pacchetto del catalogo con quello installato. Mostra i badge: Da scaricare, Aggiornabile, Installato.' },
      { title: 'Aggiorna il Motore di gioco', text: 'Compare solo se il catalogo annuncia una versione piu recente del Core. Dopo il download, il nuovo Service Worker prende il controllo e la pagina si ricarica; cache vecchie del Core vengono eliminate, i quiz restano.' },
      { title: 'Scarica, aggiorna o elimina i singoli quiz', text: 'Ogni pacchetto ha i suoi pulsanti. Eliminare un pacchetto libera spazio senza toccare gli altri. In alto il pannello mostra l\'uso di memoria (navigator.storage.estimate).' },
      { title: 'Importa pacchetto locale', text: 'Scegli un file JSON e i relativi MP3: restano solo su questo dispositivo e compaiono tra i pacchetti locali. Utile per i tuoi quiz personali o per la tua musica.' }
    ]);
    doc.heading('10.3 Perche la guida si aggiorna da sola', 2);
    doc.paragraph(
      'Le guide non sono file fissi: sono generate al momento dai dati reali del gioco (versione del Motore, catalogo, pacchetti installati). Il gioco calcola una firma di aggiornamento; quando installi, aggiorni o elimini un quiz oppure aggiorni il Motore, la firma cambia e il PDF viene ricostruito in automatico e salvato in IndexedDB. I pulsanti Apri PDF e Scarica PDF consegnano sempre la versione aggiornata. Anche i file pubblici in docs/ (guida-catena-doro.pdf e guida-rapida.pdf) sono rigenerati dallo script tools/build-guide.js.'
    );
    doc.callout('Privacy e sicurezza', 'Non ci sono account, pubblicita, analytics ne acquisti. Il collegamento tra TV e telefoni e diretto (WebRTC P2P) o passa da un broker gratuito solo per l\'abbinamento iniziale. I dati di gioco e i PDF restano nel browser del dispositivo.');
  }

  function sectionAge(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('11. Classificazione per eta, sicurezza e stampa', 1);
    const badgeSize = kit.drawAgeBadge(doc, doc.margin.left, doc.y, 76);
    const tx = doc.margin.left + badgeSize + 18;
    doc.text('Gioco adatto a tutti', tx, doc.y + 4, { size: 16, bold: true, color: PALETTE.navy });
    doc.text('Classificazione indicativa: equivalente PEGI 3 / 3+', tx, doc.y + 28, { size: 10.4, bold: true, color: PALETTE.green });
    doc.text('Nessuna violenza, nessun linguaggio offensivo, nessun contenuto sensibile.', tx, doc.y + 45, { size: 9.2, color: PALETTE.ink });
    doc.text('Nessuna simulazione di gioco d\'azzardo con denaro, nessun acquisto.', tx, doc.y + 59, { size: 9.2, color: PALETTE.ink });
    doc.y += 92;
    doc.heading('11.1 Riferimenti normativi', 2);
    doc.paragraph(
      'In Italia e in Europa la classificazione per eta dei videogiochi fa riferimento al sistema PEGI (Pan European Game Information), richiamato dalle linee guida AGCOM in materia di pubblicita e adottato dai principali negozi di applicazioni e console. Catena d\'Oro e un gioco web gratuito e non possiede una certificazione PEGI ufficiale: la dicitura "adatto a tutti - equivalente PEGI 3" e un\'autodichiarazione basata sui contenuti, che corrisponde alla fascia PEGI 3 (contenuti adatti a tutte le eta, senza scene o suoni spaventosi). Sui dispositivi che lo richiedono (store, TV, tablet) puo essere impostata la fascia d\'eta 3+.'
    );
    doc.heading('11.2 Cosa contiene (e cosa non contiene)', 2);
    doc.table({
      columns: [
        { label: 'Cosa trovi nel gioco', width: doc.contentWidth / 2 },
        { label: 'Cosa non trovi nel gioco', width: doc.contentWidth / 2 }
      ],
      rows: [
        ['Domande di cultura generale, proverbi, cinema, TV, storia, scienza, arte e geografia.', 'Violenza, sangue, armi, scene spaventose o contenuti per adulti.'],
        ['Quiz musicale con melodie originali sintetizzate dal browser.', 'Brani o registrazioni protette da copyright.'],
        ['Pacchi e offerte con punti: si guadagnano e si perdono punti astratti.', 'Denaro reale, scommesse, lotterie, loot box o acquisti in-app.'],
        ['Collegamento locale tra TV e telefoni e, se online, codice stanza.', 'Chat con sconosciuti, profili pubblici, raccolta di dati personali.'],
        ['Audio e animazioni sobrie, disattivabili o ridotte.', 'Pubblicita, tracciamento, abbonamenti.' ]
      ],
      fontSize: 8.3
    });
    doc.heading('11.3 Consigli per genitori e famiglie', 2);
    doc.bullets([
      'Bambini sotto i 6 anni: giocano volentieri con un adulto lettore, soprattutto nelle fasi Ruota, Intesa e Giradischi d\'Oro. Le domande scritte richiedono lettura.',
      'Luce e movimento: le animazioni rispettano la preferenza di sistema "Riduci movimento" (prefers-reduced-motion). Evitare comunque lunghi utilizzi a schermo pieno nella stanza buia.',
      'Tempo di gioco: una partita completa dura 60-120 minuti; per i piu piccoli meglio una partita breve di 30 minuti.',
      'Altri dispositivi: i telefoni vengono usati solo come pulsantiere, senza tastiera libera e senza accesso a internet durante il gioco offline.',
      'Contenuti dei quiz: sono pensati per un pubblico familiare. Il conduttore puo scegliere quali pacchetti installare e segnalare domande da correggere.'
    ]);
    doc.heading('11.4 Stampare le guide', 2);
    doc.paragraph(
      'I PDF sono in formato A4 verticale (595 x 842 punti), con margini di 46 punti: si stampano bene su qualsiasi stampante, fronte e retro o solo fronte. Il Libretto completo e pensato per la rilegatura a punto metallico o in cartellina; la Guida rapida e di 2-3 pagine e sta in tasca. Ogni pagina interna riporta numero di pagina e versione del Motore.'
    );
  }

  function sectionPacks(ctx) {
    const doc = ctx.doc;
    doc.pageBreak();
    doc.heading('12. I pacchetti quiz', 1);
    doc.paragraph(
      'I quiz sono organizzati in pacchetti indipendenti dal Motore di Gioco. Puoi installare solo i pacchetti che ti servono, aggiornarli singolarmente o eliminarli per liberare spazio. Le versioni e i contenuti qui sotto sono letti dal catalogo e dai pacchetti ' + ctx.scopeLabel + '.'
    );
    const catalogPacks = Array.isArray(ctx.catalog.packs) ? ctx.catalog.packs : [];
    if (catalogPacks.length) {
      doc.heading('12.1 Catalogo dei pacchetti', 2);
      doc.table({
        columns: [
          { label: 'Pacchetto', width: 106 },
          { label: 'Ver.', width: 34 },
          { label: 'Fasi', width: 92 },
          { label: 'Set', width: 30, align: 'center' },
          { label: 'Dimens.', width: 44, align: 'right' },
          { label: 'Descrizione', width: doc.contentWidth - 306 }
        ],
        rows: catalogPacks.map(function (entry) {
          const totalSets = entry.sets ? Object.keys(entry.sets).reduce(function (s, k) { return s + Number(entry.sets[k] || 0); }, 0) : '';
          return [
            entry.name || entry.id,
            entry.version || '',
            entry.sets ? Object.keys(entry.sets).map(function (k) { return PHASE_SHORT[k] || k; }).join(', ') : '',
            String(totalSets),
            entry.bytes ? formatKb(entry.bytes) : '',
            entry.description || ''
          ];
        }),
        fontSize: 8.1
      });
    }
    if (!ctx.packs.length) {
      doc.callout('Nessun pacchetto installato', 'Apri Gestione Offline & Aggiornamenti e scarica almeno un pacchetto (ad esempio il Pacchetto Base). Dopo il download la guida si aggiorna e descrive anche i contenuti installati.');
    } else {
      doc.heading('12.2 Contenuti dei pacchetti ' + ctx.scopeLabel, 2);
      ctx.packs.forEach(function (pack) {
        const counts = packSetCounts(pack);
        const present = PACK_PHASES.filter(function (phase) { return counts[phase]; });
        doc.ensure(72);
        doc.heading((pack.name || pack.id) + ' - v' + (pack.version || '?'), 3);
        if (pack.description) {
          doc.paragraph(pack.description, { size: 9.4, spaceAfter: 4 });
        }
        const rows = present.map(function (phase) {
          let esempio = '';
          const fasi = pack.fasi || {};
          if (phase === 'ruota' && fasi.ruota[0]) {
            esempio = '«' + fasi.ruota[0].frase + '» (' + fasi.ruota[0].categoria + ')';
          } else if (phase === 'catena' && fasi.catena[0] && fasi.catena[0].passi[0]) {
            esempio = '«' + fasi.catena[0].passi[0].parola + '» - ' + fasi.catena[0].passi[0].indizio;
          } else if (phase === 'pacchi' && fasi.pacchi[0] && fasi.pacchi[0].pacchi[0]) {
            const pacco = fasi.pacchi[0].pacchi[0];
            esempio = 'Pacco ' + pacco.numero + ': ' + pacco.descrizione + ' (' + (pacco.tipo === 'bonus' ? '+' : '-') + pacco.punti + ')';
          } else if (phase === 'ghigliottina' && fasi.ghigliottina[0]) {
            esempio = 'Soluzione «' + fasi.ghigliottina[0].soluzione_finale + '» - ' + fasi.ghigliottina[0].nota;
          } else if (phase === 'musica' && fasi.musica[0] && fasi.musica[0].domande && fasi.musica[0].domande[0]) {
            const d = fasi.musica[0].domande[0];
            esempio = '«' + d.titolo + '» - ' + d.artista + ' (' + d.anno + ') - sfida: ' + fasi.musica[0].titolo;
          }
          return [PHASE_SHORT[phase] || phase, String(counts[phase]), esempio];
        });
        doc.table({
          columns: [
            { label: 'Fase', width: 70 },
            { label: 'Set', width: 28, align: 'center' },
            { label: 'Esempio di contenuto', width: doc.contentWidth - 98 }
          ],
          rows: rows,
          fontSize: 8.2,
          spaceAfter: 9
        });
      });
    }
    doc.heading('12.3 Creare un pacchetto o aggiungere MP3', 2);
    doc.paragraph(
      'Ogni pacchetto e un file JSON in data/packs/ con schema, id, nome, versione, licenza, fasi (ruota, catena, pacchi, ghigliottina, musica) e, se servono MP3, i campi assets e licenzaAudio. Per pubblicare un nuovo pacchetto: crea il JSON con almeno 5 set per ogni fase offerta (i pacchetti ufficiali hanno 7 set per le fasi classiche e 10 per la musica), aggiungi una voce in data/catalog.json con la stessa versione, aggiorna la versione quando cambi i contenuti. Nella fase musica, oltre a tipo scelta e linea_tempo, e supportato tipo riconosci con categoria, soggetto, indizio, spiegazione, opzioni e corretta. I quiz sono sotto licenza CC BY-SA 4.0; carica MP3 solo se li hai creati tu o se hai il diritto di distribuirli.'
    );
  }

  function sectionFaq(ctx) {
    const doc = ctx.doc;
    doc.heading('13. Soluzione dei problemi (FAQ)', 1);

    doc.heading('13.1 Prova rapida con TV e telefono reali (stessa Wi-Fi)', 2);
    doc.paragraph(
      'Per giocare con telefoni veri servono due dispositivi e, solo per pochi secondi, una connessione a internet: e il momento dell\'abbinamento. Dopo, i dati di gioco passano direttamente tra TV e telefono.',
      { size: 8.8 }
    );
    stepList(ctx, [
      { title: 'Apri il gioco con HTTPS', text: 'Sulla TV usa l\'indirizzo GitHub Pages del gioco (oppure localhost). Non usare indirizzi http:// con un numero IP: i browser bloccano il collegamento diretto.' },
      { title: 'Metti i dispositivi sulla stessa Wi-Fi', text: 'TV e telefono sulla stessa rete di casa (non una rete ospite) e con internet attivo in quel momento.' },
      { title: 'Apri la Regia TV', text: 'Scegli Regia TV: dopo 1-2 secondi il badge rete deve dire "Rete: online + locale". Trascrivi il codice di 4 lettere.' },
      { title: 'Collega il telefono', text: 'Sul telefono inquadra il codice QR mostrato sulla TV (apre il Telecomando con il codice già scritto): scrivi il nome e premi Collegati alla TV. Se non puoi inquadrare il QR, copia o scrivi sul telefono il link che compare sotto il QR: apre lo stesso Telecomando. In alternativa apri lo stesso indirizzo, scegli Smartphone - Telecomando e scrivi codice e nome.' },
      { title: 'Controlla la scritta', text: 'Entro 1-2 secondi il telefono mostra "Collegato alla TV - rete online" e sulla TV compare il giocatore. Sul telefono compare anche "Schermo sempre acceso: puoi giocare senza bloccarlo." (se il browser non lo permette, compare un avviso). Ripeti con un secondo telefono.' },
      { title: 'Gioca una fase', text: 'Premi Inizia la partita e controlla che punteggi e schermate restino allineati. Prova anche: il telefono esce con Cambia ruolo e sparisce dalla TV, poi rientra con il codice.' }
    ]);
    doc.callout(
      'Scritta da cercare',
      'Sul telefono deve comparire "rete online". La scritta "stessa rete locale" va bene solo per provare senza telefoni (due schede dello stesso browser). Il badge della TV distingue "online + locale" da "solo locale": in quest\'ultimo caso i telefoni veri non possono collegarsi. Se il browser non ha WebRTC o WebSocket, la sala d\'attesa mostra un avviso con il motivo e il pulsante "Gioca su questa TV (Tavolo unico)".'
    );

    doc.heading('13.2 Se non si collegano: tabella dei controlli', 2);
    doc.table({
      columns: [
        { label: 'Cosa vedi', width: 132 },
        { label: 'Causa probabile', width: 126 },
        { label: 'Cosa fare', width: doc.contentWidth - 258 }
      ],
      rows: [
        ['TV: avviso rosso "Collegamento con i telefoni non disponibile"', 'Il browser della TV non ha WebRTC (canale diretto) o WebSocket (abbinamento iniziale).', 'Premi "Gioca su questa TV (Tavolo unico)": si gioca sulla TV senza telefoni. Oppure usa un browser TV piu recente o un PC collegato via HDMI.'],
        ['TV: "Rete: solo locale (niente internet...)"', 'La TV non raggiunge il servizio di segnalazione (broker): manca internet, c\'e un firewall, un proxy o una VPN.', 'Prova un altro sito sulla TV, spegni VPN e proxy, riprova da un\'altra rete (ad esempio l\'hotspot del telefono). Senza internet resta il Tavolo unico.'],
        ['Telefono dopo 6 secondi: "Nessuna TV ha risposto con il codice..."', 'Codice sbagliato, TV non in sala d\'attesa, telefono senza internet oppure la rete blocca il collegamento diretto.', 'Ricontrolla il codice (4 caratteri tra lettere e numeri, senza I e O), verifica la sala d\'attesa e internet sul telefono, spegni la VPN, usa la stessa Wi-Fi.'],
        ['Telefono: "Il codice stanza deve avere 4 caratteri..."', 'Codice incompleto o con simboli.', 'Scrivi 4 lettere o numeri, per esempio ABCD.'],
        ['Telefono: "La stanza e piena (massimo 8 giocatori)"', 'Ci sono gia 8 giocatori collegati.', 'Attendi oppure chiudi la stanza sulla TV e riapri la Regia TV per un nuovo codice.'],
        ['Telefono: "Ingresso rifiutato dalla TV"', 'La TV ha cambiato ruolo o chiuso la stanza.', 'Tieni la TV sulla sala d\'attesa e riprova con il codice mostrato.'],
        ['Telefono: "Connessione con la TV interrotta"', 'TV chiusa, schermo spento, Wi-Fi caduta o rete che blocca il traffico diretto.', 'Il telefono prova a rientrare da solo per circa due minuti. Tieni lo schermo della TV acceso e avvicina i dispositivi alla Wi-Fi; se non basta, rientra con il codice.'],
        ['Telefono: "La TV ha chiuso la stanza"', 'La TV e uscita dalla sala d\'attesa.', 'Riapri la sala d\'attesa sulla TV e usa il nuovo codice.'],
        ['Si collega, ma il canale non regge', 'Wi-Fi aziendale o ospite, reti diverse o 4G con firewall che bloccano il traffico diretto.', 'Usa la stessa Wi-Fi di casa oppure gioca in Tavolo unico.']
      ],
      fontSize: 8.0
    });

    doc.heading('13.3 Domande frequenti', 2);
    doc.table({
      columns: [
        { label: 'Problema', width: 150 },
        { label: 'Soluzione', width: doc.contentWidth - 150 }
      ],
      rows: [
        ['La TV non trova i telefoni', 'Segui la prova rapida del paragrafo 13.1 e la tabella 13.2. In sintesi: stessa Wi-Fi, internet su TV e telefono per l\'abbinamento, codice giusto. Se la rete isola i dispositivi, usa il Tavolo unico.'],
        ['TV: «Errore pagina» o il gioco non si apre', 'Il browser interno della TV e troppo vecchio (manca async/await o il collegamento HTTPS moderno). Samsung Tizen 2020+ e LG webOS 2020+ sono di solito compatibili; i modelli piu vecchi no. Usa un dispositivo HDMI recente (Fire TV Stick, Chromecast con Google TV, mini PC/portatile) o trasmetti lo schermo dal telefono/PC. Su Android TV aggiorna Chrome/WebView o installa Firefox. La pagina compatibilita.html, senza JavaScript, riporta tutte le soluzioni anche sui browser molto vecchi.'],
        ['Nessun suono', 'Tocca un pulsante qualsiasi per sbloccare l\'audio (i browser lo richiedono). Controlla il volume del dispositivo e il cursore Volume nella sezione Audio. I browser TV piu vecchi potrebbero non supportare Web Audio.'],
        ['Il telefono si blocca durante la partita', 'Lo schermo si spegne per il risparmio energia: il giocatore non vede la domanda e non risponde in tempo. Il gioco chiede al browser di tenere lo schermo acceso (Screen Wake Lock).', 'Se sul telefono compare "Schermo sempre acceso", e gia attivo. Se compare l\'avviso che il browser non lo permette, alza il tempo di blocco schermo nelle impostazioni del telefono o tocca lo schermo ogni tanto. Tieni la scheda del gioco in primo piano.'],
        ['L\'app non parte offline', 'Apri il gioco almeno una volta con internet attivo: il Service Worker precarica il Motore. Poi installa l\'app dalla schermata Home e riapri da li.'],
        ['Il download di un quiz non parte', 'Serve internet solo per scaricare: controlla di essere online e tocca di nuovo Controlla aggiornamenti. Se il file e stato cambiato sul server ma il catalogo non e aggiornato, compare un errore di versione: avvisa chi pubblica il gioco.'],
        ['Un MP3 importato non si sente', 'Verifica che il file sia elencato in assets con lo stesso nome (es. audio/brano.mp3) e che il pacchetto superi la convalida. I formati supportati sono MP3, OGG, WAV, M4A, AAC, WEBM.'],
        ['Spazio esaurito sul dispositivo', 'In Gestione Offline elimina i pacchetti che non usi. I dati di gioco sono in IndexedDB e si possono rimuovere anche dalle impostazioni del browser.'],
        ['La guida PDF non si aggiorna', 'La guida si rigenera in automatico quando cambiano Motore o pacchetti. In alternativa premi Rigenera ora nel pannello Guida: controlla di avere almeno una piccola quantita di spazio libero.'],
        ['Browser della TV molto vecchio', 'Apri compatibilita.html (non usa JavaScript) oppure usa un browser aggiornato (Chrome, Edge, Firefox, Safari recenti), collega un Fire TV Stick o un Chromecast con Google TV via HDMI, oppure trasmetti la scheda dal browser.']
      ],
      fontSize: 8.3
    });

    doc.heading('13.4 Pubblicare su GitHub Pages e controllare il sito online', 2);
    doc.paragraph(
      'Il sito pubblico e su https://danilodauria.github.io/catena-doro/. Dopo la pubblicazione, o dopo un aggiornamento, fai questi controlli online.',
      { size: 8.8 }
    );
    stepList(ctx, [
      { title: 'Pubblica su GitHub Pages', text: 'Carica il progetto in un repository pubblico (branch main). In Settings, poi Pages, scegli Source: GitHub Actions; i due workflow fanno il resto.' },
      { title: 'Controlla che i robot siano verdi', text: 'Nella scheda Actions i workflow "Test e pubblicazione" e "Aggiorna guide PDF" devono avere la spunta verde; il lavoro finale controlla sw.js, pagina e PDF online.' },
      { title: 'Apri il sito con HTTPS', text: 'Apri l\'indirizzo GitHub Pages. Il footer deve mostrare "Motore v1.13.0" e in Gestione Offline il Service Worker deve dire Attivo.' },
      { title: 'Controlla il Service Worker', text: 'Tasto F12, Application: in Service Workers sw.js deve essere "activated and is running" con lo scope del sito; in Cache Storage c\'e catena-doro-core-1.13.0.' },
      { title: 'Prova offline', text: 'In Gestione Offline installa i pacchetti, poi F12 - Network - Offline e F5: l\'app si riapre dalla cache e il badge dice Offline.' },
      { title: 'Controlla le guide PDF', text: 'Apri Libretto PDF: "Guida aggiornata e pronta". Prova Apri e visiona, Scarica PDF e i link docs/guida-catena-doro.pdf e docs/guida-rapida.pdf.' }
    ]);
    doc.table({
      columns: [
        { label: 'Controllo', width: 118 },
        { label: 'Cosa deve succedere', width: doc.contentWidth - 118 }
      ],
      rows: [
        ['Versione', 'Footer "Motore v1.13.0" e Gestione Offline con Motore 1.13.0 e Service Worker Attivo.'],
        ['Service Worker', 'F12 - Application: sw.js "activated and is running", scope del sito, pagina controllata.'],
        ['Cache', 'Cache Storage: catena-doro-core-1.13.0 con index.html, js, icone, manifest e le due guide PDF.'],
        ['Prova offline', 'Con F12 - Network - Offline e F5 la pagina si riapre, il badge dice Offline e si gioca.'],
        ['Guide PDF', '"Guida aggiornata e pronta"; Apri e visiona e Scarica PDF ok; docs/guida-meta.json con la stessa versione.'],
        ['Aggiornamento', 'Nuova versione: ricarica due volte o premi Controlla aggiornamenti; tutte le versioni coincidono.']
      ],
      fontSize: 8.0
    });

    doc.heading('13.5 Giocare con Fire TV Stick e un solo smartphone', 2);
    doc.paragraph(
      'Se la TV ha solo il browser interno vecchio, usa un Fire TV Stick come schermo TV. Lo smartphone fa solo il telecomando: non specchiare lo schermo.',
      { size: 8.8 }
    );
    stepList(ctx, [
      { title: 'Collega il Fire TV Stick', text: 'Inserisci il Fire TV Stick in una porta HDMI della TV e accendilo. Apri il browser Amazon Silk (o Firefox) e vai all\'indirizzo GitHub Pages del gioco.' },
      { title: 'Apri la regia TV', text: 'Sulla schermata iniziale premi "Apri la pagina TV (?role=host)" oppure aggiungi ?role=host all\'indirizzo. Scegli "TV · Conduttore" con il telecomando del Fire TV.' },
      { title: 'Attendi il codice stanza', text: 'Nella sala d\'attesa compare un codice di 4 caratteri e un QR. La TV resta sempre su questa schermata.' },
      { title: 'Inquadra il QR con lo smartphone', text: 'Apri la fotocamera del telefono e inquadra il QR sulla TV: si apre il Telecomando con il link della stanza e il codice gia scritto. Se non puoi inquadrarlo, copia il link testuale sotto il QR oppure scrivi il codice a mano.' },
      { title: 'Collegati e gioca', text: 'Inserisci il nome del giocatore e premi "Collegati alla TV". Il telefono tiene lo schermo acceso durante la partita. Gli altri giocatori entrano con i loro telefoni usando lo stesso codice.' },
      { title: 'Se hai un solo smartphone', text: 'Non usare Cast, AirPlay o lo specchio schermo: la TV mostrerebbe il telefono invece del gioco. Tieni il Fire TV Stick acceso e usa il telefono solo come telecomando.' }
    ]);

    doc.heading('13.6 Giocare con Chromecast con Google TV e un solo smartphone', 2);
    doc.paragraph(
      'Chromecast con Google TV e un dispositivo HDMI con il suo sistema. Serve un browser installato sul dispositivo; il telefono fa solo il telecomando.',
      { size: 8.8 }
    );
    stepList(ctx, [
      { title: 'Collega e prepara il Chromecast', text: 'Inserisci Chromecast con Google TV in una porta HDMI della TV e accendilo. Apri Google Play e installa un browser (TV Bro, Puffin TV Browser o Chrome, se disponibile).' },
      { title: 'Apri la regia TV', text: 'Nel browser apri l\'indirizzo GitHub Pages del gioco. Premi "Apri la pagina TV (?role=host)" e scegli "TV · Conduttore" con il telecomando del Chromecast.' },
      { title: 'Attendi il codice stanza', text: 'Nella sala d\'attesa compare un codice di 4 caratteri e un QR. La TV resta sempre su questa schermata.' },
      { title: 'Inquadra il QR con lo smartphone', text: 'Apri la fotocamera del telefono e inquadra il QR sulla TV: si apre il Telecomando con il link della stanza e il codice gia scritto. Se non puoi inquadrarlo, copia il link testuale sotto il QR oppure scrivi il codice a mano.' },
      { title: 'Collegati e gioca', text: 'Inserisci il nome del giocatore e premi "Collegati alla TV". Il telefono tiene lo schermo acceso durante la partita. Gli altri giocatori entrano con i loro telefoni usando lo stesso codice.' },
      { title: 'Se non hai un browser sul Chromecast', text: 'Usa Cast da un PC o da un secondo dispositivo per la schermata TV; il telefono resta telecomando. Non specchiare lo schermo del telefono su cui giochi.' }
    ]);
  }

  function sectionCredits(ctx) {
    const doc = ctx.doc;
    doc.heading('14. Glossario, Neura, licenze e crediti', 1);
    doc.table({
      columns: [
        { label: 'Parola', width: 104 },
        { label: 'Significato semplice', width: doc.contentWidth - 104 }
      ],
      rows: [
        ['HOST', 'Lo schermo principale (TV o PC): mostra tabellone, timer, ruota, pacchi e musica.'],
        ['CLIENT', 'Il telefono o tablet usato come telecomando e pulsantiera.'],
        ['PWA', 'Applicazione web installabile sul dispositivo; funziona anche senza internet.'],
        ['Service Worker', 'Piccolo programma del browser che salva il gioco in cache e lo serve offline.'],
        ['Core App', 'Il Motore di Gioco: interfaccia, regole, audio. Si aggiorna separatamente dai quiz.'],
        ['Pacchetto quiz', 'File JSON con domande, frasi, catene, pacchi, ghigliottine e tracce musicali.'],
        ['IndexedDB', 'Archivio locale del browser dove restano quiz, MP3 e guide PDF.'],
        ['WebRTC', 'Tecnologia che collega due dispositivi in modo diretto per giocare in rete locale.'],
        ['Web Audio API', 'Strumento del browser che genera suoni ed effetti senza file esterni.' ]
      ],
      fontSize: 8.4
    });
    doc.heading('14.1 Licenze e crediti', 2);
    doc.bullets([
      { title: 'Autore e progetto', text: "Catena d'Oro: TV Party Edition e un progetto di Danilo D'Auria: idee, regole, pacchetti quiz, grafica, codice e guide PDF nascono per giocare in famiglia e tra amici, senza pubblicita e senza dati personali." },
      { title: 'Neura, conduttrice virtuale (opzionale)', text: 'Personaggio disattivato di default: legge battute scritte nel gioco e, se il browser lo permette, le pronuncia con la sintesi vocale integrata. Nessun servizio esterno, nessuna connessione: si attiva e si spegne dalla barra in alto e le regole del gioco non cambiano.' },
      { title: 'Codice (HTML, CSS, JavaScript, Service Worker, icone, PDF kit)', text: 'MIT License - puoi usare, modificare e ridistribuire il codice anche per scopi commerciali, citando l\'autore e la licenza.' },
      { title: 'Dati e contenuti dei quiz (data/catalog.json, data/packs/*.json)', text: 'CC BY-SA 4.0 - puoi copiare e modificare i quiz citando Catena d\'Oro: TV Party Edition e condividendo le opere derivate con la stessa licenza.' },
      { title: 'File audio dell\'utente', text: 'Seguono la licenza dichiarata nel campo licenzaAudio del pacchetto. Il pacchetto musicale ufficiale contiene solo melodie originali sintetizzate; le schede Riconosci citano nomi reali di cantanti, attori e film senza immagini ne testi protetti.' }
    ]);
    doc.callout('Marchi e affiliazione', 'I nomi dei format televisivi citati (L\'Eredita, Affari Tuoi, La Ruota della Fortuna, Reazione a Catena) e i nomi di giochi da tavolo o app (Hitster, SongPop, Sarabanda) appartengono ai rispettivi titolari. Catena d\'Oro e un gioco amatoriale indipendente, non affiliato, sponsorizzato o approvato da tali titolari: i format sono solo fonte di ispirazione.');
  }

  /* --------------------------------------------------------------------------
   *  Guida rapida (2-3 pagine)
   * ------------------------------------------------------------------------ */

  function sectionQuick(ctx) {
    const doc = ctx.doc;
    /* La prima pagina e gia quella creata dal documento: disegna l'intestazione
     * come nelle pagine successive, senza aggiungere una pagina vuota. */
    if (doc.pageNumber === 1 && typeof doc.cfg.header === 'function') {
      doc.cfg.header(doc, doc.pageNumber);
    }
    doc.y = 58;
    doc.heading("Guida rapida - Catena d'Oro in 5 minuti", 1);
    doc.paragraph(
      'Tutto quello che serve per iniziare una serata: prepara la TV, collega i telefoni (oppure usa un solo dispositivo), scegli le fasi e gioca. Il libretto completo spiega ogni fase con esempi visivi.',
      { size: 9.8 }
    );
    doc.heading('1. Preparazione in 6 mosse', 2);
    stepList(ctx, [
      { title: 'Apri il gioco sulla TV', text: 'Apri l\'indirizzo del gioco sul browser della TV (o PC via HDMI) e installa la PWA se il browser lo propone. Se la TV mostra «Errore pagina» o resta ferma, il browser interno è troppo vecchio: usa Fire TV Stick o un dispositivo HDMI, oppure trasmetti lo schermo dal telefono o dal PC.' },
      { title: 'Scarica i quiz offline', text: 'Nella Home tocca Prepara il gioco: scarica in un tocco tutti i quiz. In alternativa apri Gestione Offline & Aggiornamenti, tocca Controlla aggiornamenti e scegli i pacchetti uno per uno.' },
      { title: 'Scegli come giocare', text: 'Schermo TV + Telecomandi (HOST + CLIENT), Online con codice stanza a 4 lettere, oppure Tavolo unico con un solo dispositivo.' },
      { title: 'Forma le squadre', text: 'Da 2 a 6 squadre con un nome. Ogni squadra gioca a turno.' },
      { title: 'Sblocca l\'audio', text: 'Tocca un pulsante qualsiasi sullo schermo o sul telefono: i browser sbloccano i suoni solo dopo un tocco.' },
      { title: 'Inizia e divertiti', text: 'Segui le istruzioni sulla TV: ogni fase spiega cosa fare. Scarica o stampa questo PDF dal pannello Guida: si aggiorna da solo a ogni modifica di motore o quiz.' }
    ]);
    doc.heading('2. Le cinque fasi in una riga', 2);
    doc.table({
      columns: [
        { label: 'Fase', width: 112 },
        { label: 'In una riga', width: doc.contentWidth - 112 }
      ],
      rows: [
        ['1. Ruota degli Indizi', 'Gira la ruota, chiama consonanti, compra vocali e risolvi la frase nascosta (come alla Ruota della Fortuna).'],
        ['2. Intesa a Catena', '60 secondi, 3 parole: il suggeritore vede la parola segreta sul telefono, gli altri indovinano. Tasti INDOVINATA e PASSO.'],
        ['3. Pacchi Imprevisto', 'Apri i tuoi 10 pacchi bonus/malus e vota ACCETTA o RIFIUTA le offerte del Dottore (come ad Affari Tuoi).'],
        ['4. Ultima Ghigliottina', 'Scegli Blu o Rosso nelle 5 coppie, il montepremi si dimezza a ogni errore, poi scrivi in segreto la Parola Finale (come a L\'Eredita).'],
        ['5. Giradischi d\'Oro', 'Ascolta la melodia e indovina titolo, artista o anno con i 4 pulsanti colorati; colloca il brano sulla linea del tempo; nella pagina Riconosci indovina cantanti, attori e film musicali da un indizio.' ]
      ],
      fontSize: 8.6
    });
    doc.heading('3. Comandi sul telefono', 2);
    doc.bullets([
      'Pulsantiera colorata: Rosso, Blu, Giallo, Verde. Il testo sul pulsante dice sempre cosa fa.',
      'Tastiera enigmistica: 21 consonanti e 5 vocali per la Ruota; campo di testo per la soluzione, la Parola Finale e i nomi.',
      'Schermata segreta: parola da suggerire o da indovinare visibile solo sul tuo telefono, nascosta sulla TV.',
      'Schermo sempre acceso (Screen Wake Lock): il telefono non si blocca mentre aspetti la domanda. Se il browser non lo permette compare un avviso.',
      'Segnale di nuova domanda: quando arriva una nuova domanda del Giradischi d\'Oro il telefono vibra, suona un breve avviso e mostra il riquadro «Nuova domanda!». Offerte, scelte e turni senza domanda non vibrano.',
      'Schermata «Collegati» sulla TV: in sala d\'attesa un pulsante apre a tutto schermo codice stanza, QR, link e numero di giocatori collegati. Esc o Indietro per chiudere; si chiude da sola quando parte la partita.',
      'Pausa e timer regolabile: in partita la TV ha i pulsanti "Pausa"/"Riprendi" e "−10″"/"+10″" per il timer attivo. Prima della partita scegli la durata dei timer (Corto, Normale, Lungo, Doppio).',
      'Ripresa automatica: se la TV o il telefono si ricaricano o si bloccano, il gioco riparte da solo dal punto salvato. La TV riusa lo stesso codice stanza; il telefono rientra da solo con lo stesso nome e riprova se la TV non risponde. Uscire dalla partita scarta il salvataggio; dopo 24 ore il salvataggio scade.',
      'Torneo: dalla Home o dalla sala d\'attesa apri Torneo, scrivi un nome e gioca piu partite. Alla premiazione i punti si sommano ai giocatori o alle squadre con lo stesso nome; classifica e ultime partite restano salvate sul dispositivo.',
      'Giocatore singolo automatico: con un solo smartphone collegato il gioco adatta testi, turni, Intesa a Catena, offerte e premiazione a una sola persona. Nella sala d\'attesa e nel Tavolo unico puoi scegliere i pacchetti in gioco e quante sfide fare per fase (1, 2 o 3).',
      'Aiuto rapido: il pulsante Aiuto nella barra in alto apre la guida essenziale dentro il gioco, anche offline, con i collegamenti alle guide PDF e alla pagina compatibilita.html senza JavaScript.'
    ]);
    doc.heading('4. Classificazione per eta e sicurezza', 2);
    const badgeSize = kit.drawAgeBadge(doc, doc.margin.left, doc.y + 2, 58);
    const tx = doc.margin.left + badgeSize + 14;
    doc.text('Adatto a tutti - equivalente PEGI 3', tx, doc.y + 4, { size: 12.5, bold: true, color: PALETTE.navy });
    doc.text('Nessuna violenza, nessun linguaggio offensivo, nessuna pubblicita,', tx, doc.y + 23, { size: 8.6, color: PALETTE.ink });
    doc.text('nessun acquisto in-app, nessun dato personale.', tx, doc.y + 36, { size: 8.6, color: PALETTE.ink });
    doc.text('In Italia si usa il sistema PEGI; il gioco non ha certificazione ufficiale ed e autodichiarato adatto a tutti (PEGI 3).', tx, doc.y + 51, { size: 8.6, color: PALETTE.ink });
    doc.text('Sotto i 6 anni: giocare con un adulto che legge le domande. Una partita dura 60-120 minuti.', tx, doc.y + 64, { size: 8.6, color: PALETTE.ink });
    doc.y += 91;
    doc.heading('5. Offline, aggiornamenti e guida automatica', 2);
    doc.bullets([
      'Dopo il primo caricamento online tutto funziona in modalita aereo: quiz in IndexedDB, Motore in cache, MP3 come Blob.',
      'In Gestione Offline aggiorni separatamente il Motore di Gioco (Core App) e ogni singolo pacchetto quiz; puoi anche eliminare i quiz che non usi.',
      'Questa guida e generata dai dati reali del gioco e si rigenera da sola a ogni aggiornamento del Motore o dei quiz installati. Le guide pubbliche sono in docs/guida-catena-doro.pdf e docs/guida-rapida.pdf.'
    ]);
    doc.callout('Se qualcosa non va', 'Niente audio: tocca un pulsante per sbloccare e controlla il volume. App che non parte offline: aprila una volta online. Download bloccato: serve internet solo per scaricare. Collegamento online con telefoni veri: stessa Wi-Fi e internet per pochi secondi; la prova rapida e la tabella dei controlli sono nel capitolo 13 del libretto completo. Pubblicazione su GitHub Pages e controlli online di Service Worker e guide PDF: paragrafo 13.4.');
  }

  /* __SEZIONI_FASI__ */

  /* --------------------------------------------------------------------------
   *  Costruzione delle guide
   * ------------------------------------------------------------------------ */

  function buildGuidePdf(options) {
    const opts = options || {};
    const variant = opts.variant === 'rapida' ? 'rapida' : 'completa';
    const catalog = opts.catalog || { packs: [], core: {} };
    const packs = Array.isArray(opts.packs) ? opts.packs : [];
    const coreVersion = opts.coreVersion || (catalog.core && catalog.core.version) || '1.13.0';
    const generatedAt = opts.generatedAt || new Date().toISOString();
    const title =
      variant === 'completa'
        ? "Catena d'Oro: TV Party Edition - Libretto di istruzioni completo"
        : "Catena d'Oro: TV Party Edition - Guida rapida";

    const doc = new kit.PdfDoc({
      title: title,
      subject: variant === 'completa' ? 'Libretto di istruzioni completo' : 'Guida rapida',
      header: function (d) {
        d.text("CATENA D'ORO", d.margin.left, 30, { size: 8.4, bold: true, color: PALETTE.navy });
        d.text('TV Party Edition', d.margin.left + 82, 30, { size: 8.4, color: PALETTE.muted });
        d.text(
          (variant === 'completa' ? 'Libretto completo' : 'Guida rapida') + ' - v' + coreVersion,
          PAGE_W - d.margin.right,
          30,
          { size: 8.4, color: PALETTE.muted, align: 'right' }
        );
        d.line(d.margin.left, 45, PAGE_W - d.margin.right, 45, { color: PALETTE.line, width: 0.7 });
      },
      footer: function (d, index, total) {
        if (d.noFooter && d.noFooter.has(index)) {
          return;
        }
        d.line(d.margin.left, PAGE_H - 44, PAGE_W - d.margin.right, PAGE_H - 44, { color: PALETTE.line, width: 0.6 });
        d.text(AGE_LABEL + ' - 100% offline - guida auto-aggiornata', d.margin.left, PAGE_H - 37, {
          size: 7.6,
          color: PALETTE.muted
        });
        d.text('Pagina ' + (index + 1) + ' di ' + total, PAGE_W - d.margin.right, PAGE_H - 37, {
          size: 7.6,
          color: PALETTE.muted,
          align: 'right'
        });
      }
    });
    doc.noFooter = variant === 'completa' ? new Set([0]) : new Set();

    const logo = opts.images && opts.images.logo ? doc.addImage(opts.images.logo) : null;
    const ctx = {
      doc: doc,
      catalog: catalog,
      packs: packs,
      coreVersion: coreVersion,
      generatedAt: generatedAt,
      scopeLabel: opts.scopeLabel || 'inclusi nel catalogo',
      logo: logo
    };

    if (variant === 'completa') {
      drawCover(ctx, 'LIBRETTO DI ISTRUZIONI COMPLETO');
      sectionIntro(ctx);
      sectionSetup(ctx);
      sectionCommands(ctx);
      sectionRuota(ctx);
      sectionCatena(ctx);
      sectionPacchi(ctx);
      sectionGhigliottina(ctx);
      sectionMusica(ctx);
      sectionEnding(ctx);
      sectionOffline(ctx);
      sectionAge(ctx);
      sectionPacks(ctx);
      sectionFaq(ctx);
      sectionCredits(ctx);
    } else {
      sectionQuick(ctx);
    }
    drawBackCover(ctx);

    const out = doc.save();
    return { bytes: out.bytes, pages: out.pages, variant: variant, generatedAt: generatedAt, coreVersion: coreVersion };
  }

  const api = {
    buildGuidePdf: buildGuidePdf,
    PHASE_LABELS: PHASE_LABELS,
    AGE_LABEL: AGE_LABEL
  };

  /* --------------------------------------------------------------------------
   *  Runtime browser: generazione, cache IndexedDB, aggiornamento automatico
   * ------------------------------------------------------------------------ */

  const GUIDE_VARIANTS = {
    completa: { label: 'Libretto di istruzioni completo', baseName: 'catena-doro-libretto-completo' },
    rapida: { label: 'Guida rapida', baseName: 'catena-doro-guida-rapida' }
  };
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const runtime = {
    status: 'idle',
    busy: false,
    error: null,
    signature: null,
    generatedAt: null,
    coreVersion: null,
    variants: {},
    blobs: {},
    urls: {},
    pending: false
  };
  let eventsBound = false;
  let refreshTimer = null;

  function jpegSize(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return { width: 512, height: 512 };
    }
    let i = 2;
    while (i < bytes.length - 9) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const length = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          height: (bytes[i + 5] << 8) | bytes[i + 6],
          width: (bytes[i + 7] << 8) | bytes[i + 8]
        };
      }
      i += 2 + length;
    }
    return { width: 512, height: 512 };
  }

  function signatureFor(coreVersion, catalog, records) {
    const catalogPart = ((catalog && catalog.packs) || [])
      .map(function (p) {
        return p.id + '@' + p.version;
      })
      .sort()
      .join(',');
    const packPart = (records || [])
      .map(function (r) {
        return r.id + '@' + (r.version || '?') + '@' + (r.source || 'catalogo');
      })
      .sort()
      .join(',');
    return coreVersion + '|' + catalogPart + '|' + packPart;
  }

  function publicSummary() {
    const variants = {};
    Object.keys(GUIDE_VARIANTS).forEach(function (key) {
      variants[key] = runtime.variants[key] || null;
    });
    return {
      status: runtime.status,
      busy: runtime.busy,
      error: runtime.error,
      signature: runtime.signature,
      generatedAt: runtime.generatedAt,
      coreVersion: runtime.coreVersion,
      variants: variants
    };
  }

  function emitGuideChange() {
    if (!isBrowser) {
      return;
    }
    try {
      document.dispatchEvent(new CustomEvent('catena:guide-changed', { detail: publicSummary() }));
    } catch (error) {
      /* ignora */
    }
  }

  function revokeGuideUrls() {
    Object.keys(runtime.urls).forEach(function (key) {
      try {
        URL.revokeObjectURL(runtime.urls[key]);
      } catch (error) {
        /* ignora */
      }
    });
    runtime.urls = {};
  }

  async function loadLogo() {
    try {
      const url = new URL('icons/logo-guide.jpg', window.location.href).href;
      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) {
        return null;
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const size = jpegSize(bytes);
      return { bytes: bytes, width: size.width, height: size.height };
    } catch (error) {
      return null;
    }
  }

  async function generateVariant(variant, baseOptions) {
    const built = buildGuidePdf(Object.assign({}, baseOptions, { variant: variant }));
    return {
      blob: new Blob([built.bytes], { type: 'application/pdf' }),
      bytes: built.bytes.length,
      pages: built.pages,
      generatedAt: built.generatedAt
    };
  }

  /**
   * Controlla se le guide sono aggiornate; se non lo sono le rigenera e le
   * salva in IndexedDB. Viene chiamata all'avvio e dopo ogni aggiornamento.
   */
  async function ensureFresh(opts) {
    opts = opts || {};
    if (!isBrowser || !window.CatenaStorage) {
      return publicSummary();
    }
    bindEvents();
    if (runtime.busy) {
      runtime.pending = true;
      return publicSummary();
    }
    runtime.busy = true;
    runtime.error = null;
    runtime.status = 'building';
    emitGuideChange();
    try {
      const storage = window.CatenaStorage;
      const coreVersion = await storage.getCoreVersion();
      const catalog = await storage.fetchCatalog();
      const records = await storage.getPackRecords();
      const signature = signatureFor(coreVersion, catalog, records);
      let stored = null;
      try {
        stored = await storage.getMeta(GUIDE_META_KEY);
      } catch (error) {
        stored = null;
      }
      const validStored = stored && stored.signature === signature && stored.variants &&
        stored.variants.completa && stored.variants.rapida && stored.variants.completa.blob &&
        stored.variants.rapida.blob;

      if (!opts.force && validStored) {
        runtime.signature = signature;
        runtime.generatedAt = stored.generatedAt;
        runtime.coreVersion = coreVersion;
        runtime.blobs = {
          completa: stored.variants.completa.blob,
          rapida: stored.variants.rapida.blob
        };
        runtime.variants = {
          completa: {
            label: GUIDE_VARIANTS.completa.label,
            bytes: stored.variants.completa.bytes,
            pages: stored.variants.completa.pages,
            generatedAt: stored.variants.completa.generatedAt
          },
          rapida: {
            label: GUIDE_VARIANTS.rapida.label,
            bytes: stored.variants.rapida.bytes,
            pages: stored.variants.rapida.pages,
            generatedAt: stored.variants.rapida.generatedAt
          }
        };
        runtime.status = 'ready';
      } else {
        revokeGuideUrls();
        const logo = await loadLogo();
        const generatedAt = new Date().toISOString();
        const installedPacks = records
          .map(function (record) {
            return record.data;
          })
          .filter(Boolean);
        const baseOptions = {
          catalog: catalog,
          packs: installedPacks,
          scopeLabel: 'installati su questo dispositivo',
          coreVersion: coreVersion,
          generatedAt: generatedAt,
          images: { logo: logo }
        };
        const completa = await generateVariant('completa', baseOptions);
        const rapida = await generateVariant('rapida', baseOptions);
        try {
          await storage.setMeta(GUIDE_META_KEY, {
            signature: signature,
            generatedAt: generatedAt,
            coreVersion: coreVersion,
            variants: { completa: completa, rapida: rapida }
          });
        } catch (error) {
          /* la guida resta comunque disponibile in questa sessione */
        }
        runtime.signature = signature;
        runtime.generatedAt = generatedAt;
        runtime.coreVersion = coreVersion;
        runtime.blobs = { completa: completa.blob, rapida: rapida.blob };
        runtime.variants = {
          completa: { label: GUIDE_VARIANTS.completa.label, bytes: completa.bytes, pages: completa.pages, generatedAt: generatedAt },
          rapida: { label: GUIDE_VARIANTS.rapida.label, bytes: rapida.bytes, pages: rapida.pages, generatedAt: generatedAt }
        };
        runtime.status = 'ready';
      }
    } catch (error) {
      runtime.error = error && error.message ? error.message : String(error);
      runtime.status = 'error';
    } finally {
      runtime.busy = false;
      if (runtime.pending) {
        runtime.pending = false;
        setTimeout(function () {
          ensureFresh({});
        }, 250);
      }
      emitGuideChange();
    }
    return publicSummary();
  }

  function getUrl(variant) {
    const key = GUIDE_VARIANTS[variant] ? variant : null;
    if (!key) {
      return null;
    }
    if (runtime.urls[key]) {
      return runtime.urls[key];
    }
    const blob = runtime.blobs[key];
    if (!blob) {
      return null;
    }
    try {
      runtime.urls[key] = URL.createObjectURL(blob);
      return runtime.urls[key];
    } catch (error) {
      return null;
    }
  }

  function fileName(variant) {
    const info = GUIDE_VARIANTS[variant] || GUIDE_VARIANTS.completa;
    return info.baseName + '-v' + (runtime.coreVersion || '1.13.0') + '.pdf';
  }

  function openGuide(variant) {
    if (!isBrowser) {
      return false;
    }
    const url = getUrl(variant);
    if (!url) {
      return false;
    }
    const win = window.open(url, '_blank');
    if (!win) {
      downloadGuide(variant);
      return false;
    }
    return true;
  }

  function downloadGuide(variant) {
    if (!isBrowser) {
      return null;
    }
    const url = getUrl(variant);
    if (!url) {
      return null;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName(variant);
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
    }, 400);
    return link.download;
  }

  function scheduleRefresh(reason) {
    if (!isBrowser) {
      return;
    }
    if (refreshTimer) {
      clearTimeout(refreshTimer);
    }
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      ensureFresh({ reason: reason });
    }, reason === 'boot' ? 50 : 900);
  }

  function bindEvents() {
    if (eventsBound || !isBrowser) {
      return;
    }
    eventsBound = true;
    document.addEventListener('catena:packs-changed', function () {
      scheduleRefresh('packs');
    });
    document.addEventListener('catena:network-changed', function (event) {
      if (event.detail && event.detail.online) {
        scheduleRefresh('online');
      }
    });
    document.addEventListener('catena:sw-state', function () {
      scheduleRefresh('sw');
    });
  }

  api.isBrowser = isBrowser;
  api.variants = GUIDE_VARIANTS;
  api.ensureFresh = ensureFresh;
  api.refresh = ensureFresh;
  api.getState = publicSummary;
  api.getUrl = getUrl;
  api.open = openGuide;
  api.download = downloadGuide;
  api.fileName = fileName;
  api.jpegSize = jpegSize;
  api.buildSignature = signatureFor;

  return api;
});
