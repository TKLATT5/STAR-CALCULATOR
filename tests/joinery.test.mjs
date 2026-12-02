import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const J = require('../joinery.js');

assert.deepEqual(J.supports('cardboard'), ['straight', 'bend', 'barb']);
assert.deepEqual(J.supports('rigid'), ['straight']);
assert.deepEqual(J.supports('metal'), ['straight', 'bend', 'twist']);
assert.equal(J.materialClass('corrugated-sw'), 'cardboard');
assert.equal(J.materialClass('plywood'), 'rigid');
assert.equal(J.materialClass('alum-5052'), 'metal');
assert.equal(J.defaultFit('cardboard'), 'press');
assert.equal(J.defaultFit('rigid'), 'snug');
assert.equal(J.defaultFit('metal'), 'snug');

function checkFit(plan, kerf, clearance) {
  plan.items.forEach((it) => {
    const tab = it.drawnTabSpan - kerf;
    const slot = it.drawnSlotSpan + kerf;
    assert.ok(Math.abs(tab - it.finishedTabSpan) < 1e-9);
    assert.ok(Math.abs(slot - it.finishedSlotSpan) < 1e-9);
    assert.ok(Math.abs(tab + clearance - slot) < 1e-9, 'tab plus clearance must equal the slot');
    assert.ok(Math.abs((it.drawnSlotGap + kerf) - it.finishedSlotGap) < 1e-9);
  });
}

const kerfMm = 0.2 / 25.4;
for (const edge of [0.45, 1.2, 2.4]) {
  for (const kerf of [0, kerfMm]) {
    const plan = J.planSeam({
      edgeLength: edge, thickness: 0.125, clearance: 0.005, kerf: kerf,
      style: 'straight', materialClass: 'cardboard', angleAware: false, count: 0
    });
    assert.ok(plan.count >= 1, 'edge ' + edge);
    checkFit(plan, kerf, 0.005);
    plan.items.forEach((it, i) => {
      if (i) assert.ok(it.centerU > plan.items[i - 1].centerU);
      assert.ok(it.centerU > 0 && it.centerU < 1);
    });
  }
}

const angled = J.planSeam({
  edgeLength: 2, thickness: 0.125, clearance: 0, kerf: 0,
  internalRad: Math.PI / 3, angleAware: true, style: 'straight', materialClass: 'cardboard'
});
const flat = J.planSeam({
  edgeLength: 2, thickness: 0.125, clearance: 0, kerf: 0,
  internalRad: Math.PI / 3, angleAware: false, style: 'straight', materialClass: 'cardboard'
});
assert.ok(Math.abs(flat.items[0].finishedSlotGap - 0.125) < 1e-9);
assert.ok(Math.abs(angled.items[0].finishedSlotGap - (0.125 / Math.sin(Math.PI / 3))) < 1e-6);

