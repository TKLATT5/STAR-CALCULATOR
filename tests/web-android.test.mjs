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
  '.png': 'image/png',
};

function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path === '/') path = '/index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root)) {
        res.writeHead(403); res.end('no'); return;
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      res.writeHead(404); res.end(String(err.message || err));
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function parsePolylines(dxf) {
  const lines = dxf.split(/\r?\n/);
  const polys = [];
  let cur = null;
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = lines[i].trim();
    const value = lines[i + 1];
    if (code === '0' && value === 'POLYLINE') {
      cur = { layer: '', closed: false, pts: [] };
      polys.push(cur);
    } else if (cur && code === '8' && cur.pts.length === 0 && !cur.layer) {
      cur.layer = value;
    } else if (cur && code === '70' && cur.pts.length === 0) {
      cur.closed = value.trim() === '1';
    } else if (cur && code === '0' && value === 'VERTEX') {
      cur.pts.push({});
    } else if (cur && cur.pts.length && code === '10') {
      cur.pts[cur.pts.length - 1].x = Number(value);
    } else if (cur && cur.pts.length && code === '20') {
      cur.pts[cur.pts.length - 1].y = Number(value);
    } else if (code === '0' && value === 'SEQEND') {
      cur = null;
    }
  }
  return polys;
}

const ANDROID_BOOT = `
  window.__exports = [];
  window.StarNative = {
    isAndroid() { return true; },
    async prepare() {},
    async hideSplash() {},
    async billingSupported() { return true; },
    async getProduct() { return { identifier: 'pro_unlock', priceString: '$3.99', title: 'Star Calculator Pro' }; },
    async purchase() {
      const mode = sessionStorage.getItem('buyMode') || 'pending';
      if (mode === 'owned') {
        return { ok: true, transaction: { productIdentifier: 'pro_unlock', purchaseState: '1', isAcknowledged: true, purchaseToken: 'tok', orderId: 'GPA.1' } };
      }
      if (mode === 'cancel') return { ok: false, code: 'USER_CANCELED', message: 'User canceled' };
      if (mode === 'fail') return { ok: false, code: 'ERROR', message: 'Billing failed' };
      if (mode === 'already') return { ok: false, code: 'ITEM_ALREADY_OWNED', message: 'Item already owned' };
      return { ok: false, code: 'PURCHASE_PENDING', message: 'Purchase is pending' };
    },
    async getPurchases() {
      const mode = sessionStorage.getItem('mockMode') || '';
      if (mode === 'throw') throw new Error('offline');
      if (mode === 'owned') return [{ productIdentifier: 'pro_unlock', purchaseState: '1', isAcknowledged: true, purchaseToken: 'tok', orderId: 'GPA.1' }];
      if (mode === 'pending') return [{ productIdentifier: 'pro_unlock', purchaseState: '0', purchaseToken: 'pend' }];
      return [];
    },
    async restore() { return this.getPurchases(); },
    async ensureAck() {},
    async listen() { return { remove() {} }; },
    async saveAndShare(opts) { window.__exports.push(opts); return { saved: true, shared: true, uri: 'file:///data/star' }; },
  };
`;

async function boot(browser, url, { android = false } = {}) {
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  if (android) await page.evaluateOnNewDocument(new Function(ANDROID_BOOT));
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(url, { waitUntil: 'load' });
  // Don't return the ready promise itself: Puppeteer would treat its resolved value as the condition.
  await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
  await page.evaluate(() => window.StarExtras.ready);
  const startupErrors = errors.filter((e) => !/favicon/i.test(e));
  assert(startupErrors.length === 0, 'page errors: ' + startupErrors.join('\n'));
  return page;
}

