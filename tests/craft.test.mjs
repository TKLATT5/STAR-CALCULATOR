import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const StarCraft = require('../craft.js');
const root = fileURLToPath(new URL('..', import.meta.url));

const labels = StarCraft.labelKites(5);
assert.equal(labels.length, 5);
assert.equal(labels[0].tabLetter, 'A');
assert.equal(labels[1].receiveLetter, 'A');
assert.equal(labels[4].tabLetter, 'E');
assert.equal(labels[0].receiveLetter, 'E');
const tabs = new Set(labels.map((k) => k.tabLetter));
assert.equal(tabs.size, 5, 'each seam needs one tab letter');

const poly = [{ x: 0, y: 0 }, { x: 0, y: 2 }, { x: 1, y: 1 }, { x: 2, y: 0 }];
const tab = StarCraft.glueTab(poly, 0, 0.6, 0.45, 15);
assert.equal(tab.length, 4);
const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
const midIn = Math.hypot((poly[0].x + poly[1].x) / 2 - cx, (poly[0].y + poly[1].y) / 2 - cy);
const midTab = Math.hypot((tab[1].x + tab[2].x) / 2 - cx, (tab[1].y + tab[2].y) / 2 - cy);
assert.ok(midTab > midIn + 0.2, 'tab should sit outside the panel');

assert.equal(StarCraft.scoreOffsetInches(0), 0);
assert.equal(StarCraft.scoreOffsetInches(0.01), 0);
assert.ok(Math.abs(StarCraft.scoreOffsetInches(0.125) - 0.0625) < 1e-9);
assert.equal(StarCraft.scoreOffsetInches(0.25), 0.125);
assert.equal(StarCraft.scoreOffsetInches(0.5), 0.2);
const valley = StarCraft.insetSegment(poly, 0, 0.08);
assert.ok(valley && StarCraft.pointInPoly(poly, {
  x: (valley[0].x + valley[1].x) / 2,
  y: (valley[0].y + valley[1].y) / 2
}), 'valley score stays inside the panel');
assert.equal(StarCraft.fluteWarning([
  [{ x: 0, y: 0 }, { x: 1, y: 0 }],
  [{ x: 0, y: 0 }, { x: 1, y: 0.15 }]
]), '');
const shifted = StarCraft.scoreShift([{ x: 0, y: 0 }, { x: 0, y: 2 }], poly, 0.1);
assert.ok(Math.abs(shifted[0].x - 0) > 1e-6 || Math.abs(shifted[0].y - 0) > 1e-6);

const warn = StarCraft.fluteWarning([[{ x: 0, y: 0 }, { x: 1, y: 0 }], [{ x: 0, y: 0 }, { x: 0, y: 1 }]]);
assert.ok(/across the flute/i.test(warn), warn);
assert.equal(StarCraft.fluteWarning([[{ x: 0, y: 0 }, { x: 2, y: 0 }]]), '');

const steps = StarCraft.assemblySteps(5);
assert.equal(steps.filter((s) => /edge A/.test(s)).length, 1);

function startServer() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (path === '/') path = '/index.html';
      const body = await readFile(normalize(join(root, path)));
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      if (!res.headersSent) { res.writeHead(404); res.end('no'); }
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function squareCount(raw) {
  const re = /([0-9.]+)\s+([0-9.]+)\s+m\n([0-9.]+)\s+([0-9.]+)\s+l/g;
  const segs = [];
  let m;
  while ((m = re.exec(raw))) {
    const x1 = parseFloat(m[1]), y1 = parseFloat(m[2]), x2 = parseFloat(m[3]), y2 = parseFloat(m[4]);
    const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
    if (Math.abs(dx - 72) < 0.2 && dy < 0.2) segs.push({ x1, y1, x2, y2, dir: 'h' });
    if (Math.abs(dy - 72) < 0.2 && dx < 0.2) segs.push({ x1, y1, x2, y2, dir: 'v' });
  }
  return segs.filter((s) => s.dir === 'h').length >= 2 && segs.filter((s) => s.dir === 'v').length >= 2;
}

const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader'],
});
const page = await browser.newPage();
page.setDefaultTimeout(25000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
await page.evaluate(() => window.StarExtras.ready);
assert.equal(errors.length, 0, errors.join('\n'));

const golden = JSON.parse(await readFile(new URL('./golden/default.json', import.meta.url), 'utf8'));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const norm = (s) => s
  .replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:STABLE)')
  .replace(/\/ID\s*\[\s*<[^>]+>\s*<[^>]+>\s*\]/g, '/ID [ <STABLE> <STABLE> ]');
function grabExports() {
  return page.evaluate(() => {
    const outs = {};
    const Orig = window.jspdf.jsPDF;
    window.jspdf.jsPDF = function (...args) {
      const doc = new Orig(...args);
      const real = doc.save.bind(doc);
      doc.save = function (name) {
        outs[name || 'pdf'] = doc.output();
        return real.apply(this, arguments);
      };
      return doc;
    };
    document.getElementById('btnTemplates').click();
    document.getElementById('btnWedge').click();
    window.jspdf.jsPDF = Orig;
    const worksheet = Object.keys(outs).find((k) => k.indexOf('star-calculator_') === 0);
    return {
      dxf: window.StarExtras.buildDXF(),
      letter: outs['star-templates_letter.pdf'] || '',
      worksheet: worksheet ? outs[worksheet] : ''
    };
  });
}
const before = await grabExports();
assert.equal(sha(before.dxf), golden.dxf, 'default DXF changed');
assert.equal(sha(norm(before.letter)), golden.letter, 'default letter template changed');
assert.ok(before.worksheet.length > 100, 'worksheet missing');
assert.equal(sha(norm(before.worksheet)), golden.worksheet, 'default worksheet changed');

