import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/') path = '/index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root)) { res.writeHead(403); res.end('no'); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      if (!res.headersSent) { res.writeHead(404); res.end(String(err.message || err)); }
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const CASES = [
  { points: 3, outer: 2, inner: 0.8, height: 1.5, thickness: 0, innerLift: 0 },
  { points: 12, outer: 2, inner: 0.45, height: 1, thickness: 0, innerLift: 0 },
  { points: 24, outer: 1.5, inner: 0.3, height: 0.4, thickness: 0, innerLift: 0 },
  { points: 5, outer: 0.5, inner: 0.1, height: 0, thickness: 0, innerLift: 0 },
  { points: 5, outer: 30, inner: 12, height: 15, thickness: 0, innerLift: 0 },
  { points: 5, outer: 2, inner: 3, height: 1.5, thickness: 0, innerLift: 0 },
  { points: 5, outer: 2, inner: 0.8, height: 1.5, thickness: 0.1, innerLift: 0.4 },
  { points: 5, outer: 2, inner: 0.8, height: 0.2, thickness: 0.05, innerLift: 0.2 },
];

async function main() {
  const server = await startServer();
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
    await page.evaluate(() => window.StarExtras.ready);
    assert(errors.length === 0, 'page errors: ' + errors.join('\n'));

    const ui = await page.evaluate(() => ({
      rot: !!document.getElementById('rot'),
      total: document.getElementById('n-totalH') && document.getElementById('r-span').textContent,
      note: document.getElementById('heightNote').textContent,
      measure: document.getElementById('measureList').innerText,
    }));
    assert(ui.rot === false, 'rotation control is still on the page');
    assert(/in|cm|mm/.test(ui.total), 'tip to tip chip missing: ' + ui.total);
    assert(/Silhouette/.test(ui.note), 'height note missing: ' + ui.note);
    assert(/Tip to tip/.test(ui.measure) && !/NaN/.test(ui.measure), 'measurements unreadable: ' + ui.measure.slice(0, 200));

    const sweep = await page.evaluate((cases) => {
      const bad = [];
      cases.forEach((c) => {
        Object.assign(S, c);
        refresh();
        const text = document.getElementById('measureList').innerText;
        let kite = null;
        let wedgeOk = true;
        try {
          const sz = pieceSizesInches();
          kite = sz.kiteW;
          const w = wedgeGeometry();
          wedgeOk = [w.ZC, w.ZB, w.BC, w.angZ, w.angC].every((n) => isFinite(n));
        } catch (err) {
          bad.push(JSON.stringify(c) + ' threw ' + err.message);
          return;
        }
        if (/NaN|Infinity/.test(text) || !isFinite(kite) || !wedgeOk) {
          bad.push(JSON.stringify(c) + ' kite=' + kite + ' text=' + text.slice(0, 80));
        }
      });
      S.points = 5; S.outer = 2; S.inner = 0.8; S.height = 1.5; S.thickness = 0; S.innerLift = 0; S.rot = 0;
      refresh();
      return bad;
    }, CASES);
    assert(sweep.length === 0, 'edge cases failed:\n' + sweep.join('\n'));

    const thick = await page.evaluate(() => {
      S.thickness = 0.06;
      S.innerLift = 0.35;
      refresh();
      const chip = document.getElementById('r-overall-wrap').hidden
        ? ''
        : document.getElementById('r-overall').textContent;
      const note = document.getElementById('heightNote').textContent;
      S.thickness = 0;
      S.innerLift = 0;
      refresh();
      return { chip, note };
    });
    assert(/in/.test(thick.chip), 'sheet stack chip missing: ' + thick.chip);
    assert(/Valleys/.test(thick.note) && /sheet/i.test(thick.note), thick.note);

    const session = await page.createCDPSession();
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const timing = await page.evaluate(() => {
      const t0 = performance.now();
      for (let i = 0; i < 12; i++) {
        S.outer = 2 + i * 0.05;
        refresh();
      }
      const syncMs = performance.now() - t0;
      const d0 = performance.now();
      drawView();
      const drawMs = performance.now() - d0;
      S.points = 16;
      refresh();
      const d1 = performance.now();
      drawView();
      const heavyMs = performance.now() - d1;
      S.points = 5;
      S.outer = 2;
      refresh();
      return { syncMs, drawMs, heavyMs };
    });
    assert(timing.syncMs < 800, 'slider updates stalled under 4x CPU: ' + JSON.stringify(timing));
    assert(timing.drawMs < 250, 'default draw is too slow: ' + JSON.stringify(timing));
    assert(timing.heavyMs < 500, '16-point draw is too slow: ' + JSON.stringify(timing));

    const golden = JSON.parse(await readFile(new URL('./golden/default.json', import.meta.url), 'utf8'));
    const fresh = await page.evaluate(() => {
      function grab(id) {
        let out = '';
        const Orig = window.jspdf.jsPDF;
        window.jspdf.jsPDF = function (...args) {
          const doc = new Orig(...args);
          const real = doc.save.bind(doc);
          doc.save = function () { out = doc.output(); return real.apply(this, arguments); };
          return doc;
        };
        document.getElementById(id).click();
        window.jspdf.jsPDF = Orig;
        return out;
      }
      return { dxf: window.StarExtras.buildDXF(), letter: grab('btnTemplates'), worksheet: grab('btnWedge') };
    });
    const norm = (s) => s
      .replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:STABLE)')
      .replace(/\/ID\s*\[\s*<[^>]+>\s*<[^>]+>\s*\]/g, '/ID [ <STABLE> <STABLE> ]');
    const sha = (s) => createHash('sha256').update(s).digest('hex');
    assert(sha(fresh.dxf) === golden.dxf, 'DXF changed: ' + sha(fresh.dxf));
    assert(sha(norm(fresh.letter)) === golden.letter, 'letter PDF changed: ' + sha(norm(fresh.letter)));
    assert(sha(norm(fresh.worksheet)) === golden.worksheet, 'worksheet changed: ' + sha(norm(fresh.worksheet)));
    console.log('parity checks passed', JSON.stringify(timing));
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
