import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const Shop = require('../shop-export.js');

const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const grown = Shop.offsetPolygon(square, -0.1);
const shrunk = Shop.offsetPolygon(square, 0.1);
const gw = Shop.bounds(grown).w;
const sw = Shop.bounds(shrunk).w;
assert.ok(Math.abs(gw - 1.2) < 1e-6, 'outward offset ' + gw);
assert.ok(Math.abs(sw - 0.8) < 1e-6, 'inward offset ' + sw);

const hole = [{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.25 }, { x: 0.75, y: 0.75 }, { x: 0.25, y: 0.75 }];
const kerfed = Shop.applyKerf({ outline: square, holes: [hole], mountain: [], valley: [], reliefs: [], labels: [] }, 0.1);
assert.ok(Math.abs(Shop.bounds(kerfed.outline).w - 1.1) < 1e-6);
assert.ok(Math.abs(Shop.bounds(kerfed.holes[0]).w - 0.4) < 1e-6);

const relief = Shop.bendReliefs([{ x: 0, y: 0 }, { x: 2, y: 0 }], 0.05);
assert.equal(relief.length, 2);
assert.ok(Shop.bounds(relief[0]).w > 0.04 && Shop.bounds(relief[0]).h > 0.02);

const parts = [0, 1, 2].map((i) => ({
  outline: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
  holes: [], mountain: [], valley: [], reliefs: [], labels: [], name: 'P' + i
}));
const packed = Shop.nest(parts, 12, 12, 0.5, true);
assert.equal(packed.error, '');
assert.equal(packed.sheets.length, 3);
assert.equal(Shop.overlaps(packed.sheets), false);
assert.ok(packed.utilization > 0 && packed.utilization < 1);

const plan = Shop.tiles(20, 10, 8.5, 11, 0.4, 0.85, 0.5);
assert.ok(Shop.covers(plan, 20, 10));
assert.ok(Math.abs((plan.innerW - plan.tiles[0].stepX) - 0.5) < 1e-9);

const dxf = Shop.dxfDocument(Shop.dxfPolyline('CUT', square, true) + Shop.dxfPolyline('CUT_INNER', hole, true), 'mm');
assert.ok(dxf.includes('AC1009'));
assert.ok(dxf.includes('CUT_INNER'));

// Same facts an ezdxf read checks: version, units, closed polylines, layers, size.
function readDxf(text) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1].trim()]);
  let section = '';
  let acad = '';
  let units = '';
  let ent = null;
  const entities = [];
  for (let i = 0; i < pairs.length; i++) {
    const [code, val] = pairs[i];
    if (code === '0' && val === 'SECTION') {
      const next = pairs[i + 1];
      if (next && next[0] === '2') section = next[1];
    } else if (code === '0' && val === 'ENDSEC') section = '';
    if (section === 'HEADER' && code === '9' && val === '$ACADVER') acad = pairs[i + 1][1];
    if (section === 'HEADER' && code === '9' && val === '$INSUNITS') units = pairs[i + 1][1];
    if (section !== 'ENTITIES') continue;
    if (code === '0' && (val === 'POLYLINE' || val === 'SEQEND' || val === 'VERTEX' || val === 'TEXT')) {
      if (val === 'POLYLINE') {
        ent = { type: 'POLYLINE', layer: '', closed: false, verts: [], sawVertex: false };
        entities.push(ent);
      } else if (val === 'VERTEX' && ent) {
        ent.sawVertex = true;
        ent.verts.push({});
      } else if (val === 'SEQEND') ent = null;
    } else if (ent && ent.type === 'POLYLINE') {
      if (code === '8' && !ent.layer) ent.layer = val;
      if (code === '70' && !ent.sawVertex) ent.closed = val === '1';
      if (ent.verts.length && code === '10') ent.verts[ent.verts.length - 1].x = Number(val);
      if (ent.verts.length && code === '20') ent.verts[ent.verts.length - 1].y = Number(val);
    }
  }
  return { acad, units, entities };
}
const parsed = readDxf(dxf);
assert.equal(parsed.acad, 'AC1009');
assert.equal(parsed.units, '4');
const closed = parsed.entities.filter((e) => e.type === 'POLYLINE' && e.closed);
assert.equal(closed.length, 2);
assert.ok(closed.some((e) => e.layer === 'CUT'));
assert.ok(closed.some((e) => e.layer === 'CUT_INNER'));
const cut = closed.find((e) => e.layer === 'CUT');
const xs = cut.verts.map((v) => v.x);
const ys = cut.verts.map((v) => v.y);
assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1) < 1e-6);
assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 1) < 1e-6);

