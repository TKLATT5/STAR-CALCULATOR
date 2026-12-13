// Star Calculator — Android shell, paper sizes, DXF, and Pro unlock.
// The geometry engine above this file is unchanged. User-facing copy says
// Star Calculator; engine comments still say STAR FORGE.
(function () {
  'use strict';

  const PRODUCT_ID = 'pro_unlock';
  const ENT_KEY = 'starforge.entitlement';
  const PAPER_KEY = 'starforge.paper';
  const PT = 72;
  // Same page sizes jsPDF 2.5.1 uses, in inches, so the packer matches the PDF.
  const PAPERS = {
    letter:  { format: 'letter',  w: 612 / PT,    h: 792 / PT,     label: 'Letter 8.5 × 11', pro: false },
    a4:      { format: 'a4',      w: 595.28 / PT, h: 841.89 / PT,  label: 'A4',              pro: true },
    tabloid: { format: 'tabloid', w: 792 / PT,    h: 1224 / PT,    label: 'Tabloid 11 × 17', pro: true },
    a3:      { format: 'a3',      w: 841.89 / PT, h: 1190.55 / PT, label: 'A3',              pro: true },
  };

  const readyPromise = new Promise((resolve) => { window.__starReady = resolve; });

  function isAndroidApp() {
    if (window.StarNative && typeof window.StarNative.isAndroid === 'function') {
      return !!window.StarNative.isAndroid();
    }
    return !!(window.androidBridge && window.Capacitor &&
      window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  }

  function readEnt() {
    try { return JSON.parse(localStorage.getItem(ENT_KEY) || 'null'); }
    catch (err) { return null; }
  }
  function writeEnt(ent) {
    if (!ent) localStorage.removeItem(ENT_KEY);
    else localStorage.setItem(ENT_KEY, JSON.stringify(ent));
  }
  function hasPro() {
    if (!isAndroidApp()) return true;
    const ent = readEnt();
    return !!(ent && ent.productId === PRODUCT_ID && ent.active === true);
  }
  // Flip a flag to false to move that feature into the free tier.
  // craftBasics false keeps score lines, labels, glue tabs, and the hand
  // sheet free. Flip craftFlute or craftAssembly to false to make those free too.
  const PRO_FEATURES = {
    extraPaper: true, dxf: true, material: true,
    craftBasics: false, craftFlute: true, craftAssembly: true,
    // Straight cardboard tabs are free. Kerf, dogbones, bend/twist locks,
    // and the angle-aware metal fit are Pro. Flip a flag to false to free it.
    joineryBasic: false, joineryKerf: true, joineryRelief: true, joineryLocks: true, joineryAngle: true,
    // Basic DXF and SVG stay on the dxf flag. These shop tools are Pro.
    shopLayers: true, shopKerf: true, shopRelief: true, shopNest: true, shopWide: true
  };
  function featureUnlocked(name) {
    if (!PRO_FEATURES[name]) return true;
    return hasPro();
  }
  function paperSpec(id) { return PAPERS[id] || PAPERS.letter; }

  function materialOn() {
    return (S.thickness || 0) > 1e-9 || (S.innerLift || 0) > 1e-9;
  }
  function effectiveRadius() {
    return S.bendRFollows ? (S.thickness || 0) : (S.bendR || 0);
  }
  function worldPlain() {
    return allWorldPts().map((p) => ({ x: p.v.x, y: p.v.y, z: p.v.z }));
  }
  function materialInfo() {
    if (!window.StarGeo) return null;
    const a = StarGeo.analyze(worldPlain());
    const T = S.thickness || 0;
    const R = effectiveRadius();
    const K = (S.kFactor == null) ? StarGeo.DEFAULT_K : S.kFactor;
    const useBend = S.joint !== 'miter' && T > 1e-9;
    const bent = useBend ? StarGeo.applyBend(a.flat, a.ridge.theta, R, T, K) : null;
    return { a: a, T: T, R: R, K: K, useBend: useBend, bent: bent, flat: bent ? bent.flat : a.flat };
  }
  function ang1(n) { return n.toFixed(1) + '°'; }
  function materialNoteText(info) {
    const m = UNIT_PER_INCH[S.unit], u = S.unit;
    const len = (n) => (n * m).toFixed(2) + ' ' + u;
    const face = 'Marked face = OUTSIDE (away from the wall). ';
    const gap = (S.innerLift || 0) > 0 ? ('Valley gap ' + len(S.innerLift) + '. ') : '';
    if (info.useBend) {
      return face + gap + 'Sheet bend. Ridge ' + ang1(info.a.ridge.thetaDeg)
        + ', valley ' + ang1(info.a.valley.thetaDeg)
        + ', K=' + info.K.toFixed(2) + ', inside R=' + len(info.R) + ', t=' + len(info.T)
        + '. Outside mold lines, bend deduction applied. Print at 100%.';
    }
    if ((S.thickness || 0) > 0) {
      return face + gap + 'Miter. Ridge bevel ' + ang1(info.a.ridge.bevelDeg)
        + ', valley bevel ' + ang1(info.a.valley.bevelDeg)
        + ', face-to-wall ' + ang1(info.a.wallDeg) + ', t=' + len(info.T)
        + '. Outside outline is the designed surface. Print at 100%.';
    }
    return face + gap + 'Each point is two triangles on the ridge. Ridge bend '
      + ang1(info.a.ridge.thetaDeg) + ', valley bend ' + ang1(info.a.valley.thetaDeg) + '.';
  }
  function materialFooter() {
    if (!materialOn()) return '';
    const info = materialInfo();
    return info ? materialNoteText(info) : '';
  }
  window.materialFooter = materialFooter;

  // Zero thickness and zero lift keep the original kite net. Anything else
  // uses the true two-triangle development so the outside surface matches.
  const _wedgeGeometry = wedgeGeometry;
  function flatAngle(P, A, B) {
    const v1 = { x: A.x - P.x, y: A.y - P.y }, v2 = { x: B.x - P.x, y: B.y - P.y };
    const d = v1.x * v2.x + v1.y * v2.y;
    const l1 = Math.hypot(v1.x, v1.y), l2 = Math.hypot(v2.x, v2.y);
    return Math.acos(Math.max(-1, Math.min(1, d / (l1 * l2)))) * 180 / Math.PI;
  }
  wedgeGeometry = function () {
    const w = _wedgeGeometry();
    if (!materialOn()) return w;
    const info = materialInfo();
    if (!info) return w;
    const f = info.flat;
    w.flat = {
      Z: f.Z, B: f.B, C: f.C, D: f.D,
      angZ: flatAngle(f.Z, f.B, f.D),
      angC: flatAngle(f.C, f.B, f.D),
      angBflat: flatAngle(f.B, f.Z, f.C),
      angDflat: flatAngle(f.D, f.Z, f.C),
    };
    return w;
  };

  function outlinePoint(p, f) {
    const minX = Math.min(f.B.x, f.D.x);
    const maxY = Math.max(f.Z.y, f.B.y, f.D.y, f.C.y);
    return { x: p.x - minX, y: maxY - p.y };
  }
  const _pieceSizesInches = pieceSizesInches;
  pieceSizesInches = function () {
    const sz = _pieceSizesInches();
    if (!materialOn() || !window.StarGeo) return sz;
    const info = materialInfo();
    if (!info) return sz;
    const o = sz.kiteOutline;
    if (o && o.length === 4) {
      const valley = info.useBend ? ('bend ' + ang1(info.a.valley.thetaDeg)) : ('bevel ' + ang1(info.a.valley.bevelDeg));
      const ridge = info.useBend ? ('bend ' + ang1(info.a.ridge.thetaDeg)) : ('bevel ' + ang1(info.a.ridge.bevelDeg));
      const wall = 'wall ' + ang1(info.a.wallDeg);
      sz.kiteLabels = [
        { p: o[0], q: o[1], text: valley },
        { p: o[1], q: o[2], text: valley },
        { p: o[2], q: o[3], text: wall },
        { p: o[3], q: o[0], text: wall },
      ];
      if (sz.kiteFold) sz.kiteLabels.push({ p: sz.kiteFold[0], q: sz.kiteFold[1], text: ridge });
    }
    if (info.useBend && info.bent && info.bent.zone > 1e-6) {
      const f = info.flat;
      const z = info.bent.zone;
      sz.extraFolds = [
        [outlinePoint({ x: -z, y: f.C.y }, f), outlinePoint({ x: -z, y: f.Z.y }, f)],
        [outlinePoint({ x: z, y: f.C.y }, f), outlinePoint({ x: z, y: f.Z.y }, f)],
      ];
    }
    if ((S.thickness || 0) > 1e-9) {
      const inset = StarGeo.insideInset(info.a.ridge.theta, S.thickness);
      const h = sz.braceH - inset;
      if (h > 0.02) {
        sz.braceH = h;
        sz.braceOutline = [{ x: 0, y: h }, { x: sz.braceW / 2, y: 0 }, { x: sz.braceW, y: h }];
      }
    }
    sz.materialNote = materialNoteText(info);
    return sz;
  };
  const _pieceListInches = pieceListInches;
  pieceListInches = function (sz) {
    const list = _pieceListInches(sz);
    list.forEach((it) => {
      if (it.kind !== 'kite') return;
      if (sz.kiteLabels) it.labels = sz.kiteLabels;
      if (sz.extraFolds) it.extraFolds = sz.extraFolds;
    });
    return list;
  };

  function usableFromDims(pw, ph) {
    const ox = TPL.margin;
    const oy = TPL.margin + TPL.header;
    return { w: pw - 2 * TPL.margin, h: ph - TPL.margin - oy, ox, oy, pw, ph };
  }

  // Replaces the letter/a4-only helper. fitReport and the template packer call this.
  usableSheet = function (paper) {
    const spec = paperSpec(paper);
    const u = usableFromDims(spec.w, spec.h);
    u.format = spec.format;
    u.label = spec.label;
    return u;
  };

  function selectedPaper() {
    const el = $('paper');
    const id = el && PAPERS[el.value] ? el.value : 'letter';
    if (PAPERS[id].pro && !featureUnlocked('extraPaper')) return 'letter';
    return id;
  }

  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function nativeLikely() {
    return isAndroidApp();
  }

  let bridgeLoading = null;
  function ensureNative() {
    if (window.StarNative && window.StarNative.saveAndShare) return Promise.resolve(window.StarNative);
    if (!nativeLikely()) return Promise.resolve(null);
    if (bridgeLoading) return bridgeLoading;
    bridgeLoading = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'native-bridge.js';
      s.onload = () => resolve(window.StarNative || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return bridgeLoading;
  }

  async function deliverFile(name, data, mime) {
    if (nativeLikely()) {
      const native = await ensureNative();
      if (!native || !native.saveAndShare) {
        toast('Could not open the share sheet');
        return;
      }
      const payload = typeof data === 'string'
        ? { filename: name, data: data, encoding: 'utf8' }
        : { filename: name, data: bytesToBase64(data) };
      try {
        const result = await native.saveAndShare(payload);
        if (result && result.shared) toast('Choose where to save ' + name);
        else if (result && result.canceled) toast('Saved in the app — share canceled');
        else if (result && result.saved) toast('Saved in the app');
        else toast('Could not save the file');
      } catch (err) {
        console.error(err);
        toast('Could not save the file');
      }
      return;
    }
    const blob = new Blob([data], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // The worksheet calls doc.save(). On Android that anchor download never
  // reaches the user, so hand the bytes to the share sheet instead.
  function installPdfHook() {
    // jsPDF copies save onto each document; patching the prototype does not see it.
    if (!nativeLikely() || !window.jspdf || window.jspdf.__starHooked) return;
    const Orig = window.jspdf.jsPDF;
    function Wrapped(...args) {
      const doc = new Orig(...args);
      doc.save = function (filename) {
        const name = filename || 'star-calculator.pdf';
        const bytes = new Uint8Array(doc.output('arraybuffer'));
        return deliverFile(name, bytes, 'application/pdf');
      };
      return doc;
    }
    window.jspdf.jsPDF = Wrapped;
    window.jspdf.__starHooked = true;
  }

  download = function (name, content, type) {
    deliverFile(name, content, type);
    return;
  };

  $('btnPNG').onclick = () => {
    const svg = liveSVGString();
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = img.width * 2;
      cv.height = img.height * 2;
      const ctx = cv.getContext('2d');
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const finish = (bytes) => {
        deliverFile('star_' + S.points + 'pt.png', bytes, 'image/png');
        if (!nativeLikely()) toast('PNG exported');
      };
      if (cv.toBlob) {
        cv.toBlob((blob) => {
          if (!blob) { toast('PNG export failed'); return; }
          blob.arrayBuffer().then((buf) => finish(new Uint8Array(buf))).catch(() => toast('PNG export failed'));
        }, 'image/png');
      } else {
        try {
          const b64 = cv.toDataURL('image/png').split(',')[1];
          const raw = atob(b64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          finish(bytes);
        } catch (err) {
          toast('PNG export failed');
        }
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('PNG export failed'); };
    img.src = url;
  };

  function setProStatus(msg) {
    const el = $('proStatus');
    if (el) el.textContent = msg || '';
  }

  function refreshProUI() {
    const android = isAndroidApp();
    const pro = hasPro();
    const note = $('proNote');
    const buy = $('btnPro');
    const dxf = $('btnDXF');
    if (buy) buy.hidden = !(android && !pro);
    if (dxf) {
      dxf.textContent = !featureUnlocked('dxf')
        ? '↓  EXPORT DXF · PRO'
        : '↓  EXPORT DXF (CNC / LASER)';
    }
    const sel = $('paper');
    if (sel) {
      Array.prototype.forEach.call(sel.options, (opt) => {
        const spec = PAPERS[opt.value];
        if (!spec) return;
        opt.textContent = spec.label + (spec.pro && !featureUnlocked('extraPaper') ? ' · Pro' : '');
      });
      if (PAPERS[sel.value] && PAPERS[sel.value].pro && !featureUnlocked('extraPaper')) sel.value = 'letter';
    }
    if (note) {
      if (!android) {
        note.textContent = 'This web version includes every paper size, DXF, sheet thickness, lifted valleys, and the cardboard tools. The Android app unlocks the Pro items with a one-time purchase. Payments stay in Google Play, not on this page.';
      } else if (pro) {
        note.textContent = 'Pro is unlocked on this device.';
      } else {
        note.textContent = 'Letter templates, score lines, glue tabs, and the ruler sheet are free. Straight cardboard tab-and-slot is free too. A4, Tabloid, A3, DXF, thickness, lifted valleys, flute direction, and the assembly guide unlock with Pro. Kerf, dogbones, bend or twist locks, layered shop files, nesting, and tiled printing unlock with Pro.';
      }
    }
  }

  function openPro(reason) {
    if (!isAndroidApp()) return;
    const d = $('proDialog');
    if (!d) return;
    const why = $('proReason');
    if (why) why.textContent = reason || 'Pro adds larger paper and a DXF file for the shop.';
    d.hidden = false;
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
    const close = $('proClose');
    if (close) close.focus();
    loadPrice();
  }
  function closePro() {
    const d = $('proDialog');
    if (!d) return;
    d.classList.remove('open');
    d.hidden = true;
    d.setAttribute('aria-hidden', 'true');
  }
  function openAbout() {
    const d = $('aboutDialog');
    if (!d) return;
    d.hidden = false;
    d.classList.add('open');
    d.setAttribute('aria-hidden', 'false');
    const close = $('aboutClose');
    if (close) close.focus();
  }
  function closeAbout() {
    const d = $('aboutDialog');
    if (!d) return;
    d.classList.remove('open');
    d.hidden = true;
    d.setAttribute('aria-hidden', 'true');
  }

  async function loadPrice() {
    const el = $('proPrice');
    if (!el || !isAndroidApp()) return;
    const native = await ensureNative();
    if (!native || !native.getProduct) {
      el.textContent = 'One-time purchase through Google Play.';
      return;
    }
    try {
      const product = await native.getProduct();
      if (product && product.priceString) {
        el.textContent = 'One-time unlock · ' + product.priceString + ' (charged by Google Play).';
      } else {
        el.textContent = 'One-time unlock. Create the in-app product pro_unlock in Play Console and activate it to show the price.';
      }
    } catch (err) {
      el.textContent = 'Could not load the price from Google Play. You can still try the purchase.';
    }
  }

  function txOwned(tx) {
    return !!(tx && tx.productIdentifier === PRODUCT_ID && String(tx.purchaseState) === '1');
  }
  function txPending(tx) {
    return !!(tx && tx.productIdentifier === PRODUCT_ID && String(tx.purchaseState) === '0');
  }
  function grantFromTx(tx) {
    writeEnt({
      productId: PRODUCT_ID,
      active: true,
      purchaseToken: tx.purchaseToken || '',
      orderId: tx.orderId || '',
      purchaseState: '1',
      acknowledged: tx.isAcknowledged !== false,
      cachedAt: new Date().toISOString(),
    });
  }
  function applyServerPurchases(purchases) {
    const list = purchases || [];
    const owned = list.find(txOwned);
    const pending = list.find(txPending);
    if (owned) {
      grantFromTx(owned);
      if (owned.isAcknowledged === false && window.StarNative && window.StarNative.ensureAck) {
        window.StarNative.ensureAck(owned).catch(() => {});
      }
      return 'active';
    }
    if (pending) return 'pending';
    writeEnt(null);
    return 'none';
  }

  async function refreshEntitlement() {
    if (!isAndroidApp()) {
      refreshProUI();
      return;
    }
    refreshProUI();
    const native = await ensureNative();
    if (!native || !native.getPurchases) return;
    try {
      if (native.prepare) await native.prepare();
      const purchases = await native.getPurchases();
      const status = applyServerPurchases(purchases);
      if (status === 'pending') {
        setProStatus('Purchase pending. Pro unlocks when Google Play confirms the payment.');
      } else {
        setProStatus('');
      }
    } catch (err) {
      if (hasPro()) setProStatus('Offline — using the unlock saved on this device.');
    }
    refreshProUI();
    try {
      if (native.listen) {
        await native.listen((tx) => {
          if (!tx || tx.productIdentifier !== PRODUCT_ID) return;
          if (String(tx.purchaseState) === '1') {
            grantFromTx(tx);
            toast('Pro unlocked');
            closePro();
          } else if (String(tx.purchaseState) === '0') {
            setProStatus('Purchase pending. Pro unlocks when Google Play confirms the payment.');
          }
          refreshProUI();
          try { updateFitStatus(); } catch (e) {}
        });
      }
    } catch (err) {}
    if (native.hideSplash) native.hideSplash();
  }

  async function buyPro() {
    if (!isAndroidApp()) return;
    const btn = $('btnBuy');
    if (btn) btn.disabled = true;
    try {
      const native = await ensureNative();
      if (!native || !native.purchase) {
        toast('Billing is not available in this build');
        return;
      }
      let supported = true;
      try { supported = await native.billingSupported(); } catch (err) { supported = false; }
      if (!supported) {
        toast('Google Play Billing is not available on this device');
        return;
      }
      const result = await native.purchase();
      if (result && result.ok && txOwned(result.transaction)) {
        grantFromTx(result.transaction);
        toast('Pro unlocked');
        closePro();
      } else if (result && result.ok && txPending(result.transaction)) {
        setProStatus('Purchase pending. Pro unlocks when Google Play confirms the payment.');
        toast('Purchase pending');
      } else {
        const code = result && result.code ? String(result.code) : '';
        const message = result && result.message ? String(result.message) : '';
        if (code === 'USER_CANCELED' || /cancel/i.test(message)) {
          toast('Purchase canceled');
        } else if (code === 'PURCHASE_PENDING' || /pending/i.test(message)) {
          setProStatus('Purchase pending. Pro unlocks when Google Play confirms the payment.');
          toast('Purchase pending');
        } else if (code === 'ITEM_ALREADY_OWNED' || /already owned/i.test(message)) {
          await restorePro();
          return;
        } else if (code === 'ITEM_UNAVAILABLE' || code === 'PRODUCT_NOT_FOUND') {
          setProStatus('pro_unlock is not available yet. Create and activate that product in Play Console.');
          toast('Product is not available');
        } else {
          setProStatus(message || 'Purchase could not be completed.');
          toast('Purchase failed');
        }
      }
    } finally {
      if (btn) btn.disabled = false;
      refreshProUI();
      try { updateFitStatus(); } catch (err) {}
    }
  }

  async function restorePro() {
    if (!isAndroidApp()) {
      toast('Purchases are handled in the Android app');
      return;
    }
    const native = await ensureNative();
    if (!native) { toast('Billing is not available in this build'); return; }
    try {
      let purchases;
      if (native.restore) purchases = await native.restore();
      if (!purchases && native.getPurchases) purchases = await native.getPurchases();
      const status = applyServerPurchases(purchases || []);
      if (status === 'active') { toast('Pro restored'); closePro(); setProStatus(''); }
      else if (status === 'pending') {
        setProStatus('Purchase pending. Pro unlocks when Google Play confirms the payment.');
        toast('Purchase is still pending');
      } else {
        toast('No Pro purchase on this Google account');
        setProStatus('');
      }
    } catch (err) {
      toast("Couldn't reach Google Play. Saved unlock unchanged.");
    }
    refreshProUI();
    try { updateFitStatus(); } catch (err) {}
  }

  updateFitStatus = function () {
    const el = $('fitStatus');
    const rec = $('fitRec');
    if (!el) return;
    let sz;
    try { sz = pieceSizesInches(); }
    catch (err) { el.className = 'fit-status'; el.textContent = '—'; return; }
    const paperId = selectedPaper();
    const spec = paperSpec(paperId);
    if (!isFinite(sz.kiteW) || sz.kiteW <= 0.01 || !isFinite(sz.kiteH)) {
      el.className = 'fit-status';
      el.textContent = 'Adjust the star to preview template fit.';
      if (rec) rec.style.display = 'none';
      return;
    }
    const rep = fitReport(paperId, sz);
    const total = sz.n * 2;
    const paperName = spec.label;
    if (rep.oversize) {
      el.className = 'fit-status warn';
      el.innerHTML = 'A piece is too long for <b>' + paperName + '</b> even on the diagonal. Use Resize, or choose a larger sheet.';
    } else if (rep.sheets === 1) {
      el.className = 'fit-status ok';
      el.innerHTML = 'All ' + total + ' pieces (' + sz.n + ' kites + ' + sz.n + ' braces) print 1:1 on <b>one ' + paperName + '</b> page.';
    } else {
      el.className = 'fit-status ok';
      el.innerHTML = 'Prints 1:1 across <b>' + rep.sheets + '</b> ' + paperName + ' pages (' + sz.n + ' kites + ' + sz.n + ' braces)'
        + (rep.diagonalUsed ? '. Long pieces are placed <b>diagonally</b>.' : '.');
    }
    if (rec) {
      if (rep.oversize) {
        const k = maxPrintableScale(paperId);
        if (k) {
          rec.style.display = '';
          rec.innerHTML = 'Largest ' + paperName + ' star: outer R ≈ <b>' + fmtIn(S.outer * k)
            + '</b> <button class="mini" id="applyFit" type="button">Resize</button>';
          $('applyFit').onclick = () => applyScale(k);
        } else rec.style.display = 'none';
      } else rec.style.display = 'none';
    }
  };

  $('paper').addEventListener('change', () => {
    const id = $('paper').value;
    if (PAPERS[id] && PAPERS[id].pro && !featureUnlocked('extraPaper')) {
      $('paper').value = localStorage.getItem(PAPER_KEY) && !PAPERS[localStorage.getItem(PAPER_KEY)].pro
        ? localStorage.getItem(PAPER_KEY)
        : 'letter';
      if (PAPERS[$('paper').value] && PAPERS[$('paper').value].pro) $('paper').value = 'letter';
      openPro(PAPERS[id].label + ' paper is part of Star Calculator Pro.');
      refreshProUI();
    } else {
      localStorage.setItem(PAPER_KEY, id);
    }
    try { updateFitStatus(); } catch (err) {}
  });

  $('btnTemplates').onclick = () => {
    const paperId = selectedPaper();
    const spec = paperSpec(paperId);
    if ($('paper') && $('paper').value !== paperId) {
      openPro(paperSpec($('paper').value).label + ' paper is part of Star Calculator Pro.');
      return;
    }
    const sz = pieceSizesInches();
    if (!isFinite(sz.kiteW) || sz.kiteW <= 0.01) { toast('Adjust the star first'); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: spec.format });
    // Ask the viewer not to "fit to page". Coordinates below are real inches.
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const u = usableFromDims(pageW, pageH);
    const packed = packPieces(pieceListInches(sz), u.w, u.h, TPL.gutter);
    if (packed.oversize) { toast('A piece exceeds the page diagonal — use Resize first'); return; }
    const name = ($('projectName').value || 'Untitled Star').trim();
    const M = TPL.margin;
    packed.pages.forEach((page, pi) => {
      if (pi > 0) doc.addPage();
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(0);
      doc.text('STAR CALCULATOR — 1:1 CUT TEMPLATE', M, 0.4);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(80);
      doc.text(name + '  ·  ' + S.points + '-point  ·  outer ' + fmtIn(S.outer)
        + '  ·  ' + spec.label + '  ·  page ' + (pi + 1) + ' of ' + packed.pages.length, M, 0.58);
      doc.setTextColor(150, 40, 40); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      doc.text('PRINT AT 100% / ACTUAL SIZE — check the 1 in ruler below before cutting.', M, 0.74);
      doc.setTextColor(0);
      const rulY = 0.92, rulX = M;
      doc.setLineWidth(0.012); doc.setDrawColor(0);
      doc.line(rulX, rulY, rulX + 1, rulY);
      for (let t = 0; t <= 4; t++) { const x = rulX + t * 0.25; doc.line(x, rulY - 0.05, x, rulY + 0.05); }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(90);
    doc.text('1 inch (measure with a ruler)', rulX + 1.12, rulY + 0.03);
    doc.setTextColor(0);
    if (sz.materialNote) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(20, 40, 80);
      const lines = doc.splitTextToSize(sz.materialNote, u.pw - 2 * M);
      doc.text(lines.slice(0, 2), M, 1.06);
      doc.setTextColor(0);
    }
      page.placed.forEach((pc) => drawTemplatePiece(doc, pc, u.ox, u.oy));
      doc.setDrawColor(120); doc.setLineWidth(0.008);
      [[u.ox, u.oy], [u.ox + u.w, u.oy], [u.ox, u.oy + u.h], [u.ox + u.w, u.oy + u.h]].forEach((c) => {
        doc.line(c[0] - 0.1, c[1], c[0] + 0.1, c[1]);
        doc.line(c[0], c[1] - 0.1, c[0], c[1] + 0.1);
      });
    });
    const filename = 'star-templates_' + spec.format + '.pdf';
    installPdfHook();
    if (nativeLikely()) {
      doc.save(filename);
    } else {
      try {
        doc.save(filename);
        toast('1:1 templates: ' + packed.pages.length + ' page' + (packed.pages.length > 1 ? 's' : ''));
      } catch (err) {
        try {
          window.open(doc.output('bloburl'), '_blank');
          toast('Opened in a new tab');
        } catch (err2) {
          toast('Download blocked');
        }
      }
    }
  };

  function dxfPair(code, value) {
    return String(code) + '\r\n' + value + '\r\n';
  }
  function dxfNum(n) {
    // File formatting only. The geometry is not refit or re-rounded before this.
    if (!isFinite(n)) return '0.000000';
    return Number(n).toFixed(6);
  }
  function dxfPolyline(layer, pts, closed) {
    let s = dxfPair(0, 'POLYLINE') + dxfPair(8, layer) + dxfPair(66, '1') + dxfPair(70, closed ? '1' : '0');
    pts.forEach((p) => {
      s += dxfPair(0, 'VERTEX') + dxfPair(8, layer) + dxfPair(10, dxfNum(p.x)) + dxfPair(20, dxfNum(p.y)) + dxfPair(30, '0.0000');
    });
    s += dxfPair(0, 'SEQEND');
    return s;
  }
  function yup(pts) { return pts.map((p) => ({ x: p.x, y: -p.y })); }
  function boundsOf(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }
  function shift(pts, ox, oy) { return pts.map((p) => ({ x: p.x + ox, y: p.y + oy })); }

  function buildDXF() {
    const sz = pieceSizesInches();
    if (!isFinite(sz.kiteW) || sz.kiteW <= 0.01 || !sz.kiteOutline || sz.kiteOutline.length < 3) return null;
    const unit = S.unit;
    const scale = UNIT_PER_INCH[unit] || 1;
    const ins = unit === 'mm' ? 4 : unit === 'cm' ? 5 : 1;
    const metric = unit === 'mm' || unit === 'cm' ? 1 : 0;
    const gap = 0.35;
    const kiteUp = yup(sz.kiteOutline);
    const foldUp = sz.kiteFold ? yup(sz.kiteFold) : null;
    const kb = boundsOf(foldUp ? kiteUp.concat(foldUp) : kiteUp);
    const kiteN = kiteUp.map((p) => ({ x: p.x - kb.minX, y: p.y - kb.minY }));
    const foldN = foldUp ? foldUp.map((p) => ({ x: p.x - kb.minX, y: p.y - kb.minY })) : null;
    const braceUp = yup(sz.braceOutline);
    const bb = boundsOf(braceUp);
    const braceN = braceUp.map((p) => ({ x: p.x - bb.minX, y: p.y - bb.minY }));
    const sc = (pts) => pts.map((p) => ({ x: p.x * scale, y: p.y * scale }));
    const gapU = gap * scale;
    const kiteW = kb.w * scale;
    const kiteH = kb.h * scale;
    const braceW = bb.w * scale;
    const braceTop = kiteH + gapU;

    let ents = dxfPair(999,
      'Star Calculator. Units: ' + unit + '. True size, not scaled to a sheet. Layer CUT = through-cut. Layer FOLD = score or crease only. '
      + 'Cut ' + sz.n + ' kite panels and ' + sz.n + ' braces.'
      + (sz.materialNote ? ' ' + sz.materialNote : ''));
    const extras = (sz.extraFolds || []).map((seg) => seg.map((p) => {
      const up = { x: p.x, y: -p.y };
      return { x: up.x - kb.minX, y: up.y - kb.minY };
    }));
    let braceDrop = braceTop;
    if (sz.joineryPerKite) {
      const ups = sz.joineryPerKite.map((spec) => yup(spec.outline));
      const bbs = ups.map(boundsOf);
      const maxW = Math.max.apply(null, bbs.map((b) => b.w));
      const maxH = Math.max.apply(null, bbs.map((b) => b.h));
      braceDrop = maxH * scale + gapU;
      for (let i = 0; i < sz.n; i++) {
        const ox = i * (maxW * scale + gapU);
        const bb = bbs[i];
        const put = (pts) => yup(pts).map((p) => ({ x: (p.x - bb.minX) * scale + ox, y: (p.y - bb.minY) * scale }));
        ents += dxfPolyline('CUT', put(sz.joineryPerKite[i].outline), true);
        (sz.joineryPerKite[i].slots || []).forEach((loop) => { ents += dxfPolyline('CUT', put(loop), true); });
        if (sz.kiteFold) ents += dxfPolyline('FOLD', put(sz.kiteFold), false);
        (sz.joineryPerKite[i].folds || []).forEach((seg) => { ents += dxfPolyline('FOLD', put(seg), false); });
      }
    } else {
      for (let i = 0; i < sz.n; i++) {
        const ox = i * (kiteW + gapU);
        ents += dxfPolyline('CUT', sc(shift(kiteN, 0, 0)).map((p) => ({ x: p.x + ox, y: p.y })), true);
        if (foldN) ents += dxfPolyline('FOLD', sc(shift(foldN, 0, 0)).map((p) => ({ x: p.x + ox, y: p.y })), false);
        extras.forEach((seg) => {
          ents += dxfPolyline('FOLD', sc(seg).map((p) => ({ x: p.x + ox, y: p.y })), false);
        });
      }
    }
    for (let i = 0; i < sz.n; i++) {
      const ox = i * (braceW + gapU);
      ents += dxfPolyline('CUT', sc(braceN).map((p) => ({ x: p.x + ox, y: p.y + braceDrop })), true);
    }

    let dxf = '';
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER');
    dxf += dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1009');
    dxf += dxfPair(9, '$INSUNITS') + dxfPair(70, String(ins));
    dxf += dxfPair(9, '$MEASUREMENT') + dxfPair(70, String(metric));
    dxf += dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES');
    dxf += dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, '3');
    dxf += dxfPair(0, 'LAYER') + dxfPair(2, '0') + dxfPair(70, '0') + dxfPair(62, '7') + dxfPair(6, 'CONTINUOUS');
    dxf += dxfPair(0, 'LAYER') + dxfPair(2, 'CUT') + dxfPair(70, '0') + dxfPair(62, '1') + dxfPair(6, 'CONTINUOUS');
    dxf += dxfPair(0, 'LAYER') + dxfPair(2, 'FOLD') + dxfPair(70, '0') + dxfPair(62, '5') + dxfPair(6, 'CONTINUOUS');
    dxf += dxfPair(0, 'ENDTAB') + dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES');
    dxf += ents;
    dxf += dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'EOF');
    return dxf;
  }

  $('btnDXF').onclick = () => {
    if (!featureUnlocked('dxf')) {
      openPro('DXF export for CNC and laser cutting is part of Star Calculator Pro.');
      return;
    }
    let dxf;
    try { dxf = buildDXF(); }
    catch (err) { toast('DXF export failed'); return; }
    if (!dxf) { toast('Adjust the star first'); return; }
    const name = 'star_' + S.points + 'pt_' + S.unit + '.dxf';
    deliverFile(name, dxf, 'application/dxf');
    if (!nativeLikely()) toast('DXF exported (' + S.unit + ')');
  };

  $('btnAbout').onclick = openAbout;
  $('btnPro').onclick = () => openPro('Unlock larger paper and DXF export.');
  $('proClose').onclick = closePro;
  $('aboutClose').onclick = closeAbout;
  $('btnBuy').onclick = () => { buyPro(); };
  $('btnRestore').onclick = () => { restorePro(); };

  $('proDialog').addEventListener('click', (ev) => { if (ev.target === $('proDialog')) closePro(); });
  $('aboutDialog').addEventListener('click', (ev) => { if (ev.target === $('aboutDialog')) closeAbout(); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if ($('proDialog').classList.contains('open')) closePro();
    else if ($('aboutDialog').classList.contains('open')) closeAbout();
  });
  window.addEventListener('star-back', (ev) => {
    if ($('proDialog').classList.contains('open')) { closePro(); ev.preventDefault(); }
    else if ($('aboutDialog').classList.contains('open')) { closeAbout(); ev.preventDefault(); }
    else if (document.body.classList.contains('viewmax')) { $('btnFull').click(); ev.preventDefault(); }
    else if ($('drawer').classList.contains('open')) { closeDrawer(); ev.preventDefault(); }
  });

  const privacy = $('privacyLink');
  if (privacy) {
    privacy.addEventListener('click', (ev) => {
      if (!isAndroidApp()) return;
      ev.preventDefault();
      const frame = $('policyFrame');
      if (frame) frame.scrollIntoView({ block: 'nearest' });
    });
  }

  function syncMaterialControls() {
    if (!$('thick')) return;
    const m = UNIT_PER_INCH[S.unit];
    const setBox = (id, inches, digits) => {
      const el = $(id);
      if (el && document.activeElement !== el) el.value = (inches * m).toFixed(digits);
    };
    const vt = $('v-thick'); if (vt) vt.textContent = ((S.thickness || 0) * m).toFixed(3);
    const vl = $('v-lift'); if (vl) vl.textContent = ((S.innerLift || 0) * m).toFixed(2);
    const vr = $('v-radius'); if (vr) vr.textContent = (effectiveRadius() * m).toFixed(3);
    const vk = $('v-k'); if (vk) vk.textContent = Number(S.kFactor == null ? 0.44 : S.kFactor).toFixed(2);
    setBox('n-thick', S.thickness || 0, 3);
    setBox('n-lift', S.innerLift || 0, 2);
    setBox('n-radius', effectiveRadius(), 3);
    clampSlider('thick', S.thickness || 0);
    clampSlider('lift', S.innerLift || 0);
    if ($('lift')) $('lift').max = String(Math.max(parseFloat($('lift').max) || 0, S.height || 0));
    clampSlider('radius', effectiveRadius());
    const kf = $('kfactor'); if (kf && document.activeElement !== kf) kf.value = S.kFactor;
    $('joint-bend').classList.toggle('on', S.joint !== 'miter');
    $('joint-miter').classList.toggle('on', S.joint === 'miter');
    const follows = $('radiusFollows');
    if (follows) follows.checked = !!S.bendRFollows;
    const bendUI = S.joint !== 'miter';
    $('ctrl-radius').style.display = bendUI ? '' : 'none';
    $('ctrl-k').style.display = bendUI ? '' : 'none';
    const locked = !featureUnlocked('material');
    $('grp-material').classList.toggle('locked', locked);
    $('materialBadge').hidden = !locked;
    const liftBadge = $('liftBadge');
    if (liftBadge) liftBadge.hidden = !locked;
    ['thick', 'n-thick', 'lift', 'n-lift', 'gauge', 'kfactor', 'radiusFollows', 'joint-bend', 'joint-miter'].forEach((id) => {
      const el = $(id); if (el) el.disabled = locked;
    });
    $('radius').disabled = locked || !!S.bendRFollows;
    $('n-radius').disabled = locked || !!S.bendRFollows;
    const gapW = $('r-gap-wrap'), bendW = $('r-bend-wrap');
    if (materialOn() && window.StarGeo) {
      const info = materialInfo();
      gapW.hidden = !((S.innerLift || 0) > 0);
      if (!gapW.hidden) $('r-gap').textContent = ((S.innerLift) * m).toFixed(2) + ' ' + S.unit;
      bendW.hidden = false;
      const ridge = S.joint === 'miter' ? info.a.ridge.bevelDeg : info.a.ridge.thetaDeg;
      $('r-bend').textContent = (S.joint === 'miter' ? 'bevel ' : 'bend ') + ridge.toFixed(1) + '°';
      $('materialReadout').textContent = materialNoteText(info);
    } else if (gapW && bendW) {
      gapW.hidden = true;
      bendW.hidden = true;
      $('materialReadout').textContent = locked
        ? 'Thickness, bends, miters, and lifted valleys are part of Pro. Left at zero, the star stays paper-thin on the wall.'
        : 'Thickness 0 and lift 0 keep the original paper-thin star on the wall.';
    }
  }
  function guardMaterial() {
    if (featureUnlocked('material')) return false;
    openPro('Sheet thickness, bend or miter angles, and lifted valleys are part of Star Calculator Pro.');
    return true;
  }
  StarGeo.STEEL_GAUGES.forEach((g) => {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = g.label + ' · ' + g.inches.toFixed(4) + ' in';
    $('gauge').appendChild(o);
  });
  $('joint-bend').onclick = () => { if (guardMaterial()) return; S.joint = 'bend'; refresh(); };
  $('joint-miter').onclick = () => { if (guardMaterial()) return; S.joint = 'miter'; refresh(); };
  $('thick').oninput = (e) => {
    if (guardMaterial()) { e.target.value = 0; return; }
    S.thickness = Math.max(0, +e.target.value || 0);
    if (S.bendRFollows) S.bendR = S.thickness;
    $('gauge').value = 'custom';
    refresh();
  };
  $('n-thick').oninput = (e) => {
    if (guardMaterial()) { e.target.value = '0'; return; }
    S.thickness = Math.max(0, (+e.target.value || 0) / UNIT_PER_INCH[S.unit]);
    if (S.bendRFollows) S.bendR = S.thickness;
    $('gauge').value = 'custom';
    refresh();
  };
  $('gauge').onchange = (e) => {
    if (guardMaterial()) { e.target.value = 'custom'; return; }
    const g = StarGeo.STEEL_GAUGES.find((x) => x.id === e.target.value);
    if (!g) return;
    S.thickness = g.inches;
    if (S.bendRFollows) S.bendR = g.inches;
    refresh();
  };
  $('lift').oninput = (e) => {
    if (guardMaterial()) { e.target.value = 0; return; }
    S.innerLift = Math.max(0, Math.min(S.height, +e.target.value || 0));
    refresh();
  };
  $('n-lift').oninput = (e) => {
    if (guardMaterial()) { e.target.value = '0'; return; }
    const inch = Math.max(0, (+e.target.value || 0) / UNIT_PER_INCH[S.unit]);
    S.innerLift = Math.min(S.height, inch);
    refresh();
  };
  $('radius').oninput = (e) => {
    if (guardMaterial() || S.bendRFollows) return;
    S.bendR = Math.max(0, +e.target.value || 0);
    refresh();
  };
  $('n-radius').oninput = (e) => {
    if (guardMaterial() || S.bendRFollows) return;
    S.bendR = Math.max(0, (+e.target.value || 0) / UNIT_PER_INCH[S.unit]);
    refresh();
  };
  $('radiusFollows').onchange = (e) => {
    if (guardMaterial()) { e.target.checked = true; return; }
    S.bendRFollows = e.target.checked;
    if (S.bendRFollows) S.bendR = S.thickness || 0;
    refresh();
  };
  $('kfactor').oninput = (e) => {
    if (guardMaterial()) { e.target.value = 0.44; return; }
    S.kFactor = +e.target.value;
    refresh();
  };
  const _refreshMaterial = refresh;
  refresh = function () {
    if (!featureUnlocked('material')) {
      const mat = window.StarMaterials && (S.materialId === 'custom' ? S.customMaterial : StarMaterials.get(S.materialId));
      const craft = mat && mat.family === 'craft';
      if (!craft) S.thickness = 0;
      S.innerLift = 0;
      if (S.joint === 'miter') S.joint = 'bend';
    }
    if ((S.innerLift || 0) > S.height) S.innerLift = S.height;
    if ((S.innerLift || 0) < 0) S.innerLift = 0;
    _refreshMaterial.apply(this, arguments);
    try { syncMaterialControls(); } catch (err) { console.error(err); }
    try { if (typeof renderMeasurements === 'function') renderMeasurements(); } catch (err) { console.error(err); }
  };

  const savedPaper = localStorage.getItem(PAPER_KEY);
  if (savedPaper && PAPERS[savedPaper] && (!PAPERS[savedPaper].pro || featureUnlocked('extraPaper'))) {
    $('paper').value = savedPaper;
  }

  try { syncMaterialControls(); } catch (err) { console.error(err); }
  installPdfHook();
  refreshProUI();
  try { updateFitStatus(); } catch (err) {}

  refreshEntitlement().finally(() => {
    installPdfHook();
    refreshProUI();
    try { updateFitStatus(); } catch (err) {}
    if (window.__starReady) window.__starReady();
  });

  window.openPro = openPro;
  window.StarExtras = {
    ready: readyPromise,
    PAPERS,
    paperSpec,
    hasPro,
    featureUnlocked,
    PRO_FEATURES,
    isAndroidApp,
    buildDXF,
    materialInfo,
    selectedPaper,
    readEnt,
    PRODUCT_ID,
  };
})();