async function main() {
  const server = await startServer();
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/index.html`;
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome-stable',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    await testWeb(browser, url);
    await testWebGLFallback(browser, url);
    await testAndroidFree(browser, url);
    console.log('all tests passed');
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function testWeb(browser, url) {
  const page = await boot(browser, url);
  const web = await page.evaluate(() => ({
    android: window.StarExtras.isAndroidApp(),
    pro: window.StarExtras.hasPro(),
    proHidden: document.getElementById('btnPro').hidden,
    svg: !!document.querySelector('#view2d svg'),
    note: document.getElementById('proNote').textContent,
  }));
  assert(web.svg, '2D preview did not draw an SVG');
  const golden = JSON.parse(await readFile(new URL('./golden/default.json', import.meta.url), 'utf8'));
  const fresh = await page.evaluate(() => {
    function grab(id) {
      let out = '';
      const Orig = window.jspdf.jsPDF;
      window.jspdf.jsPDF = function (...args) {
        const doc = new Orig(...args);
        const real = doc.save.bind(doc);
        doc.save = function () {
          out = doc.output();
          return real.apply(this, arguments);
        };
        return doc;
      };
      document.getElementById(id).click();
      window.jspdf.jsPDF = Orig;
      return out;
    }
    return {
      dxf: window.StarExtras.buildDXF(),
      letter: grab('btnTemplates'),
      worksheet: grab('btnWedge'),
      view: document.body.dataset ? undefined : null,
      flat: window.S ? window.S.view : (typeof S !== 'undefined' ? S.view : ''),
    };
  });
  const normPdf = (s) => s
    .replace(/\/CreationDate \(D:[^)]*\)/g, '/CreationDate (D:STABLE)')
    .replace(/\/ID\s*\[\s*<[^>]+>\s*<[^>]+>\s*\]/g, '/ID [ <STABLE> <STABLE> ]');
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  assert(fresh.letter && fresh.worksheet, 'default export did not produce PDF text');
  assert(sha(fresh.dxf) === golden.dxf, 'default DXF changed: ' + sha(fresh.dxf));
  assert(sha(normPdf(fresh.letter)) === golden.letter, 'default letter PDF changed: ' + sha(normPdf(fresh.letter)));
  assert(sha(normPdf(fresh.worksheet)) === golden.worksheet, 'default worksheet PDF changed: ' + sha(normPdf(fresh.worksheet)));
  assert(web.android === false, 'web build was treated as Android');
  assert(web.pro === true, 'web build should keep Pro features unlocked');
  assert(web.proHidden === true, 'web build showed a purchase button');
  assert(/does not take payment|Payments stay in Google Play/i.test(web.note), 'web note missing: ' + web.note);

  await page.click('#tab3d');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#view3d canvas');
    const fallback = document.querySelector('#view3d')?.textContent || '';
    return canvas || /unavailable/i.test(fallback);
  });
  const threeD = await page.evaluate(() => ({
    canvas: !!document.querySelector('#view3d canvas'),
    fallback: /unavailable/i.test(document.querySelector('#view3d').textContent || ''),
  }));
  assert(threeD.canvas && !threeD.fallback, 'WebGL preview did not start and the 2D fallback was not the path under test');

  const dxf = await page.evaluate(() => window.StarExtras.buildDXF());
  const polys = parsePolylines(dxf);
  const cuts = polys.filter((p) => p.layer === 'CUT' && p.closed);
  const folds = polys.filter((p) => p.layer === 'FOLD' && !p.closed);
  assert(dxf.includes('AC1009'), 'DXF is not R12');
  assert(dxf.includes('$INSUNITS\r\n70\r\n1\r\n'), 'inch units missing');
  assert(cuts.length === 10, 'expected 5 kites + 5 braces, got ' + cuts.length);
  assert(folds.length === 5, 'expected 5 fold lines, got ' + folds.length);
  const kite = cuts[0];
  const xs = kite.pts.map((p) => p.x);
  const width = Math.max(...xs) - Math.min(...xs);
  const expectW = await page.evaluate(() => pieceSizesInches().kiteW);
  assert(Math.abs(width - expectW) < 0.02, `kite width ${width} != ${expectW}`);
  assert(folds[0].pts.length === 2, 'fold line should be two vertices');

  await page.select('#paper', 'a3');
  const a3 = await page.evaluate(() => {
    const spec = window.StarExtras.paperSpec('a3');
    const doc = new window.jspdf.jsPDF({ unit: 'in', format: 'a3' });
    return {
      fit: document.getElementById('fitStatus').textContent,
      specW: spec.w,
      pdfW: doc.internal.pageSize.getWidth(),
      pdfH: doc.internal.pageSize.getHeight(),
    };
  });
  assert(/A3/i.test(a3.fit), 'fit status did not follow A3: ' + a3.fit);
  assert(Math.abs(a3.specW - a3.pdfW) < 0.02, 'packer width drifted from jsPDF');
  assert(a3.pdfH > 16 && a3.pdfH < 17, 'A3 height unexpected: ' + a3.pdfH);

  await page.select('#paper', 'letter');
  const saved = await page.evaluate(() => {
    const calls = [];
    const Orig = window.jspdf.jsPDF;
    window.jspdf.jsPDF = function (...args) {
      const doc = new Orig(...args);
      const real = doc.save.bind(doc);
      doc.save = function (name) {
        calls.push({ name, pages: doc.getNumberOfPages(), w: doc.internal.pageSize.getWidth(), raw: doc.output() });
        return real(name);
      };
      return doc;
    };
    document.getElementById('btnTemplates').click();
    window.jspdf.jsPDF = Orig;
    const dxfClicks = [];
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = function (blob) {
      dxfClicks.push(blob);
      return origCreate.call(URL, blob);
    };
    document.getElementById('btnDXF').click();
    URL.createObjectURL = origCreate;
    return {
      pdf: calls[0] && { name: calls[0].name, pages: calls[0].pages, w: calls[0].w, raw: calls[0].raw },
      dxfBytes: dxfClicks.length,
    };
  });
  assert(saved.pdf && saved.pdf.pages >= 1, 'Letter template PDF was not produced');
  assert(Math.abs(saved.pdf.w - 8.5) < 0.02, 'Letter PDF width ' + (saved.pdf && saved.pdf.w));
  assert(/letter/i.test(saved.pdf.name), 'template filename ' + (saved.pdf && saved.pdf.name));
  assert(saved.dxfBytes >= 1, 'DXF download did not start on the web');

  await page.click('#btnAbout');
  const about = await page.evaluate(() => ({
    open: document.getElementById('aboutDialog').classList.contains('open'),
    href: document.getElementById('privacyLink').getAttribute('href'),
    text: document.getElementById('aboutDialog').innerText,
  }));
  assert(about.open, 'about dialog did not open');
  assert(about.href === 'privacy-policy.html', 'privacy link missing');
  assert(/Three\.js r128/.test(about.text) && /jsPDF 2\.5\.1/.test(about.text), 'license notices missing');

  const legacyW = await page.evaluate(() => pieceSizesInches().kiteW);
  for (const id of ['letter', 'a4', 'tabloid', 'a3']) {
    await page.select('#paper', id);
    const raw = await page.evaluate(() => {
      let out = '';
      const Orig = window.jspdf.jsPDF;
      window.jspdf.jsPDF = function (...args) {
        const doc = new Orig(...args);
        doc.save = function () { out = doc.output(); };
        return doc;
      };
      document.getElementById('btnTemplates').click();
      window.jspdf.jsPDF = Orig;
      return out;
    });
    assert(raw.includes('/PrintScaling /None'), id + ' PDF can still be fit-to-page');
    assert(raw.includes('PRINT AT 100%'), id + ' missing actual-size warning');
    const box = raw.match(/\/MediaBox\s*\[\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
    assert(box, id + ' has no media box');
    const spec = await page.evaluate((paper) => window.StarExtras.paperSpec(paper), id);
    near(parseFloat(box[3]) / 72, spec.w, 0.02, id + ' page width');
    near(parseFloat(box[4]) / 72, spec.h, 0.02, id + ' page height');
    assert(hasOneInchRuler(raw), id + ' ruler is not 1 inch (72 pt)');
  }
  await page.select('#paper', 'letter');

  const lifted = await page.evaluate(() => {
    const before = pieceSizesInches().kiteW;
    S.innerLift = 0.35;
    S.thickness = 0.0598;
    S.joint = 'bend';
    refresh();
    const info = window.StarExtras.materialInfo();
    const flatZC = Math.hypot(info.flat.Z.x - info.flat.C.x, info.flat.Z.y - info.flat.C.y);
    const y = allWorldPts()[2].v.y;
    const gap = document.getElementById('r-gap').textContent;
    const mid = pieceSizesInches().kiteW;
    S.innerLift = 0;
    S.thickness = 0;
    refresh();
    return { before, mid, after: pieceSizesInches().kiteW, flatZC, zc: info.a.lengths.ZC, y, gap };
  });
  assert(Math.abs(lifted.before - legacyW) < 1e-9, 'paper-thin kite changed');
  assert(Math.abs(lifted.mid - legacyW) > 1e-3, 'lift did not change the developed kite');
  assert(Math.abs(lifted.after - legacyW) < 1e-6, 'reset did not restore the paper-thin kite');
  assert(Math.abs(lifted.y - 0.35) < 1e-9, 'valley was not lifted');
  assert(Math.abs(lifted.flatZC - lifted.zc) < 1e-8, 'flat ridge does not match the 3D ridge');
  assert(/0\.35/.test(lifted.gap), 'gap readout ' + lifted.gap);

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const phone = await page.evaluate(() => {
    const slider = document.getElementById('outer').getBoundingClientRect();
    const read = document.getElementById('r-so');
    const box = read.parentElement.getBoundingClientRect();
    return {
      h: slider.height,
      w: slider.width,
      read: read.textContent,
      overflow: read.parentElement.scrollWidth - read.parentElement.clientWidth,
      boxW: box.width,
    };
  });
  assert(phone.h >= 40 && phone.w >= 120, 'slider is hard to grab on a phone: ' + JSON.stringify(phone));
  assert(/in|cm|mm/.test(phone.read) && phone.overflow <= 1, 'readout clipped: ' + JSON.stringify(phone));

  const presets = await page.evaluate(() => {
    const kept = [{ id: 1700000000000, s: { points: 7, outer: 3, inner: 1.2, rot: 0, unit: 'in', height: 1.5, fill: '#ffb000', stroke: '#e6edf3' } }];
    localStorage.setItem('starforge.designs', JSON.stringify(kept));
    renderSaved();
    const title = document.querySelector('#saved .pname').textContent;
    document.querySelector('#saved .ren').click();
    const input = document.querySelector('#saved input');
    input.value = 'Shop star';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const stored = JSON.parse(localStorage.getItem('starforge.designs'));
    document.querySelector('#saved .load').click();
    return {
      title,
      name: stored[0] && stored[0].name,
      points: stored[0] && stored[0].s && stored[0].s.points,
      outer: stored[0] && stored[0].s && stored[0].s.outer,
      loaded: S.points,
    };
  });
  assert(/Saved/.test(presets.title), 'old design was not kept: ' + presets.title);
  assert(presets.name === 'Shop star', 'rename dropped the name: ' + presets.name);
  assert(presets.points === 7 && presets.outer === 3, 'rename dropped the saved geometry');
  assert(presets.loaded === 7, 'load did not apply the saved design');
  await page.close();
}

function near(a, b, eps, msg) {
  assert(Math.abs(a - b) <= eps, (msg || '') + ' got ' + a + ' expected ' + b);
}
function hasOneInchRuler(raw) {
  const re = /([0-9.]+)\s+([0-9.]+)\s+m\n([0-9.]+)\s+([0-9.]+)\s+l/g;
  let m;
  while ((m = re.exec(raw))) {
    const dx = Math.abs(parseFloat(m[3]) - parseFloat(m[1]));
    const dy = Math.abs(parseFloat(m[4]) - parseFloat(m[2]));
    if (dy < 0.05 && Math.abs(dx - 72) < 0.08) return true;
  }
  return false;
}

async function testWebGLFallback(browser, url) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (String(type).indexOf('webgl') !== -1) return null;
      return orig.call(this, type, ...args);
    };
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.StarExtras && window.StarExtras.ready));
  await page.evaluate(() => window.StarExtras.ready);
  await page.click('#tab3d');
  await page.waitForFunction(() => document.getElementById('tab2d').classList.contains('on'));
  const text = await page.evaluate(() => document.getElementById('view3d').textContent);
  assert(/3D preview unavailable/i.test(text), 'WebGL failure did not show the 2D fallback: ' + text);
  const still2d = await page.evaluate(() => !!document.querySelector('#view2d svg'));
  assert(still2d, '2D preview was removed when WebGL failed');
  await page.close();
}

async function testAndroidFree(browser, url) {
  const page = await boot(browser, url, { android: true });
  await page.waitForFunction(() => window.__exports);
  const locked = await page.evaluate(() => ({
    pro: window.StarExtras.hasPro(),
    buy: document.getElementById('btnPro').hidden,
    dxf: document.getElementById('btnDXF').textContent,
    note: document.getElementById('proNote').textContent,
  }));
  assert(locked.pro === false, 'free Android tier started unlocked');
  assert(locked.buy === false, 'Unlock Pro was hidden');
  assert(/PRO/.test(locked.dxf), 'DXF was not marked Pro: ' + locked.dxf);
  assert(/Letter templates, score lines, glue tabs, and the ruler sheet are free/.test(locked.note), locked.note);
  assert(/flute direction/.test(locked.note), locked.note);
  const craft = await page.evaluate(() => {
    document.getElementById('craftScore').checked = true;
    let trace = '';
    const Orig = window.jspdf.jsPDF;
    window.jspdf.jsPDF = function (...args) {
      const doc = new Orig(...args);
      doc.save = function () { trace = doc.output(); };
      return doc;
    };
    document.getElementById('btnTrace').click();
    const traceToast = document.getElementById('toast').textContent;
    document.getElementById('btnFlute').click();
    const fluteOpen = document.getElementById('proDialog').classList.contains('open');
    document.getElementById('proClose').click();
    document.getElementById('btnAssembly').click();
    const assemblyOpen = document.getElementById('proDialog').classList.contains('open');
    window.jspdf.jsPDF = Orig;
    return {
      trace: trace.length,
      square: /1\.00 in square/.test(trace),
      traceToast,
      fluteOpen,
      assemblyOpen,
      fluteBadge: document.getElementById('fluteBadge').hidden,
      assemblyBadge: document.getElementById('assemblyBadge').hidden
    };
  });
  assert(craft.square, 'free Android trace template did not draw the scale square: ' + craft.traceToast);
  assert(craft.fluteOpen, 'flute direction did not ask for Pro');
  assert(craft.assemblyOpen, 'assembly guide did not ask for Pro');
  assert(craft.fluteBadge === false && craft.assemblyBadge === false, 'Pro badges hidden');

  await page.select('#paper', 'a4');
  const reverted = await page.evaluate(() => ({
    paper: document.getElementById('paper').value,
    dialog: document.getElementById('proDialog').classList.contains('open'),
  }));
  assert(reverted.paper === 'letter', 'A4 stayed selected without Pro');
  assert(reverted.dialog, 'Pro dialog did not open');

  await page.click('#btnBuy');
  const pending = await page.evaluate(() => ({
    pro: window.StarExtras.hasPro(),
    status: document.getElementById('proStatus').textContent,
  }));
  assert(pending.pro === false, 'pending purchase unlocked Pro');
  assert(/pending/i.test(pending.status), pending.status);

  await page.evaluate(() => sessionStorage.setItem('buyMode', 'cancel'));
  await page.click('#btnBuy');
  const canceled = await page.evaluate(() => window.StarExtras.hasPro());
  assert(canceled === false, 'canceled purchase unlocked Pro');

  await page.evaluate(() => sessionStorage.setItem('buyMode', 'fail'));
  await page.click('#btnBuy');
  const failed = await page.evaluate(() => ({
    pro: window.StarExtras.hasPro(),
    status: document.getElementById('proStatus').textContent,
  }));
  assert(failed.pro === false, 'failed purchase unlocked Pro');
  assert(/could not|failed/i.test(failed.status), failed.status);

  await page.evaluate(() => sessionStorage.setItem('buyMode', 'owned'));
  await page.click('#btnBuy');
  const bought = await page.evaluate(() => window.StarExtras.hasPro());
  assert(bought === true, 'completed purchase did not unlock Pro');
  await page.select('#paper', 'tabloid');
  const tabloid = await page.evaluate(() => document.getElementById('paper').value);
  assert(tabloid === 'tabloid', 'Tabloid stayed locked after purchase');

  await page.evaluate(() => {
    window.__exports.length = 0;
    document.getElementById('btnSVG').click();
    document.getElementById('btnDXF').click();
    document.getElementById('btnTemplates').click();
  });
  await page.waitForFunction(() => window.__exports.length >= 3);
  const files = await page.evaluate(() => window.__exports.map((f) => ({
    filename: f.filename,
    encoding: f.encoding || '',
    head: String(f.data).slice(0, 24),
  })));
  const svg = files.find((f) => f.filename.endsWith('.svg'));
  const dxf = files.find((f) => f.filename.endsWith('.dxf'));
  const pdf = files.find((f) => f.filename.endsWith('.pdf'));
  assert(svg && svg.encoding === 'utf8' && svg.head.includes('<svg'), 'SVG was not shared: ' + JSON.stringify(files));
  assert(dxf && dxf.head.includes('SECTION'), 'DXF was not shared');
  assert(pdf && pdf.head.startsWith('JVBER'), 'PDF was not base64-shared: ' + (pdf && pdf.head));

  await page.evaluate(() => {
    localStorage.setItem('starforge.entitlement', JSON.stringify({
      productId: 'pro_unlock', active: true, purchaseState: '1', purchaseToken: 'cached',
    }));
    sessionStorage.setItem('mockMode', 'throw');
  });
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => window.StarExtras.ready);
  const cached = await page.evaluate(() => window.StarExtras.hasPro());
  assert(cached === true, 'offline launch dropped the cached unlock');

  await page.evaluate(() => sessionStorage.setItem('mockMode', 'none'));
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => window.StarExtras.ready);
  const revoked = await page.evaluate(() => window.StarExtras.hasPro());
  assert(revoked === false, 'a Play query with no purchase left Pro unlocked');

  await page.evaluate(() => sessionStorage.setItem('mockMode', 'owned'));
  await page.click('[data-sheet="export"]');
  await page.click('#btnPro');
  await page.click('#btnRestore');
  const restored = await page.evaluate(() => window.StarExtras.hasPro());
  assert(restored === true, 'restore did not grant an owned purchase');
  await page.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
