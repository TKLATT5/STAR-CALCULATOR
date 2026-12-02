import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const StarMaterials = require('../materials.js');
const root = fileURLToPath(new URL('..', import.meta.url));

assert.ok(StarMaterials.LIST.length >= 20, 'library is thin');
const ids = new Set();
StarMaterials.LIST.forEach((m) => {
  assert.ok(!ids.has(m.id), 'duplicate ' + m.id);
  ids.add(m.id);
  assert.ok(m.presets && m.presets.length, m.id + ' has no thickness');
  m.presets.forEach((p) => assert.ok(p.inches > 0 && p.inches < 1, m.id + ' ' + p.label));
  assert.ok(m.family === 'craft' || m.family === 'metal', m.id);
});
['paper', 'cardstock', 'chipboard', 'matboard', 'corrugated-sw', 'corrugated-dw', 'foamboard', 'coroplast', 'styrene', 'petg', 'acrylic', 'plywood', 'mdf', 'alum-1100', 'alum-5052', 'alum-6061', 'mild-steel', 'stainless', 'copper', 'brass'].forEach((id) => {
  assert.ok(StarMaterials.get(id), 'missing ' + id);
});

const ply = StarMaterials.get('plywood');
const plyWarn = StarMaterials.warnings(ply, { thickness: 0.25, radius: 0, joint: 'bend', foldDeg: 90 });
assert.ok(plyWarn.some((w) => w.action === 'miter'), 'plywood should ask for a miter');
const paper = StarMaterials.get('paper');
const paperOk = StarMaterials.warnings(paper, { thickness: 0.004, radius: 0, joint: 'bend', foldDeg: 90 });
assert.equal(paperOk.filter((w) => w.action === 'miter').length, 0, 'paper was told not to fold');
const steel = StarMaterials.get('mild-steel');
const tight = StarMaterials.warnings(steel, { thickness: 0.03, radius: 0, joint: 'bend', foldDeg: 60 });
assert.ok(tight.some((w) => w.action === 'miter'), 'tight steel radius should warn');
const hint = StarMaterials.warnings(steel, { thickness: 0.03, radius: 0.03, joint: 'miter', foldDeg: 60 });
assert.ok(hint.some((w) => w.action === 'bend'), 'a happy miter should offer a bend');
assert.equal(StarMaterials.warnings(null, {}).length, 0);

function startServer() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (path === '/') path = '/index.html';
      const file = normalize(join(root, path));
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      if (!res.headersSent) { res.writeHead(404); res.end('no'); }
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader'],
});
const page = await browser.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
await page.evaluate(() => window.StarExtras.ready);
assert.equal(errors.length, 0, errors.join('\n'));

const golden = JSON.parse(await readFile(new URL('./golden/default.json', import.meta.url), 'utf8'));
const before = await page.evaluate(() => window.StarExtras.buildDXF());
const sha = (s) => createHash('sha256').update(s).digest('hex');
assert.equal(sha(before), golden.dxf, 'default DXF changed before any material pick');

const flow = await page.evaluate(() => {
  const lib = document.getElementById('materialLib');
  lib.value = 'plywood';
  lib.dispatchEvent(new Event('change'));
  const warned = !document.getElementById('bendWarn').hidden && /miter/i.test(document.getElementById('bendWarn').innerText);
  document.getElementById('useMiter').click();
  const miter = S.joint;
  lib.value = 'paper';
  lib.dispatchEvent(new Event('change'));
  const paperT = S.thickness;
  if (document.getElementById('useBend')) document.getElementById('useBend').click();
  const paperJoint = S.joint;
  S.thickness = 0;
  refresh();
  const zero = S.thickness;
  S.thickness = 5;
  refresh();
  const huge = isFinite(pieceSizesInches().kiteW);
  S.thickness = 0;
  S.points = 12;
  refresh();
  const twelve = pieceSizesInches().kiteW;
  S.points = 3;
  refresh();
  const three = isFinite(pieceSizesInches().kiteW);
  S.thickness = 0.1;
  refresh();
  document.getElementById('u-mm').click();
  const mm = document.getElementById('n-thick').value;
  const inches = S.thickness;
  document.getElementById('u-in').click();
  lib.value = '';
  lib.dispatchEvent(new Event('change'));
  S.thickness = 0;
  S.joint = 'bend';
  S.points = 5;
  S.kFactor = 0.44;
  refresh();
  return { warned, miter, paperT, paperJoint, zero, huge, twelve, three, mm, inches, dxf: window.StarExtras.buildDXF() };
});
assert.equal(flow.warned, true, 'plywood warning missing');
assert.equal(flow.miter, 'miter', 'switch to miter did not apply');
assert.ok(Math.abs(flow.paperT - 0.0038) < 1e-6, 'paper thickness ' + flow.paperT);
assert.equal(flow.paperJoint, 'bend');
assert.equal(flow.zero, 0);
assert.equal(flow.huge, true, 'huge thickness broke the kite');
assert.ok(isFinite(flow.twelve) && flow.twelve > 0, '12-point kite');
assert.equal(flow.three, true, '3-point kite');
assert.ok(Math.abs(Number(flow.mm) - 2.54) < 0.02, 'mm box ' + flow.mm);
assert.ok(Math.abs(flow.inches - 0.1) < 1e-9, 'unit switch changed stored inches ' + flow.inches);
assert.equal(sha(flow.dxf), golden.dxf, 'DXF changed after returning to defaults');
assert.equal(errors.length, 0, errors.join('\n'));

await browser.close();
await new Promise((resolve) => server.close(resolve));
console.log('material library checks passed');
