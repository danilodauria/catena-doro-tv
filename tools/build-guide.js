#!/usr/bin/env node
/*
 * ============================================================================
 *  CATENA D'ORO: TV Party Edition — tools/build-guide.js
 *  ---------------------------------------------------------------------------
 *  Rigenera i PDF pubblici in docs/ usando gli stessi contenuti della guida
 *  generata nel browser:
 *    docs/guida-catena-doro.pdf  (Libretto di istruzioni completo)
 *    docs/guida-rapida.pdf       (Guida rapida)
 *    docs/guida-meta.json        (versione, data, pagine, sha256)
 *
 *  Uso:  node tools/build-guide.js
 *  Viene eseguito anche dal workflow GitHub Actions a ogni modifica di
 *  sw.js, data/**, js/guide-pdf*.js, tools/build-guide.js, icons/logo-guide.jpg
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const guide = require('../js/guide-pdf.js');

const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function readJson(rel) {
  return JSON.parse(readText(rel));
}

function readCoreVersion() {
  const sw = readText('sw.js');
  const match = sw.match(/const CORE_VERSION = '([^']+)';/);
  if (!match) {
    throw new Error('CORE_VERSION non trovata in sw.js');
  }
  return match[1];
}

function main() {
  const coreVersion = readCoreVersion();
  const catalog = readJson('data/catalog.json');
  if (catalog.core.version !== coreVersion) {
    throw new Error(
      'Versione non allineata: sw.js=' + coreVersion + ' catalog.json=' + catalog.core.version
    );
  }
  const storage = readText('js/storage-updater.js');
  if (storage.indexOf("const CORE_VERSION = '" + coreVersion + "';") === -1) {
    throw new Error('CORE_VERSION di js/storage-updater.js non allineata a sw.js');
  }

  const packs = (catalog.packs || []).map(function (entry) {
    const rel = String(entry.file || '').replace(/^\.\//, '');
    return readJson(rel);
  });

  const logoBytes = new Uint8Array(fs.readFileSync(path.join(ROOT, 'icons/logo-guide.jpg')));
  const logoSide = guide.jpegSize(logoBytes);
  const generatedAt = new Date().toISOString();

  const baseOptions = {
    catalog: catalog,
    packs: packs,
    scopeLabel: 'inclusi nel catalogo',
    coreVersion: coreVersion,
    generatedAt: generatedAt,
    images: { logo: { bytes: logoBytes, width: logoSide.width, height: logoSide.height } }
  };

  const outputs = [
    { variant: 'completa', file: 'docs/guida-catena-doro.pdf', title: 'Libretto di istruzioni completo' },
    { variant: 'rapida', file: 'docs/guida-rapida.pdf', title: 'Guida rapida' }
  ];

  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  const meta = {
    schema: 1,
    generatedAt: generatedAt,
    coreVersion: coreVersion,
    ageRating: guide.AGE_LABEL,
    generator: 'tools/build-guide.js + js/guide-pdf.js',
    guides: []
  };

  outputs.forEach(function (output) {
    const result = guide.buildGuidePdf(Object.assign({}, baseOptions, { variant: output.variant }));
    const outPath = path.join(ROOT, output.file);
    fs.writeFileSync(outPath, Buffer.from(result.bytes));
    const sha256 = crypto.createHash('sha256').update(result.bytes).digest('hex');
    meta.guides.push({
      id: output.variant,
      title: output.title,
      file: './' + output.file,
      bytes: result.bytes.length,
      pages: result.pages,
      sha256: sha256,
      coreVersion: coreVersion
    });
    console.log(
      'OK ' + output.file + ': ' + result.pages + ' pagine, ' +
        (result.bytes.length / 1024).toFixed(1) + ' KB'
    );
  });

  fs.writeFileSync(
    path.join(ROOT, 'docs/guida-meta.json'),
    JSON.stringify(meta, null, 2) + '\n'
  );
  console.log('Meta aggiornata: docs/guida-meta.json (Core ' + coreVersion + ')');
}

main();