const poly = [
  { x: -1.5, y: 0.2 },
  { x: 0, y: 2 },
  { x: 1.5, y: 0.2 },
  { x: 0, y: -0.5 }
];
assert.ok(Math.abs(
  Math.hypot(poly[1].x - poly[0].x, poly[1].y - poly[0].y)
  - Math.hypot(poly[2].x - poly[1].x, poly[2].y - poly[1].y)
) < 1e-9, 'mating edges must be the same length');
const eLen = Math.hypot(poly[2].x - poly[1].x, poly[2].y - poly[1].y);
const seam = J.planSeam({
  edgeLength: eLen, thickness: 0.1, clearance: 0.005, kerf: kerfMm,
  style: 'straight', materialClass: 'cardboard', angleAware: false
});
const Z = poly[1];
seam.items.forEach((it) => {
  const tabAt = {
    x: Z.x + (poly[2].x - Z.x) * it.centerU,
    y: Z.y + (poly[2].y - Z.y) * it.centerU
  };
  const slotAt = {
    x: Z.x + (poly[0].x - Z.x) * it.centerU,
    y: Z.y + (poly[0].y - Z.y) * it.centerU
  };
  const slot = J.slotLoop(poly, 0, it, seam, false);
  const near = {
    x: (slot[0].x + slot[1].x) / 2,
    y: (slot[0].y + slot[1].y) / 2
  };
  const ex = poly[1].x - poly[0].x;
  const ey = poly[1].y - poly[0].y;
  const el = Math.hypot(ex, ey) || 1;
  const along = ((near.x - slotAt.x) * ex + (near.y - slotAt.y) * ey) / el;
  const perp = Math.abs((near.x - slotAt.x) * ey - (near.y - slotAt.y) * ex) / el;
  assert.ok(Math.abs(along) < 0.02, 'slot drifted along the edge ' + along);
  assert.ok(Math.abs(perp - Math.max(seam.thickness * 0.5, 0.04)) < 0.02, 'slot is not inset by the land');
  const tabDist = Math.hypot(tabAt.x - Z.x, tabAt.y - Z.y);
  const slotDist = Math.hypot(slotAt.x - Z.x, slotAt.y - Z.y);
  assert.ok(Math.abs(tabDist - slotDist) < 1e-6, 'tab and slot are not the same distance from Z');
});
const tabbed = J.outlineWithTabs(poly, 1, seam, true);
assert.ok(tabbed.length > poly.length);
const bones = J.reliefs(J.slotLoop(poly, 0, seam.items[0], seam, false), 'dogbone', 0.125);
assert.equal(bones.length, 4);
assert.equal(J.reliefs(J.slotLoop(poly, 0, seam.items[0], seam, false), 'none', 0.125).length, 0);
assert.equal(J.reliefs(J.slotLoop(poly, 0, seam.items[0], seam, false), 'dogbone', 0).length, 0);

for (const n of [3, 5, 12, 24]) {
  const roles = [];
  for (let i = 0; i < n; i++) roles.push(J.seamRole(i, n, 'straight', 'cardboard'));
  assert.equal(roles.filter((r) => r.closing).length, 1);
  assert.equal(roles[n - 1].style, 'bend');
  assert.equal(roles[n - 1].forced, true);
  assert.equal(J.seamRole(n - 1, n, 'straight', 'rigid').flagged, true);
  assert.equal(J.seamRole(n - 1, n, 'straight', 'metal').style, 'bend');
  const text = J.assemblyText(n, roles, (i) => String.fromCharCode(65 + (i % 26)));
  assert.equal(text.filter((s) => /slot A/.test(s)).length, 1);
}
assert.ok(J.planSeam({ edgeLength: 0.35, thickness: 0.02, clearance: 0, kerf: 0, materialClass: 'cardboard', style: 'straight' }).count >= 1);

const root = fileURLToPath(new URL('..', import.meta.url));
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
const sha = (s) => createHash('sha256').update(s).digest('hex');
const norm = (s) => s
  .replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:STABLE)')
  .replace(/\/ID\s*\[\s*<[^>]+>\s*<[^>]+>\s*\]/g, '/ID [ <STABLE> <STABLE> ]');

const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader']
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
  return { dxf: window.StarExtras.buildDXF(), letter: letter, svg: liveSVGString() };
});
assert.equal(sha(before.dxf), golden.dxf, 'DXF changed with joinery off');
assert.equal(sha(norm(before.letter)), golden.letter, 'letter template changed with joinery off');
assert.equal(before.svg.indexOf('tab and slot'), -1);