const sweep = await page.evaluate(() => {
  const bad = [];
  const Orig = window.jspdf.jsPDF;
  function grab(click) {
    let out = '';
    window.jspdf.jsPDF = function (...args) {
      const doc = new Orig(...args);
      doc.save = function () { out = doc.output(); };
      return doc;
    };
    click();
    window.jspdf.jsPDF = Orig;
    return out;
  }
  const cases = [];
  for (const points of [3, 5, 12, 24]) {
    for (const thick of [0, 0.125]) {
      for (const lift of [0, 0.3]) cases.push({ points, thick, lift });
    }
  }
  function clash(list) {
    const hits = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.page != null && b.page != null && a.page !== b.page) continue;
        if (!a.text && !b.text) continue;
        const g = 0.012;
        if (a.x < b.x + b.w + g && a.x + a.w + g > b.x && a.y < b.y + b.h + g && a.y + a.h + g > b.y) {
          hits.push((a.text || 'block') + ' / ' + (b.text || 'block'));
        }
      }
    }
    return hits.slice(0, 4);
  }
  for (const c of cases) {
    S.points = c.points;
    S.thickness = c.thick;
    S.innerLift = Math.min(c.lift, S.height);
    S.materialId = c.thick > 0.1 ? 'corrugated-dw' : (c.thick > 0 ? 'corrugated-sw' : '');
    refresh();
    document.getElementById('craftScore').checked = true;
    document.getElementById('craftTabs').checked = true;
    const raw = grab(() => document.getElementById('btnTrace').click());
    const toast = document.getElementById('toast').textContent;
    if (!raw) {
      if (!/thicker than the panel/.test(toast)) bad.push('empty ' + JSON.stringify(c) + ' ' + toast);
    } else if (!/1\.00 in square/.test(raw) || !/Mountain/.test(raw) || !/Valley/.test(raw) || /NaN/.test(raw)) {
      bad.push('trace ' + JSON.stringify(c));
    } else {
      const hits = clash(window.StarCraft.lastLayout.texts);
      if (hits.length) bad.push('overlap ' + JSON.stringify(c) + ' ' + hits.join('; '));
      if (!raw.includes('K1') || !raw.includes('tab A')) bad.push('labels ' + JSON.stringify(c));
    }
    const hand = grab(() => document.getElementById('btnHand').click());
    const handToast = document.getElementById('toast').textContent;
    if (!hand) {
      if (!/thicker than the panel/.test(handToast)) bad.push('hand empty ' + JSON.stringify(c));
    } else if (!/protractor/.test(hand) || !/compass/.test(hand) || !/valley/.test(hand) || !/mountain/.test(hand)) {
      bad.push('hand ' + JSON.stringify(c));
    }
  }
  S.points = 5; S.thickness = 0.125; S.innerLift = 0; S.materialId = 'corrugated-sw';
  refresh();
  const single = grab(() => document.getElementById('btnTrace').click());
  if (!single || !/shifted/.test(single)) bad.push('single-wall score offset missing');
  S.thickness = 0.25; S.materialId = 'corrugated-dw';
  refresh();
  const dbl = grab(() => document.getElementById('btnTrace').click());
  if (!dbl || !/1\.00 in square/.test(dbl) || !/shifted/.test(dbl)) bad.push('double-wall trace missing');
  const asm = grab(() => document.getElementById('btnAssembly').click());
  if (!asm || !/edge A/.test(asm) || !/K2/.test(asm)) bad.push('assembly');
  for (const paper of ['letter', 'a4', 'tabloid']) {
    document.getElementById('paper').value = paper;
    S.points = 5; S.thickness = 0.012; S.innerLift = 0; S.materialId = 'cardstock';
    refresh();
    const raw = grab(() => document.getElementById('btnTrace').click());
    if (!raw || !/1\.00 in square/.test(raw)) bad.push('paper ' + paper);
  }
  document.getElementById('u-mm').click();
  const rawMm = grab(() => document.getElementById('btnHand').click());
  document.getElementById('u-in').click();
  S.points = 5; S.thickness = 0; S.innerLift = 0; S.materialId = ''; S.joint = 'bend'; S.kFactor = 0.44;
  document.getElementById('craftScore').checked = false;
  document.getElementById('craftTabs').checked = false;
  document.getElementById('paper').value = 'letter';
  refresh();
  return { bad, mm: / mm/.test(rawMm), dxf: window.StarExtras.buildDXF() };
});
assert.equal(sweep.bad.length, 0, sweep.bad.join('\n'));
assert.equal(sweep.mm, true, 'hand sheet ignored millimeters');
assert.equal(sha(sweep.dxf), golden.dxf, 'DXF changed after craft exports');
const after = await grabExports();
assert.equal(sha(after.dxf), golden.dxf, 'DXF changed after a second export');
assert.equal(sha(norm(after.letter)), golden.letter, 'letter template changed after craft exports');
assert.equal(sha(norm(after.worksheet)), golden.worksheet, 'worksheet changed after craft exports');

const squarePdf = await page.evaluate(() => {
  let out = '';
  const Orig = window.jspdf.jsPDF;
  window.jspdf.jsPDF = function (...args) {
    const doc = new Orig(...args);
    doc.save = function () { out = doc.output(); };
    return doc;
  };
  S.points = 5; S.thickness = 0; S.innerLift = 0;
  document.getElementById('craftScore').checked = true;
  document.getElementById('btnTrace').click();
  window.jspdf.jsPDF = Orig;
  return out;
});
assert.ok(squareCount(squarePdf), '1.00 in square is not 72 pt on a side');
assert.equal(errors.length, 0, errors.join('\n'));

await browser.close();
await new Promise((r) => server.close(r));
console.log('craft checks passed');