const root = fileURLToPath(new URL('..', import.meta.url));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const norm = (s) => s
  .replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:STABLE)')
  .replace(/\/ID\s*\[\s*<[^>]+>\s*<[^>]+>\s*\]/g, '/ID [ <STABLE> <STABLE> ]');
const server = await new Promise((resolve) => {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const s = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (path === '/') path = '/index.html';
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
      res.end(await readFile(normalize(join(root, path))));
    } catch (err) {
      if (!res.headersSent) { res.writeHead(404); res.end('no'); }
    }
  });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome-stable', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
});
const page = await browser.newPage();
page.setDefaultTimeout(25000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
await page.evaluate(() => window.StarExtras.ready);
assert.equal(errors.filter((e) => !/favicon/i.test(e)).length, 0, errors.join('\n'));
const golden = JSON.parse(await readFile(new URL('./golden/default.json', import.meta.url), 'utf8'));
const before = await page.evaluate(() => {
  let letter = '';
  const Orig = window.jspdf.jsPDF;
  window.jspdf.jsPDF = function (...args) {
    const doc = new Orig(...args);
    doc.save = function (name) { if (String(name).indexOf('star-templates_') === 0) letter = doc.output(); };
    return doc;
  };
  document.getElementById('btnTemplates').click();
  window.jspdf.jsPDF = Orig;
  return { dxf: window.StarExtras.buildDXF(), letter };
});
assert.equal(sha(before.dxf), golden.dxf);
assert.equal(sha(norm(before.letter)), golden.letter);

const sweep = await page.evaluate(() => {
  const bad = [];
  const Orig = window.jspdf.jsPDF;
  let pdf = '';
  window.jspdf.jsPDF = function (...args) {
    const doc = new Orig(...args);
    doc.save = function () { pdf = doc.output(); };
    return doc;
  };
  const prev = download;
  const files = {};
  download = function (name, content) { files[name] = String(content); };
  const cases = [
    { points: 3, thick: 0, lift: 0, join: false },
    { points: 5, thick: 0.125, lift: 0.2, join: true },
    { points: 5, thick: 0.125, lift: 0, join: false },
    { points: 12, thick: 0.05, lift: 0, join: true },
    { points: 24, thick: 0.02, lift: 0, join: false }
  ];
  for (const c of cases) {
    S.points = c.points; S.thickness = c.thick; S.innerLift = Math.min(c.lift, S.height);
    S.materialId = c.thick ? 'corrugated-sw' : '';
    document.getElementById('craftJoinery').checked = c.join;
    document.getElementById('craftScore').checked = c.join;
    document.getElementById('shopStock').value = '24x12';
    document.getElementById('shopKerfOn').checked = false;
    refresh();
    pdf = '';
    document.getElementById('btnShopDxf').click();
    document.getElementById('btnShopSvg').click();
    document.getElementById('btnTile').click();
    const dxf = files['star-shop-' + c.points + 'pt.dxf'] || '';
    const svgText = files['star-shop-' + c.points + 'pt.svg'] || '';
    if (!dxf.includes('CUT') || !dxf.includes('AC1009')) bad.push('dxf ' + JSON.stringify(c));
    if (c.join && !dxf.includes('CUT_INNER')) bad.push('inner ' + JSON.stringify(c));
    if (!dxf.includes('SCORE_MOUNTAIN')) bad.push('score ' + JSON.stringify(c));
    if (!svgText.includes('viewBox') || !svgText.includes('units in')) bad.push('svg ' + JSON.stringify(c));
    if (!pdf.includes('tile')) bad.push('tile ' + JSON.stringify(c) + ' ' + document.getElementById('toast').textContent);
    if (window.StarShop.overlaps(window.StarShopUI.layout().sheets || [])) bad.push('overlap ' + JSON.stringify(c));
  }
  document.getElementById('craftJoinery').checked = false;
  document.getElementById('craftScore').checked = false;
  S.points = 5; S.thickness = 0; S.innerLift = 0; S.materialId = '';
  refresh();
  download = prev;
  window.jspdf.jsPDF = Orig;
  return { bad, dxf: window.StarExtras.buildDXF() };
});
assert.equal(sweep.bad.length, 0, sweep.bad.join('\n'));
assert.equal(sha(sweep.dxf), golden.dxf, 'classic DXF changed');
assert.equal(errors.filter((e) => !/favicon/i.test(e)).length, 0, errors.join('\n'));
await browser.close();
await new Promise((r) => server.close(r));
console.log('shop checks passed');