const sweep = await page.evaluate((kerfMm) => {
  const bad = [];
  function polys(dxf) { return (dxf.match(/POLYLINE/g) || []).length; }
  const basePolys = polys(window.StarExtras.buildDXF());
  const Orig = window.jspdf.jsPDF;
  function grab(id) {
    let out = '';
    window.jspdf.jsPDF = function (...args) {
      const doc = new Orig(...args);
      doc.save = function () { out = doc.output(); };
      return doc;
    };
    document.getElementById(id).click();
    window.jspdf.jsPDF = Orig;
    return out;
  }
  const cases = [
    { points: 5, thick: 0.125, mat: 'corrugated-sw', unit: 'in', kerf: 0 },
    { points: 5, thick: 0.125, mat: 'plywood', unit: 'in', kerf: 0 },
    { points: 5, thick: 0.04, mat: 'alum-5052', unit: 'in', kerf: 0 },
    { points: 5, thick: 0.125, mat: 'corrugated-sw', unit: 'mm', kerf: kerfMm },
    { points: 3, thick: 0.125, mat: 'corrugated-sw', unit: 'in', kerf: 0 },
    { points: 12, thick: 0.08, mat: 'corrugated-sw', unit: 'in', kerf: 0 },
    { points: 24, thick: 0.02, mat: 'cardstock', unit: 'in', kerf: 0 }
  ];
  document.getElementById('craftJoinery').checked = true;
  document.getElementById('craftScore').checked = true;
  for (const c of cases) {
    S.points = c.points;
    S.thickness = c.thick;
    S.innerLift = 0;
    S.materialId = c.mat;
    S.joint = 'bend';
    document.getElementById('u-' + c.unit).click();
    if (c.kerf) document.getElementById('n-kerf').value = String(c.kerf * (UNIT_PER_INCH[c.unit] || 1));
    else document.getElementById('n-kerf').value = '0';
    refresh();
    const dxf = window.StarExtras.buildDXF();
    const svg = liveSVGString();
    const trace = grab('btnTrace');
    const letter = grab('btnTemplates');
    if (!dxf || polys(dxf) <= basePolys) bad.push('dxf ' + JSON.stringify(c));
    if (!svg || svg.indexOf('tab and slot') < 0) bad.push('svg ' + JSON.stringify(c));
    if (!trace || trace.indexOf('slot') < 0) bad.push('trace ' + JSON.stringify(c) + ' ' + document.getElementById('toast').textContent);
    if (!letter || letter.indexOf('slot') < 0) bad.push('letter ' + JSON.stringify(c) + ' ' + document.getElementById('toast').textContent);
    const spec = (pieceSizesInches().joineryPerKite || [])[0];
    if (!spec || !spec.slots.length) bad.push('spec ' + JSON.stringify(c));
  }
  document.getElementById('craftJoinery').checked = false;
  document.getElementById('craftScore').checked = false;
  document.getElementById('u-in').click();
  S.points = 5; S.thickness = 0; S.innerLift = 0; S.materialId = ''; S.joint = 'bend'; S.kFactor = 0.44;
  document.getElementById('paper').value = 'letter';
  refresh();
  return { bad: bad, dxf: window.StarExtras.buildDXF(), svg: liveSVGString() };
}, kerfMm);
assert.equal(sweep.bad.length, 0, sweep.bad.join('\n'));
assert.equal(sha(sweep.dxf), golden.dxf, 'DXF changed after joinery');
assert.equal(sweep.svg.indexOf('tab and slot'), -1);

const letterAfter = await page.evaluate(() => {
  let letter = '';
  const Orig = window.jspdf.jsPDF;
  window.jspdf.jsPDF = function (...args) {
    const doc = new Orig(...args);
    doc.save = function (name) { if (String(name).indexOf('star-templates_') === 0) letter = doc.output(); };
    return doc;
  };
  document.getElementById('btnTemplates').click();
  window.jspdf.jsPDF = Orig;
  return letter;
});
assert.equal(sha(norm(letterAfter)), golden.letter, 'letter template changed after joinery');
assert.equal(errors.filter((e) => !/favicon/i.test(e)).length, 0, errors.join('\n'));
await browser.close();
await new Promise((r) => server.close(r));
console.log('joinery checks passed');
