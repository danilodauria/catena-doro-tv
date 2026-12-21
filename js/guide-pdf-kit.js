/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — guide-pdf-kit.js
 *  ---------------------------------------------------------------------------
 *  Micro-libreria PDF 1.4 senza dipendenze (funziona in browser e in Node):
 *   - pagine A4, testi con font Helvetica (WinAnsi), paragrafi, titoli,
 *     elenchi, tabelle, riquadri, badge
 *   - disegno vettoriale (ruota, pulsanti colorati, pacchi, linea del tempo)
 *   - incorporazione di immagini JPEG (logo)
 *
 *  API: PdfDoc, PALETTE, helpers draw* — usata da js/guide-pdf.js
 *  Licenza: MIT (vedi LICENSE)
 * ============================================================================
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CatenaPdfKit = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PAGE_W = 595.28;
  const PAGE_H = 841.89;

  const PALETTE = {
    navy: [0.027, 0.043, 0.094],
    navy2: [0.067, 0.102, 0.2],
    navy3: [0.102, 0.153, 0.302],
    ink: [0.106, 0.133, 0.2],
    muted: [0.376, 0.427, 0.545],
    white: [1, 1, 1],
    cream: [0.98, 0.965, 0.92],
    gold: [0.969, 0.843, 0.416],
    goldDark: [0.698, 0.522, 0.153],
    goldSoft: [1, 0.925, 0.729],
    red: [0.878, 0.282, 0.247],
    blue: [0.184, 0.486, 0.965],
    green: [0.18, 0.741, 0.443],
    yellow: [0.945, 0.749, 0.094],
    panel: [0.953, 0.961, 0.98],
    panel2: [0.914, 0.933, 0.973],
    line: [0.804, 0.835, 0.902],
    rowAlt: [0.957, 0.965, 0.984],
    sky: [0.89, 0.933, 0.996],
    greenSoft: [0.894, 0.965, 0.922]
  };

  /* Larghezze Helvetica / Helvetica-Bold (unità 1/1000 em, codici 32..126) */
  const WIDTHS_REGULAR = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];
  const WIDTHS_BOLD = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
    611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584
  ];

  const SPECIAL_CHARS = {
    '\u2018': 0x91, '\u2019': 0x92, '\u201C': 0x93, '\u201D': 0x94,
    '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97, '\u2026': 0x85,
    '\u20AC': 0x80, '\u2122': 0x99, '\u00A0': 0x20
  };

  const ASCII_FALLBACK = {
    '\u2192': '->', '\u2190': '<-', '\u2713': 'v', '\u2714': 'v'
  };

  const BASE_LETTER = {
    '\u00E0': 'a', '\u00E1': 'a', '\u00E2': 'a', '\u00E3': 'a', '\u00E4': 'a', '\u00E5': 'a',
    '\u00E8': 'e', '\u00E9': 'e', '\u00EA': 'e', '\u00EB': 'e',
    '\u00EC': 'i', '\u00ED': 'i', '\u00EE': 'i', '\u00EF': 'i',
    '\u00F2': 'o', '\u00F3': 'o', '\u00F4': 'o', '\u00F5': 'o', '\u00F6': 'o',
    '\u00F9': 'u', '\u00FA': 'u', '\u00FB': 'u', '\u00FC': 'u',
    '\u00E7': 'c', '\u00F1': 'n', '\u00DF': 's',
    '\u00C0': 'A', '\u00C1': 'A', '\u00C2': 'A', '\u00C4': 'A',
    '\u00C8': 'E', '\u00C9': 'E', '\u00CA': 'E', '\u00CB': 'E',
    '\u00CC': 'I', '\u00CD': 'I', '\u00CE': 'I', '\u00CF': 'I',
    '\u00D2': 'O', '\u00D3': 'O', '\u00D4': 'O', '\u00D6': 'O',
    '\u00D9': 'U', '\u00DA': 'U', '\u00DB': 'U', '\u00DC': 'U',
    '\u00C7': 'C', '\u00D1': 'N'
  };

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function fmt(value) {
    return round2(value).toString();
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** Converte una stringa Unicode in caratteri WinAnsi (codici 0..255). */
  function toWinAnsi(text) {
    const source = String(text === undefined || text === null ? '' : text);
    let out = '';
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      const code = source.charCodeAt(i);
      if (SPECIAL_CHARS[ch] !== undefined) {
        out += String.fromCharCode(SPECIAL_CHARS[ch]);
      } else if (code === 10 || code === 13 || code === 9) {
        out += ' ';
      } else if (code >= 32 && code <= 255) {
        out += ch;
      } else if (ASCII_FALLBACK[ch] !== undefined) {
        out += ASCII_FALLBACK[ch];
      } else {
        out += '?';
      }
    }
    return out;
  }

  function literal(text) {
    return '(' + toWinAnsi(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
  }

  function encodeLatin1(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function fillOp(color) {
    return fmt(color[0]) + ' ' + fmt(color[1]) + ' ' + fmt(color[2]) + ' rg';
  }

  function strokeOp(color) {
    return fmt(color[0]) + ' ' + fmt(color[1]) + ' ' + fmt(color[2]) + ' RG';
  }

  function paintOp(style) {
    if (style.fill && style.stroke) {
      return 'B';
    }
    if (style.fill) {
      return 'f';
    }
    return 'S';
  }

  function paintPrefix(style) {
    let prefix = '';
    if (style.fill) {
      prefix += fillOp(style.fill) + ' ';
    }
    if (style.stroke) {
      prefix += strokeOp(style.stroke) + ' ' + fmt(style.lineWidth || 1) + ' w ';
    }
    return prefix;
  }

  function charWidthCode(code, bold) {
    const table = bold ? WIDTHS_BOLD : WIDTHS_REGULAR;
    if (code >= 32 && code <= 126) {
      return table[code - 32];
    }
    const ch = String.fromCharCode(code);
    const base = BASE_LETTER[ch];
    if (base) {
      return table[base.charCodeAt(0) - 32];
    }
    if (ch === '\u00AB' || ch === '\u00BB') {
      return 556;
    }
    if (ch === '\u00B7' || ch === '\u00B0') {
      return 278;
    }
    return 556;
  }

  /** Larghezza del testo in punti tipografici. */
  function measure(str, size, bold) {
    const win = toWinAnsi(str);
    let total = 0;
    for (let i = 0; i < win.length; i++) {
      total += charWidthCode(win.charCodeAt(i), Boolean(bold));
    }
    return (total * size) / 1000;
  }

  /** Spezza il testo in righe che stanno nella larghezza indicata. */
  function wrapText(text, maxWidth, size, bold) {
    const paragraphs = String(text === undefined || text === null ? '' : text).split('\n');
    const lines = [];
    paragraphs.forEach(function (paragraph) {
      const words = paragraph.split(/\s+/).filter(function (w) { return w.length > 0; });
      if (!words.length) {
        lines.push('');
        return;
      }
      let current = '';
      words.forEach(function (word) {
        const candidate = current ? current + ' ' + word : word;
        if (measure(candidate, size, bold) <= maxWidth) {
          current = candidate;
          return;
        }
        if (current) {
          lines.push(current);
          current = '';
        }
        if (measure(word, size, bold) <= maxWidth) {
          current = word;
          return;
        }
        /* parola più lunga della riga: spezzata a caratteri */
        let chunk = '';
        for (let i = 0; i < word.length; i++) {
          const next = chunk + word[i];
          if (measure(next, size, bold) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = word[i];
          } else {
            chunk = next;
          }
        }
        current = chunk;
      });
      if (current) {
        lines.push(current);
      }
    });
    return lines;
  }

  /* --------------------------------------------------------------------------
   *  Documento PDF
   * ------------------------------------------------------------------------ */

  function PdfDoc(cfg) {
    cfg = cfg || {};
    this.cfg = cfg;
    this.pages = [];
    this.page = null;
    this.y = 0;
    this.width = PAGE_W;
    this.height = PAGE_H;
    this.margin = { top: 66, bottom: 60, left: 46, right: 46 };
    this.contentWidth = PAGE_W - this.margin.left - this.margin.right;
    this.images = [];
    this.newPage(true);
  }

  PdfDoc.prototype.raw = function (command) {
    this.page.ops.push(command);
  };

  PdfDoc.prototype.newPage = function (isFirst) {
    this.page = { ops: [] };
    this.pages.push(this.page);
    this.pageNumber = this.pages.length;
    this.y = this.margin.top;
    if (!isFirst && typeof this.cfg.header === 'function') {
      this.cfg.header(this, this.pageNumber);
    }
  };

  PdfDoc.prototype.pageBreak = function () {
    this.newPage(false);
  };

  PdfDoc.prototype.ensure = function (height) {
    if (this.y + height > PAGE_H - this.margin.bottom) {
      this.newPage(false);
      return true;
    }
    return false;
  };

  PdfDoc.prototype.spacer = function (height) {
    this.y += height;
  };

  PdfDoc.prototype.pageBackground = function (color) {
    this.rect(0, 0, PAGE_W, PAGE_H, { fill: color });
  };

  PdfDoc.prototype.rect = function (x, yTop, w, h, style) {
    style = style || {};
    const y = PAGE_H - yTop - h;
    let ops = paintPrefix(style);
    if (style.radius) {
      ops += roundedRectOps(x, y, w, h, style.radius) + ' ' + paintOp(style);
    } else {
      ops += fmt(x) + ' ' + fmt(y) + ' ' + fmt(w) + ' ' + fmt(h) + ' re ' + paintOp(style);
    }
    this.raw(ops);
  };

  PdfDoc.prototype.line = function (x1, y1, x2, y2, style) {
    style = style || {};
    this.raw(
      strokeOp(style.color || PALETTE.ink) + ' ' + fmt(style.width || 1) + ' w ' +
        fmt(x1) + ' ' + fmt(PAGE_H - y1) + ' m ' +
        fmt(x2) + ' ' + fmt(PAGE_H - y2) + ' l S'
    );
  };

  PdfDoc.prototype.poly = function (points, style) {
    style = style || {};
    const cmds = points.map(function (p, index) {
      return fmt(p[0]) + ' ' + fmt(PAGE_H - p[1]) + ' ' + (index === 0 ? 'm' : 'l');
    });
    this.raw(paintPrefix(style) + cmds.join(' ') + ' h ' + paintOp(style));
  };

  PdfDoc.prototype.circle = function (cx, cyTop, r, style) {
    style = style || {};
    const cy = PAGE_H - cyTop;
    const k = 0.5522847498 * r;
    const ops = [
      fmt(cx + r) + ' ' + fmt(cy) + ' m',
      fmt(cx + r) + ' ' + fmt(cy + k) + ' ' + fmt(cx + k) + ' ' + fmt(cy + r) + ' ' + fmt(cx) + ' ' + fmt(cy + r) + ' c',
      fmt(cx - k) + ' ' + fmt(cy + r) + ' ' + fmt(cx - r) + ' ' + fmt(cy + k) + ' ' + fmt(cx - r) + ' ' + fmt(cy) + ' c',
      fmt(cx - r) + ' ' + fmt(cy - k) + ' ' + fmt(cx - k) + ' ' + fmt(cy - r) + ' ' + fmt(cx) + ' ' + fmt(cy - r) + ' c',
      fmt(cx + k) + ' ' + fmt(cy - r) + ' ' + fmt(cx + r) + ' ' + fmt(cy - k) + ' ' + fmt(cx + r) + ' ' + fmt(cy) + ' c'
    ];
    this.raw(paintPrefix(style) + ops.join(' ') + ' h ' + paintOp(style));
  };

  /** Spicchio di cerchio (per la ruota). Angoli in radianti, y verso il basso. */
  PdfDoc.prototype.pieSlice = function (cx, cyTop, r, a0, a1, style) {
    style = style || {};
    const py = function (y) { return PAGE_H - y; };
    const point = function (angle) { return [cx + Math.cos(angle) * r, cyTop + Math.sin(angle) * r]; };
    const start = point(a0);
    const ops = [fmt(cx) + ' ' + fmt(py(cyTop)) + ' m', fmt(start[0]) + ' ' + fmt(py(start[1])) + ' l'];
    const delta = a1 - a0;
    const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
    const step = delta / segments;
    const k = (4 / 3) * Math.tan(step / 4) * r;
    let angle = a0;
    for (let i = 0; i < segments; i++) {
      const p0 = point(angle);
      const p1 = point(angle + step);
      const c1 = [p0[0] - Math.sin(angle) * k, p0[1] + Math.cos(angle) * k];
      const c2 = [p1[0] + Math.sin(angle + step) * k, p1[1] - Math.cos(angle + step) * k];
      ops.push(
        fmt(c1[0]) + ' ' + fmt(py(c1[1])) + ' ' +
          fmt(c2[0]) + ' ' + fmt(py(c2[1])) + ' ' +
          fmt(p1[0]) + ' ' + fmt(py(p1[1])) + ' c'
      );
      angle += step;
    }
    this.raw(paintPrefix(style) + ops.join(' ') + ' h ' + paintOp(style));
  };

  /**
   * Testo. yTop è la coordinata dall'alto del bordo superiore della riga.
   * opts: { size, bold, italic, color, align: 'left'|'center'|'right' }
   */
  PdfDoc.prototype.text = function (str, x, yTop, opts) {
    opts = opts || {};
    const size = opts.size || 10.3;
    const bold = Boolean(opts.bold);
    const italic = Boolean(opts.italic);
    const font = bold && italic ? 'F4' : bold ? 'F2' : italic ? 'F3' : 'F1';
    const color = opts.color || PALETTE.ink;
    const width = measure(str, size, bold);
    let drawX = x;
    if (opts.align === 'center') {
      drawX = x - width / 2;
    } else if (opts.align === 'right') {
      drawX = x - width;
    }
    const baseline = PAGE_H - (yTop + size * 0.8);
    this.raw(
      fillOp(color) + ' BT /' + font + ' ' + fmt(size) + ' Tf 1 0 0 1 ' +
        fmt(drawX) + ' ' + fmt(baseline) + ' Tm ' + literal(str) + ' Tj ET'
    );
    return width;
  };

  PdfDoc.prototype.wrap = function (text, width, size, bold) {
    return wrapText(text, width, size, bold);
  };

  /** Paragrafo con wrapping automatico. Aggiorna this.y. */
  PdfDoc.prototype.paragraph = function (text, opts) {
    opts = opts || {};
    const size = opts.size || 10.3;
    const bold = Boolean(opts.bold);
    const italic = Boolean(opts.italic);
    const color = opts.color || PALETTE.ink;
    const lineHeight = opts.lineHeight || 1.45;
    const lineH = size * lineHeight;
    const width = opts.width !== undefined ? opts.width : this.contentWidth;
    const x = opts.x !== undefined ? opts.x : this.margin.left;
    const spaceAfter = opts.spaceAfter !== undefined ? opts.spaceAfter : 6;
    const lines = wrapText(text, width, size, bold);
    if (!opts.noBreak) {
      this.ensure(Math.min(lines.length, 2) * lineH);
    }
    for (let i = 0; i < lines.length; i++) {
      this.ensure(lineH);
      let drawX = x;
      if (opts.align === 'center') {
        drawX = opts.x !== undefined ? x : x + width / 2;
      } else if (opts.align === 'right') {
        drawX = opts.x !== undefined ? x : x + width;
      }
      this.text(lines[i], drawX, this.y, {
        size: size,
        bold: bold,
        italic: italic,
        color: color,
        align: opts.align || 'left'
      });
      this.y += lineH;
    }
    this.y += spaceAfter;
  };

  PdfDoc.prototype.heading = function (text, level, opts) {
    level = level || 2;
    opts = opts || {};
    if (level === 1) {
      this.ensure(46);
      this.y += 2;
      this.text(text, this.margin.left, this.y, { size: 19.5, bold: true, color: PALETTE.navy });
      this.y += 26;
      this.rect(this.margin.left, this.y, 52, 3.4, { fill: PALETTE.gold, radius: 1.5 });
      this.y += 13;
      return;
    }
    if (level === 2) {
      this.ensure(34);
      this.y += 7;
      this.rect(this.margin.left, this.y + 1, 4, 15, { fill: PALETTE.goldDark, radius: 2 });
      this.text(text, this.margin.left + 12, this.y, { size: 13.8, bold: true, color: PALETTE.navy });
      this.y += 22;
      if (!opts.noRule) {
        this.line(this.margin.left, this.y - 5, PAGE_W - this.margin.right, this.y - 5, {
          color: PALETTE.line,
          width: 0.7
        });
        this.y += 3;
      }
      return;
    }
    this.ensure(24);
    this.y += 4;
    this.text(text, this.margin.left, this.y, { size: 11.2, bold: true, color: PALETTE.navy3 });
    this.y += 17;
  };

  /** Elenco puntato. items: stringa oppure { title, text }. */
  PdfDoc.prototype.bullets = function (items, opts) {
    const doc = this;
    opts = opts || {};
    const size = opts.size || 10.1;
    const lineHeight = opts.lineHeight || 1.42;
    const lineH = size * lineHeight;
    const gap = opts.gap !== undefined ? opts.gap : 2.5;
    const indent = opts.indent !== undefined ? opts.indent : 13;
    items.forEach(function (item) {
      const title = typeof item === 'object' && item ? item.title : '';
      const body = typeof item === 'object' && item ? item.text : String(item);
      const x = doc.margin.left + (opts.xOffset || 0);
      const width = doc.contentWidth - (opts.xOffset || 0) - indent;
      const lines = wrapText(body, width, size, Boolean(opts.bold));
      const totalH = lines.length * lineH + (title ? 14 : 0);
      doc.ensure(Math.min(totalH, lineH * 2));
      const bulletY = doc.y + 1;
      doc.circle(x + 4, bulletY + size * 0.45, 1.8, { fill: opts.bulletColor || PALETTE.goldDark });
      if (title) {
        doc.text(title, x + indent, doc.y, { size: size, bold: true, color: PALETTE.navy3 });
        doc.y += 14;
      }
      for (let i = 0; i < lines.length; i++) {
        doc.ensure(lineH);
        doc.text(lines[i], x + indent, doc.y, { size: size, color: opts.color || PALETTE.ink });
        doc.y += lineH;
      }
      doc.y += gap;
    });
    doc.y += opts.spaceAfter !== undefined ? opts.spaceAfter : 3;
  };

  /** Riquadro con titolo e testo (callout). */
  PdfDoc.prototype.callout = function (title, body, opts) {
    const doc = this;
    opts = opts || {};
    const x = this.margin.left;
    const width = this.contentWidth;
    const pad = 11;
    const size = opts.size || 9.8;
    const lineH = size * 1.42;
    const titleH = title ? 15 : 0;
    const lines = wrapText(body, width - pad * 2 - 6, size, false);
    const boxH = pad * 2 + titleH + lines.length * lineH;
    if (this.y + Math.min(boxH, 60) > PAGE_H - this.margin.bottom) {
      this.newPage(false);
    }
    if (boxH < PAGE_H - this.margin.top - this.margin.bottom) {
      const yTop = this.y;
      this.rect(x, yTop, width, boxH, { fill: opts.fill || PALETTE.panel, radius: 7 });
      this.rect(x, yTop, 4.5, boxH, { fill: opts.accent || PALETTE.gold, radius: 2 });
      let cursor = yTop + pad;
      if (title) {
        this.text(title, x + pad + 4, cursor, { size: 10.4, bold: true, color: opts.titleColor || PALETTE.navy });
        cursor += titleH;
      }
      lines.forEach(function (line) {
        doc.text(line, x + pad + 4, cursor, { size: size, color: opts.color || PALETTE.ink });
        cursor += lineH;
      });
      this.y = yTop + boxH + 9;
    } else {
      /* riquadro troppo alto: testo normale su più pagine */
      if (title) {
        this.paragraph(title, { bold: true, color: PALETTE.navy, spaceAfter: 2 });
      }
      this.paragraph(body, { size: size, spaceAfter: 8 });
    }
    // eslint-disable-next-line no-use-before-define
  };

  /**
   * Tabella con intestazione colorata, testo a capo e interruzioni di pagina.
   * spec: { columns: [{label, width, align?, bold?}], rows: [[...]], fontSize? }
   */
  PdfDoc.prototype.table = function (spec) {
    const doc = this;
    const cols = spec.columns;
    const fs = spec.fontSize || 9.1;
    const padX = 5;
    const padY = 4.2;
    const lh = fs * 1.32;
    const totalW = cols.reduce(function (sum, c) { return sum + c.width; }, 0);
    const x0 = spec.x !== undefined ? spec.x : this.margin.left;

    function drawHeader() {
      doc.ensure(26);
      const yTop = doc.y;
      doc.rect(x0, yTop, totalW, 19, { fill: PALETTE.navy, radius: 3 });
      let x = x0;
      cols.forEach(function (col) {
        doc.text(col.label, x + padX, yTop + 5, { size: 8.5, bold: true, color: PALETTE.gold });
        x += col.width;
      });
      doc.y += 19;
    }

    drawHeader();
    (spec.rows || []).forEach(function (row, rowIndex) {
      const wrapped = cols.map(function (col, colIndex) {
        return wrapText(String(row[colIndex] === undefined ? '' : row[colIndex]), col.width - padX * 2, fs, Boolean(col.bold));
      });
      const lines = Math.max.apply(null, wrapped.map(function (w) { return w.length; }).concat([1]));
      const rowH = lines * lh + padY * 2;
      if (doc.y + rowH > PAGE_H - doc.margin.bottom) {
        doc.newPage(false);
        doc.y += 3;
        drawHeader();
      }
      const yTop = doc.y;
      if (rowIndex % 2 === 0) {
        doc.rect(x0, yTop, totalW, rowH, { fill: PALETTE.rowAlt });
      }
      doc.line(x0, yTop + rowH, x0 + totalW, yTop + rowH, { color: PALETTE.line, width: 0.6 });
      let x = x0;
      cols.forEach(function (col, colIndex) {
        let lineY = yTop + padY;
        wrapped[colIndex].forEach(function (line) {
          let drawX = x + padX;
          if (col.align === 'center') {
            drawX = x + col.width / 2;
          } else if (col.align === 'right') {
            drawX = x + col.width - padX;
          }
          doc.text(line, drawX, lineY, {
            size: fs,
            bold: Boolean(col.bold),
            color: spec.color || PALETTE.ink,
            align: col.align || 'left'
          });
          lineY += lh;
        });
        x += col.width;
      });
      doc.y += rowH;
    });
    this.y += spec.spaceAfter !== undefined ? spec.spaceAfter : 9;
  };

  /** Badge (pillola colorata). Ritorna la larghezza occupata. */
  PdfDoc.prototype.badge = function (text, x, yTop, opts) {
    opts = opts || {};
    const size = opts.size || 8.6;
    const padX = opts.padX || 8;
    const h = opts.height || size + 9;
    const w = measure(text, size, true) + padX * 2;
    this.rect(x, yTop, w, h, { fill: opts.fill || PALETTE.gold, radius: h / 2 });
    this.text(text, x + w / 2, yTop + (h - size) / 2 - 0.4, {
      size: size,
      bold: true,
      color: opts.color || PALETTE.navy,
      align: 'center'
    });
    return w;
  };

  PdfDoc.prototype.addImage = function (img) {
    const name = 'Im' + (this.images.length + 1);
    this.images.push({ name: name, bytes: img.bytes, width: img.width, height: img.height });
    return name;
  };

  PdfDoc.prototype.drawImage = function (name, x, yTop, w, h) {
    this.raw(
      'q ' + fmt(w) + ' 0 0 ' + fmt(h) + ' ' + fmt(x) + ' ' + fmt(PAGE_H - yTop - h) + ' cm /' + name + ' Do Q'
    );
  };

  /* --------------------------------------------------------------------------
   *  Assemblaggio del file PDF
   * ------------------------------------------------------------------------ */

  PdfDoc.prototype.save = function () {
    if (typeof this.cfg.footer === 'function') {
      const original = this.page;
      for (let i = 0; i < this.pages.length; i++) {
        this.page = this.pages[i];
        this.cfg.footer(this, i, this.pages.length);
      }
      this.page = original;
    }

    const nobj = (this._nextId = 1);
    const body = [];
    const addObject = function (content) {
      body.push(content);
      return body.length;
    };

    addObject('<< /Type /Catalog /Pages 2 0 R >>');
    addObject('PAGES_PLACEHOLDER');

    addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
    addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>');

    const doc = this;
    const xobjectRefs = [];
    this.images.forEach(function (img) {
      const id = body.length + 1;
      xobjectRefs.push('/' + img.name + ' ' + id + ' 0 R');
      body.push({
        isStream: true,
        dict:
          '<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.bytes.length + ' >>',
        bytes: img.bytes
      });
    });

    const xobjectDict = xobjectRefs.length ? '/XObject << ' + xobjectRefs.join(' ') + ' >> ' : '';
    const kids = [];
    this.pages.forEach(function (page) {
      const pageStream = page.ops.join('\n');
      const contentBytes = encodeLatin1(pageStream);
      const contentId = body.length + 2;
      const pageId = body.length + 1;
      kids.push(pageId + ' 0 R');
      body.push(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + fmt(PAGE_W) + ' ' + fmt(PAGE_H) + '] ' +
          '/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> ' + xobjectDict + '>> ' +
          '/Contents ' + contentId + ' 0 R >>'
      );
      body.push({
        isStream: true,
        dict: '<< /Length ' + contentBytes.length + ' >>',
        bytes: contentBytes
      });
    });
    body[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + this.pages.length + ' >>';

    const now = new Date();
    const pad = function (value) { return String(value).padStart(2, '0'); };
    const dateString =
      'D:' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) +
      pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    const infoId = body.length + 1;
    body.push(
      '<< /Title ' + literal(this.cfg.title || 'Catena d\'Oro') + ' /Author ' + literal('Catena d\'Oro: TV Party Edition') +
        ' /Subject ' + literal(this.cfg.subject || 'Libretto di istruzioni') +
        ' /Creator ' + literal('Catena d\'Oro guide-pdf') + ' /Producer ' + literal('Catena d\'Oro PDF Kit') +
        ' /CreationDate (' + dateString + ') >>'
    );

    /* Costruzione byte finali */
    const header = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
    const chunks = [header];
    let offset = header.length;
    const offsets = [0];
    body.forEach(function (obj, index) {
      offsets.push(offset);
      const id = index + 1;
      const prefix = encodeLatin1(id + ' 0 obj\n');
      let parts;
      if (obj && obj.isStream) {
        parts = [
          prefix,
          encodeLatin1(obj.dict + '\nstream\n'),
          obj.bytes,
          encodeLatin1('\nendstream\nendobj\n')
        ];
      } else {
        parts = [prefix, encodeLatin1(String(obj) + '\nendobj\n')];
      }
      parts.forEach(function (part) {
        chunks.push(part);
        offset += part.length;
      });
    });
    const xrefOffset = offset;
    let xref = 'xref\n0 ' + (body.length + 1) + '\n0000000000 65535 f \n';
    for (let i = 1; i <= body.length; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    xref +=
      'trailer\n<< /Size ' + (body.length + 1) + ' /Root 1 0 R /Info ' + infoId + ' 0 R >>\n' +
      'startxref\n' + xrefOffset + '\n%%EOF\n';
    chunks.push(encodeLatin1(xref));

    const total = chunks.reduce(function (sum, chunk) { return sum + chunk.length; }, 0);
    const bytes = new Uint8Array(total);
    let position = 0;
    chunks.forEach(function (chunk) {
      bytes.set(chunk, position);
      position += chunk.length;
    });
    return { bytes: bytes, pages: this.pages.length };
  };

  function roundedRectOps(x, y, w, h, r) {
    const radius = clamp(r, 0, Math.min(w / 2, h / 2));
    const k = 0.5522847498 * radius;
    return [
      fmt(x + radius) + ' ' + fmt(y) + ' m',
      fmt(x + w - radius) + ' ' + fmt(y) + ' l',
      fmt(x + w - radius + k) + ' ' + fmt(y) + ' ' + fmt(x + w) + ' ' + fmt(y + radius - k) + ' ' + fmt(x + w) + ' ' + fmt(y + radius) + ' c',
      fmt(x + w) + ' ' + fmt(y + h - radius) + ' l',
      fmt(x + w) + ' ' + fmt(y + h - radius + k) + ' ' + fmt(x + w - radius + k) + ' ' + fmt(y + h) + ' ' + fmt(x + w - radius) + ' ' + fmt(y + h) + ' c',
      fmt(x + radius) + ' ' + fmt(y + h) + ' l',
      fmt(x + radius - k) + ' ' + fmt(y + h) + ' ' + fmt(x) + ' ' + fmt(y + h - radius + k) + ' ' + fmt(x) + ' ' + fmt(y + h - radius) + ' c',
      fmt(x) + ' ' + fmt(y + radius) + ' l',
      fmt(x) + ' ' + fmt(y + radius - k) + ' ' + fmt(x + radius - k) + ' ' + fmt(y) + ' ' + fmt(x + radius) + ' ' + fmt(y) + ' c',
      'h'
    ].join(' ');
  }

  /* --------------------------------------------------------------------------
   *  Illustrazioni vettoriali per il libretto
   * ------------------------------------------------------------------------ */

  /** Ruota della fortuna dorata (stile icona del gioco). */
  function drawWheel(doc, cx, cy, r) {
    const wedges = 12;
    for (let i = 0; i < wedges; i++) {
      const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / wedges;
      const a1 = a0 + (2 * Math.PI) / wedges;
      doc.pieSlice(cx, cy, r, a0, a1, {
        fill: i % 2 === 0 ? PALETTE.gold : PALETTE.goldDark,
        stroke: PALETTE.navy,
        lineWidth: 1.2
      });
    }
    doc.circle(cx, cy, r * 0.97, { stroke: PALETTE.goldSoft, width: 2.2 });
    doc.circle(cx, cy, r * 0.2, { fill: PALETTE.navy, stroke: PALETTE.gold, width: 3 });
    doc.circle(cx, cy, r * 0.06, { fill: PALETTE.gold });
    doc.poly(
      [[cx, cy - r - 15], [cx + 11, cy - r + 2], [cx - 11, cy - r + 2]],
      { fill: PALETTE.red, stroke: PALETTE.cream, lineWidth: 1.4 }
    );
  }

  /** Tabellone enigmistico: frase con lettere nascoste (hiddenChars: stringa). */
  function drawPhraseTiles(doc, phrase, hiddenChars, x, yTop, maxWidth) {
    const totalLetters = phrase.replace(/ /g, '').length;
    const tileW = Math.min(20, (maxWidth - 10) / Math.max(1, totalLetters * 1.18));
    const tileH = tileW * 1.22;
    const gap = Math.max(1.4, tileW * 0.12);
    let cursorX = x;
    const hidden = String(hiddenChars || '').toUpperCase();
    for (let i = 0; i < phrase.length; i++) {
      const ch = phrase[i];
      if (ch === ' ') {
        cursorX += tileW * 0.62;
        continue;
      }
      const isHidden = hidden.indexOf(ch) !== -1;
      doc.rect(cursorX, yTop, tileW, tileH, {
        fill: isHidden ? PALETTE.navy3 : PALETTE.gold,
        radius: Math.max(2, tileW * 0.16),
        stroke: PALETTE.goldDark,
        lineWidth: 0.7
      });
      doc.text(isHidden ? '_' : ch, cursorX + tileW / 2, yTop + tileH * 0.22, {
        size: tileW * 0.68,
        bold: true,
        color: isHidden ? PALETTE.gold : PALETTE.navy,
        align: 'center'
      });
      cursorX += tileW + gap;
    }
    return tileH;
  }

  /** Pulsantiera 2x2 colorata (Rosso, Blu, Giallo, Verde). */
  function drawControllerButtons(doc, x, yTop, width, labels, small) {
    const gap = small ? 6 : 9;
    const cellW = (width - gap) / 2;
    const cellH = small ? 26 : 34;
    const colors = [PALETTE.red, PALETTE.blue, PALETTE.yellow, PALETTE.green];
    const textColors = [PALETTE.white, PALETTE.white, PALETTE.navy, PALETTE.navy];
    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = x + col * (cellW + gap);
      const by = yTop + row * (cellH + gap);
      doc.rect(bx, by, cellW, cellH, { fill: colors[i], radius: 8 });
      doc.text(labels && labels[i] ? labels[i] : '', bx + cellW / 2, by + cellH / 2 - (small ? 4 : 5), {
        size: small ? 8.6 : 10.2,
        bold: true,
        color: textColors[i],
        align: 'center'
      });
    }
    return cellH * 2 + gap;
  }

  /** Scheda telefono con "schermata segreta" (parola visibile solo al suggeritore). */
  function drawPhoneSecret(doc, x, yTop, width, height, word) {
    doc.rect(x, yTop, width, height, { fill: PALETTE.navy, radius: 14, stroke: PALETTE.navy3, lineWidth: 2 });
    doc.rect(x + width / 2 - 14, yTop + 7, 28, 4, { fill: PALETTE.navy3, radius: 2 });
    doc.text('SCHERMATA SEGRETA', x + width / 2, yTop + 20, {
      size: 7.4,
      bold: true,
      color: PALETTE.gold,
      align: 'center'
    });
    doc.text('Mostrala solo a chi suggerisce', x + width / 2, yTop + 31, {
      size: 6.8,
      color: PALETTE.muted,
      align: 'center'
    });
    doc.rect(x + 10, yTop + 44, width - 20, 44, { fill: PALETTE.goldSoft, radius: 9 });
    doc.text(word || 'ELEFANTE', x + width / 2, yTop + 58, {
      size: Math.min(15, (width - 34) / Math.max(1, String(word || '').length) * 1.6),
      bold: true,
      color: PALETTE.navy,
      align: 'center'
    });
    const btnW = (width - 30) / 2;
    doc.rect(x + 10, yTop + 98, btnW, 26, { fill: PALETTE.green, radius: 7 });
    doc.text('INDOVINATA', x + 10 + btnW / 2, yTop + 108, { size: 7.2, bold: true, color: PALETTE.white, align: 'center' });
    doc.rect(x + 20 + btnW, yTop + 98, btnW, 26, { fill: PALETTE.yellow, radius: 7 });
    doc.text('PASSO', x + 20 + btnW + btnW / 2, yTop + 108, { size: 7.2, bold: true, color: PALETTE.navy, align: 'center' });
  }

  /** Griglia di 10 pacchi numerati (5 colonne x 2 righe). */
  function drawPackGrid(doc, x, yTop, width, opened) {
    const cols = 5;
    const gap = 7;
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = cellW * 0.62;
    const openedList = opened || [];
    for (let i = 0; i < 10; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bx = x + col * (cellW + gap);
      const by = yTop + row * (cellH + gap);
      const isOpen = openedList.indexOf(i + 1) !== -1;
      doc.rect(bx, by, cellW, cellH, {
        fill: isOpen ? PALETTE.navy3 : PALETTE.gold,
        radius: 7,
        stroke: PALETTE.goldDark,
        lineWidth: 1
      });
      doc.text(String(i + 1), bx + cellW / 2, by + cellH / 2 - 7, {
        size: 15,
        bold: true,
        color: isOpen ? PALETTE.gold : PALETTE.navy,
        align: 'center'
      });
    }
    return cellH * 2 + gap;
  }

  /** Finta schermata Home con le tre modalità. */
  function drawHomeMockup(doc, x, yTop, width) {
    const height = 128;
    doc.rect(x, yTop, width, height, { fill: PALETTE.navy, radius: 12 });
    doc.rect(x + 12, yTop + 10, 42, 9, { fill: PALETTE.gold, radius: 4 });
    doc.text('Catena d\'Oro', x + 60, yTop + 9, { size: 9.5, bold: true, color: PALETTE.gold });
    doc.rect(x + width - 92, yTop + 8, 80, 13, { fill: PALETTE.navy3, radius: 6 });
    doc.text('Adatto a tutti - 3+', x + width - 52, yTop + 11, { size: 6.8, bold: true, color: PALETTE.gold, align: 'center' });
    const cards = [
      { title: 'Schermo TV', sub: 'HOST - tabellone', color: PALETTE.gold },
      { title: 'Telecomando', sub: 'CLIENT - pulsanti', color: PALETTE.blue },
      { title: 'Tavolo unico', sub: 'un solo dispositivo', color: PALETTE.green }
    ];
    const gap = 8;
    const cardW = (width - 24 - gap * 2) / 3;
    cards.forEach(function (card, index) {
      const bx = x + 12 + index * (cardW + gap);
      const by = yTop + 32;
      doc.rect(bx, by, cardW, 84, { fill: PALETTE.navy2, radius: 9, stroke: PALETTE.navy3, lineWidth: 1 });
      doc.circle(bx + cardW / 2, by + 24, 13, { fill: card.color });
      doc.text(card.title, bx + cardW / 2, by + 46, { size: 9, bold: true, color: PALETTE.white, align: 'center' });
      doc.text(card.sub, bx + cardW / 2, by + 60, { size: 6.8, color: PALETTE.muted, align: 'center' });
      doc.rect(bx + cardW / 2 - 22, by + 71, 44, 9, { fill: card.color, radius: 4.5 });
    });
    return height;
  }

  /** Linea del tempo in stile Hitster con brani posizionati. */
  function drawTimeline(doc, x, yTop, width, items) {
    const height = 74;
    doc.rect(x, yTop, width, height, { fill: PALETTE.panel, radius: 9 });
    const lineY = yTop + 40;
    doc.line(x + 16, lineY, x + width - 16, lineY, { color: PALETTE.goldDark, width: 2 });
    const list = items || [];
    const step = list.length > 1 ? (width - 44) / (list.length - 1) : 0;
    list.forEach(function (item, index) {
      const px = list.length > 1 ? x + 22 + index * step : x + width / 2;
      doc.circle(px, lineY, 4.5, { fill: item.highlight ? PALETTE.green : PALETTE.gold, stroke: PALETTE.navy, width: 1.2 });
      doc.text(String(item.year), px, yTop + 14, { size: 8.8, bold: true, color: PALETTE.navy, align: 'center' });
      doc.text(item.label || '', px, yTop + 52, { size: 7, color: PALETTE.muted, align: 'center' });
    });
    return height;
  }

  /** Scala della ghigliottina: 5 coppie Blu/Rosso + parola finale. */
  function drawGhigliottina(doc, x, yTop, width) {
    const rows = [
      ['SPADA', 'SCUDO', 'blu'],
      ['MARTELLO', 'GATTO', 'rosso'],
      ['CANE', 'CANGURO', 'blu'],
      ['VERDE', 'ROSSO', 'rosso'],
      ['FRESCO', 'CALDO', 'blu']
    ];
    const gap = 5;
    const rowH = 24;
    doc.rect(x, yTop, width, rows.length * (rowH + gap) + 44, { fill: PALETTE.panel, radius: 9 });
    let cursor = yTop + 10;
    rows.forEach(function (row, index) {
      const half = (width - 20 - gap) / 2;
      const isBlue = row[2] === 'blu';
      doc.rect(x + 10, cursor, half, rowH, {
        fill: isBlue ? PALETTE.blue : PALETTE.navy2,
        radius: 6
      });
      doc.text(row[0], x + 10 + half / 2, cursor + 7, {
        size: 9.2,
        bold: true,
        color: isBlue ? PALETTE.white : PALETTE.muted,
        align: 'center'
      });
      doc.rect(x + 10 + half + gap, cursor, half, rowH, {
        fill: isBlue ? PALETTE.navy2 : PALETTE.red,
        radius: 6
      });
      doc.text(row[1], x + 10 + half + gap + half / 2, cursor + 7, {
        size: 9.2,
        bold: true,
        color: isBlue ? PALETTE.muted : PALETTE.white,
        align: 'center'
      });
      cursor += rowH + gap;
    });
    doc.rect(x + 10, cursor + 2, width - 20, 28, { fill: PALETTE.navy, radius: 6 });
    doc.text('PAROLA FINALE:  PESCE', x + width / 2, cursor + 11, {
      size: 10.4,
      bold: true,
      color: PALETTE.gold,
      align: 'center'
    });
    return cursor + 30 - yTop + 8;
  }

  /** Grande bollino di classificazione per età. */
  function drawAgeBadge(doc, x, yTop, size) {
    const s = size || 74;
    doc.rect(x, yTop, s, s, { fill: PALETTE.green, radius: 12 });
    doc.text('3+', x + s / 2, yTop + s * 0.2, {
      size: s * 0.44,
      bold: true,
      color: PALETTE.white,
      align: 'center'
    });
    doc.text('PER TUTTI', x + s / 2, yTop + s * 0.72, {
      size: s * 0.135,
      bold: true,
      color: PALETTE.white,
      align: 'center'
    });
    return s;
  }

  return {
    PAGE_W: PAGE_W,
    PAGE_H: PAGE_H,
    PALETTE: PALETTE,
    PdfDoc: PdfDoc,
    measure: measure,
    wrapText: wrapText,
    toWinAnsi: toWinAnsi,
    drawWheel: drawWheel,
    drawPhraseTiles: drawPhraseTiles,
    drawControllerButtons: drawControllerButtons,
    drawPhoneSecret: drawPhoneSecret,
    drawPackGrid: drawPackGrid,
    drawHomeMockup: drawHomeMockup,
    drawTimeline: drawTimeline,
    drawGhigliottina: drawGhigliottina,
    drawAgeBadge: drawAgeBadge
  };
});
