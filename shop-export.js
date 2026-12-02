// Shop files: CNC/laser, wide-format and tiled PDFs, trace templates,
// transfer sheets, and the assembly guide.
// The classic Letter template, worksheet, and buildDXF() are not used here,
// so a default design still exports the same bytes as before.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  function unlocked(name) {
    return window.StarExtras && StarExtras.featureUnlocked(name);
  }
  function need(name, reason) {
    if (unlocked(name)) return true;
    if (typeof openPro === 'function') openPro(reason);
    return false;
  }

  function dxfPair(code, value) {
    return String(code) + '\r\n' + value + '\r\n';
  }
  function dxfNum(n) {
    if (!isFinite(n)) return '0.000000';
    return Number(n).toFixed(6);
  }
  function dxfText(layer, x, y, h, text) {
    const safe = String(text || '').replace(/[\r\n]/g, ' ').slice(0, 120);
    return dxfPair(0, 'TEXT') + dxfPair(8, layer) + dxfPair(10, dxfNum(x)) + dxfPair(20, dxfNum(y))
      + dxfPair(40, dxfNum(h)) + dxfPair(1, safe);
  }
  function dxfPolyline(layer, pts, closed) {
    const clean = dedupe(pts);
    if (clean.length < 2) return '';
    let s = dxfPair(0, 'POLYLINE') + dxfPair(8, layer) + dxfPair(66, '1') + dxfPair(70, closed ? '1' : '0');
    clean.forEach((p) => {
      s += dxfPair(0, 'VERTEX') + dxfPair(8, layer) + dxfPair(10, dxfNum(p.x)) + dxfPair(20, dxfNum(p.y)) + dxfPair(30, '0');
    });
    s += dxfPair(0, 'SEQEND');
    return s;
  }
  function dxfCircle(layer, c, r) {
    if (!(r > 0)) return '';
    return dxfPair(0, 'CIRCLE') + dxfPair(8, layer) + dxfPair(10, dxfNum(c.x)) + dxfPair(20, dxfNum(c.y)) + dxfPair(40, dxfNum(r));
  }

  function dedupe(pts) {
    const out = [];
    pts.forEach((p) => {
      if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
      const prev = out[out.length - 1];
      if (prev && Math.hypot(prev.x - p.x, prev.y - p.y) < 1e-6) return;
      out.push({ x: p.x, y: p.y });
    });
    if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-6) out.pop();
    return out;
  }

  function signedArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  }
  function lineHit(p, d, q, e) {
    const det = d.x * e.y - d.y * e.x;
    if (Math.abs(det) < 1e-12) return null;
    const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / det;
    return { x: p.x + t * d.x, y: p.y + t * d.y };
  }
  function offsetPolygon(pts, dist) {
    const poly = dedupe(pts);
    if (!(Math.abs(dist) > 1e-9) || poly.length < 3) return poly;
    const area = signedArea(poly);
    const sign = area >= 0 ? 1 : -1;
    const lines = poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * sign;
      const ny = (dx / len) * sign;
      return { px: a.x + nx * dist, py: a.y + ny * dist, dx: dx, dy: dy };
    });
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const L1 = lines[(i + lines.length - 1) % lines.length];
      const L2 = lines[i];
      const hit = lineHit({ x: L1.px, y: L1.py }, { x: L1.dx, y: L1.dy }, { x: L2.px, y: L2.py }, { x: L2.dx, y: L2.dy });
      out.push(hit || { x: poly[i].x, y: poly[i].y });
    }
    return dedupe(out);
  }

  function outwardNormal(poly, i) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const left = { x: -dy / len, y: dx / len };
    let cx = 0, cy = 0;
    poly.forEach((p) => { cx += p.x; cy += p.y; });
    cx /= poly.length; cy /= poly.length;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const toward = left.x * (cx - mx) + left.y * (cy - my);
    return toward > 0 ? { x: -left.x, y: -left.y } : left;
  }

  function edgeLength(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

  function rebuildEdge(a, b, normal, items, depth, inward) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dir = inward ? -1 : 1;
    const pts = [];
    let cursor = 0;
    items.forEach((it) => {
      const p0 = { x: a.x + dx * it.t0, y: a.y + dy * it.t0 };
      const p1 = { x: a.x + dx * it.t1, y: a.y + dy * it.t1 };
      if (cursor < it.t0 - 1e-6) pts.push({ x: a.x + dx * cursor, y: a.y + dy * cursor });
      pts.push(p0);
      pts.push({ x: p0.x + normal.x * depth * dir, y: p0.y + normal.y * depth * dir });
      pts.push({ x: p1.x + normal.x * depth * dir, y: p1.y + normal.y * depth * dir });
      pts.push(p1);
      cursor = it.t1;
    });
    if (cursor < 1 - 1e-6) pts.push(b);
    return dedupe(pts.length ? pts : [a, b]);
  }

  function twistTab(a, b, normal, it, depth) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const p0 = { x: a.x + dx * it.t0, y: a.y + dy * it.t0 };
    const p1 = { x: a.x + dx * it.t1, y: a.y + dy * it.t1 };
    const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
    const along = { x: p1.x - p0.x, y: p1.y - p0.y };
    const neck = 0.35;
    const n0 = { x: mid.x - along.x * neck / 2, y: mid.y - along.y * neck / 2 };
    const n1 = { x: mid.x + along.x * neck / 2, y: mid.y + along.y * neck / 2 };
    const head0 = { x: p0.x + normal.x * depth, y: p0.y + normal.y * depth };
    const head1 = { x: p1.x + normal.x * depth, y: p1.y + normal.y * depth };
    const neckFar0 = { x: n0.x + normal.x * depth * 0.45, y: n0.y + normal.y * depth * 0.45 };
    const neckFar1 = { x: n1.x + normal.x * depth * 0.45, y: n1.y + normal.y * depth * 0.45 };
    return [p0, n0, neckFar0, head0, head1, neckFar1, n1, p1];
  }

  function withFeatures(poly, edgeIndex, kind, plan, depth, lock) {
    const a = poly[edgeIndex];
    const b = poly[(edgeIndex + 1) % poly.length];
    const normal = outwardNormal(poly, edgeIndex);
    let insert;
    if (lock === 'twist' && kind === 'tab') {
      const parts = [];
      let cursor = 0;
      const dx = b.x - a.x, dy = b.y - a.y;
      plan.items.forEach((it) => {
        if (cursor < it.t0) parts.push({ x: a.x + dx * cursor, y: a.y + dy * cursor });
        twistTab(a, b, normal, it, depth).forEach((p) => parts.push(p));
        cursor = it.t1;
      });
      if (cursor < 1) parts.push(b);
      insert = dedupe(parts);
    } else {
      insert = rebuildEdge(a, b, normal, plan.items, depth, kind === 'slot');
    }
    const next = poly.slice(0, edgeIndex + 1).concat(insert.slice(1, -1), poly.slice(edgeIndex + 1));
    return dedupe(next);
  }

  function dogbones(poly, edgeIndex, plan, depth) {
    const a = poly[edgeIndex], b = poly[(edgeIndex + 1) % poly.length];
    const normal = outwardNormal(poly, edgeIndex);
    const dx = b.x - a.x, dy = b.y - a.y;
    const circles = [];
    plan.items.forEach((it) => {
      const p0 = { x: a.x + dx * it.t0, y: a.y + dy * it.t0 };
      const p1 = { x: a.x + dx * it.t1, y: a.y + dy * it.t1 };
      circles.push({ x: p0.x - normal.x * depth, y: p0.y - normal.y * depth });
      circles.push({ x: p1.x - normal.x * depth, y: p1.y - normal.y * depth });
    });
    return circles;
  }

  function bounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }
  function shift(pts, ox, oy) { return pts.map((p) => ({ x: p.x + ox, y: p.y + oy })); }

  function titleLines() {
    const name = ($('projectName') && $('projectName').value.trim()) || 'Untitled Star';
    const mat = window.StarMaterials && StarMaterials.get(S.materialId);
    const gauge = $('gauge') && $('gauge').selectedOptions && $('gauge').selectedOptions[0]
      ? $('gauge').selectedOptions[0].textContent : '';
    const date = new Date().toISOString().slice(0, 10);
    const lines = [
      name,
      S.points + '-point  ·  outer ' + fmtIn(S.outer) + '  ·  tip to tip ' + fmtIn(totalHeightInches()),
      'apex ' + fmtIn(S.height) + '  ·  thickness ' + fmtIn(S.thickness || 0) + '  ·  units ' + S.unit
    ];
    if (mat) lines.push(mat.name + (gauge && S.materialId === 'mild-steel' ? ' · ' + gauge : ''));
    if (S.kFactor != null && !S.craftScore) lines.push('K-factor ' + Number(S.kFactor).toFixed(2));
    if ((S.innerLift || 0) > 0) lines.push('valley gap ' + fmtIn(S.innerLift));
    lines.push(date);
    lines.push('PRINT AT 100% / DO NOT SCALE');
    return lines;
  }

  function currentClearance() {
    if (S.fit === 'custom') return Number(S.clearance) || 0;
    const preset = StarJoinery.presetClearance(S.fit || 'snug');
    return preset == null ? 0.005 : preset;
  }

  function internalRad() {
    try {
      if (!window.StarGeo) return Math.PI / 2;
      const pts = allWorldPts().map((p) => ({ x: p.v.x, y: p.v.y, z: p.v.z }));
      const a = StarGeo.analyze(pts);
      return Math.PI - a.valley.theta;
    } catch (err) {
      return Math.PI / 2;
    }
  }

  function piecePlan() {
    const sz = pieceSizesInches();
    if (!sz || !sz.kiteOutline) return null;
    const yup = (pts) => pts.map((p) => ({ x: p.x, y: -p.y }));
    let kite = dedupe(yup(sz.kiteOutline));
    const fold = sz.kiteFold ? dedupe(yup(sz.kiteFold)) : null;
    const brace = dedupe(yup(sz.braceOutline));
    const T = S.thickness || 0;
    const clearance = currentClearance();
    const internal = internalRad();
    const depth = StarJoinery.tabProtrusion(T || 0.1, clearance, internal, S.lock || 'friction');
    const slotDepth = StarJoinery.angledSlotWidth(T || 0.1, clearance, internal);
    const labels = [];
    const scores = [];
    const bones = [];
    const mode = S.assembly || 'fold';
    if ((mode === 'tab' || mode === 'glue') && kite.length >= 4) {
      const e0 = edgeLength(kite[0], kite[1]);
      const e1 = edgeLength(kite[1], kite[2]);
      const plan0 = StarJoinery.planTabs(e0, S.tabWidth || Math.max(0.4, (T || 0.1) * 4), S.tabSpacing || 0.35, S.tabCount || 0);
      const plan1 = StarJoinery.planTabs(e1, S.tabWidth || Math.max(0.4, (T || 0.1) * 4), S.tabSpacing || 0.35, S.tabCount || 0);
      if (mode === 'tab') {
        const before = kite.slice();
        kite = withFeatures(kite, 0, 'slot', plan0, Math.max(slotDepth, T || 0.1), S.lock);
        bones.push.apply(bones, dogbones(before, 0, plan0, Math.max(slotDepth, T || 0.1)));
        kite = withFeatures(kite, 1, 'tab', plan1, depth, S.lock);
      } else {
        kite = withFeatures(kite, 0, 'tab', plan0, Math.max(0.5, (T || 0.1) * 4), 'friction');
        kite = withFeatures(kite, 1, 'tab', plan1, Math.max(0.5, (T || 0.1) * 4), 'friction');
      }
      plan1.items.forEach((it) => labels.push({ edge: 'D', n: it.index, text: 'D' + it.index }));
      plan0.items.forEach((it) => labels.push({ edge: 'B', n: it.index, text: 'B' + it.index }));
    }
    if (fold && S.lock === 'bend' && mode === 'tab') {
      scores.push(fold);
    }
    if (fold) scores.push(fold);
    return { kite: kite, fold: fold, brace: brace, scores: scores, bones: bones, labels: labels, sz: sz, depth: depth };
  }

  function layoutCopies(plan, how, sheetW, sheetH, gap) {
    const n = how === 'one' ? 1 : (S.points || 1);
    const pieces = [];
    for (let i = 0; i < n; i++) {
      pieces.push({ kind: 'kite', i: i + 1, outline: plan.kite, fold: plan.fold, scores: plan.scores, bones: plan.bones, labels: plan.labels });
      if (how === 'all' || how === 'one') pieces.push({ kind: 'brace', i: i + 1, outline: plan.brace, fold: null, scores: [], bones: [], labels: [] });
    }
    if (how === 'one') {
      // one kite and one brace, the repeating pair
    }
    const placed = [];
    let x = 0, y = 0, rowH = 0, page = 0;
    const pages = [[]];
    pieces.forEach((pc) => {
      const b = bounds(pc.outline);
      const w = b.w, h = b.h;
      if (x > 0 && x + w > sheetW) { y += rowH + gap; x = 0; rowH = 0; }
      if (y > 0 && y + h > sheetH) { page += 1; pages.push([]); x = 0; y = 0; rowH = 0; }
      const at = {
        kind: pc.kind, i: pc.i,
        outline: shift(pc.outline, x - b.minX, y - b.minY),
        fold: pc.fold ? shift(pc.fold, x - b.minX, y - b.minY) : null,
        scores: (pc.scores || []).map((seg) => shift(seg, x - b.minX, y - b.minY)),
        bones: (pc.bones || []).map((c) => ({ x: c.x + x - b.minX, y: c.y + y - b.minY })),
        labels: pc.labels, w: w, h: h
      };
      pages[page].push(at);
      placed.push(at);
      x += w + gap;
      rowH = Math.max(rowH, h);
    });
    const used = placed.reduce((s, p) => s + Math.abs(signedArea(p.outline)), 0);
    const sheetArea = Math.max(sheetW * sheetH * pages.length, 1e-6);
    return { pages: pages, used: used, sheetArea: sheetArea, sheetW: sheetW, sheetH: sheetH };
  }

  function scalePts(pts, s) { return pts.map((p) => ({ x: p.x * s, y: p.y * s })); }

  function buildCncDXF(opts) {
    const plan = piecePlan();
    if (!plan) return null;
    const how = opts.how || 'all';
    const sheet = readSheetInches();
    const laid = how === 'one'
      ? layoutCopies(plan, 'one', Math.max(sheet.w, 12), Math.max(sheet.h, 12), sheet.gap)
      : layoutCopies(plan, 'all', sheet.w, sheet.h, sheet.gap);
    const kerf = opts.kerf ? Math.max(0, Number(S.kerf) || 0) : 0;
    const unit = S.unit === 'cm' ? 'cm' : S.unit === 'mm' ? 'mm' : 'in';
    const scale = UNIT_PER_INCH[S.unit] || 1;
    const ins = unit === 'mm' ? 4 : unit === 'cm' ? 5 : 1;
    const metric = unit === 'in' ? 0 : 1;
    let ents = dxfPair(999, 'Star Calculator CNC. Units ' + unit + '. True size. CUT through, BEND fold, SCORE etch, LABEL notes.');
    titleLines().forEach((line, i) => { ents += dxfText('LABEL', 0, -0.3 * (i + 1), 0.12, line); });
    const info = window.StarExtras && StarExtras.materialInfo ? StarExtras.materialInfo() : null;
    const foldNote = info
      ? ((S.craftScore ? 'SCORE ' : 'BEND UP ') + info.a.ridge.thetaDeg.toFixed(1) + ' deg')
      : (S.craftScore ? 'SCORE ridge' : 'BEND UP ridge');
    laid.pages.forEach((page) => {
      page.forEach((pc) => {
        const cut = kerf ? offsetPolygon(pc.outline, kerf / 2) : pc.outline;
        ents += dxfPolyline('CUT', scalePts(cut, scale), true);
        if (pc.fold) {
          const layer = S.craftScore ? 'SCORE' : 'BEND';
          ents += dxfPolyline(layer, scalePts(pc.fold, scale), false);
          const mid = pc.fold[Math.floor(pc.fold.length / 2)] || pc.fold[0];
          ents += dxfText('LABEL', mid.x * scale, mid.y * scale, 0.08 * scale, foldNote + ' ' + pc.kind + pc.i);
        }
        (pc.scores || []).forEach((seg) => {
          if (!seg || seg === pc.fold) return;
          ents += dxfPolyline('SCORE', scalePts(seg, scale), false);
        });
        if (opts.relief && pc.fold && pc.fold.length >= 2) {
          const a = pc.fold[0], b = pc.fold[pc.fold.length - 1];
          const len = Math.max(2 * (S.thickness || 0.05), 0.08);
          [a, b].forEach((p) => {
            ents += dxfPolyline('CUT', scalePts([{ x: p.x - len, y: p.y }, { x: p.x + len, y: p.y }], scale), false);
          });
        }
        if (opts.dogbone) {
          const r = Math.max(kerf / 2, 0.02);
          pc.bones.forEach((c) => { ents += dxfCircle('CUT', { x: c.x * scale, y: c.y * scale }, r * scale); });
        }
        const b = bounds(pc.outline);
        ents += dxfText('LABEL', b.minX * scale, (b.maxY + 0.15) * scale, 0.1 * scale, (pc.kind === 'kite' ? 'K' : 'Brace ') + pc.i);
        (pc.labels || []).forEach((lb, idx) => {
          ents += dxfText('LABEL', (b.minX + 0.15) * scale, (b.minY + 0.15 + idx * 0.14) * scale, 0.07 * scale, lb.text + ' joins mate ' + (lb.edge === 'D' ? 'B' : 'D') + lb.n);
        });
      });
    });
    const layers = [
      ['0', 7], ['CUT', 1], ['BEND', 5], ['SCORE', 3], ['LABEL', 8]
    ];
    let dxf = '';
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER');
    dxf += dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1009');
    dxf += dxfPair(9, '$INSUNITS') + dxfPair(70, String(ins));
    dxf += dxfPair(9, '$MEASUREMENT') + dxfPair(70, String(metric));
    dxf += dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES');
    dxf += dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, String(layers.length));
    layers.forEach((layer) => {
      dxf += dxfPair(0, 'LAYER') + dxfPair(2, layer[0]) + dxfPair(70, '0') + dxfPair(62, String(layer[1])) + dxfPair(6, 'CONTINUOUS');
    });
    dxf += dxfPair(0, 'ENDTAB') + dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES');
    dxf += ents;
    dxf += dxfPair(0, 'ENDSEC') + dxfPair(0, 'EOF');
    return { dxf: dxf, layout: laid };
  }

  function buildLaserSVG(opts) {
    const built = buildCncDXF(opts);
    if (!built) return null;
    const plan = piecePlan();
    const how = opts.how || 'all';
    const sheet = readSheetInches();
    const laid = how === 'one'
      ? layoutCopies(plan, 'one', Math.max(sheet.w, 12), Math.max(sheet.h, 12), sheet.gap)
      : layoutCopies(plan, 'all', sheet.w, sheet.h, sheet.gap);
    const kerf = opts.kerf ? Math.max(0, Number(S.kerf) || 0) : 0;
    const parts = laid.pages.map((page) => page.map((pc) => (kerf ? offsetPolygon(pc.outline, kerf / 2) : pc.outline)));
    const flat = [];
    parts.forEach((g) => g.forEach((p) => flat.push.apply(flat, p)));
    laid.pages.forEach((page) => page.forEach((pc) => { if (pc.fold) flat.push.apply(flat, pc.fold); }));
    const b = bounds(flat.length ? flat : [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    const pad = 0.4;
    const W = b.w + pad * 2, H = b.h + pad * 2;
    const m = (p) => (p.x - b.minX + pad).toFixed(4) + ' ' + (H - (p.y - b.minY + pad)).toFixed(4);
    const pathOf = (pts, closed) => {
      if (!pts || pts.length < 2) return '';
      let d = 'M ' + m(pts[0]);
      for (let i = 1; i < pts.length; i++) d += ' L ' + m(pts[i]);
      if (closed) d += ' Z';
      return d;
    };
    let cut = '', bend = '', score = '', label = '';
    laid.pages.forEach((page) => page.forEach((pc) => {
      const cutPoly = kerf ? offsetPolygon(pc.outline, kerf / 2) : pc.outline;
      cut += '<path d="' + pathOf(cutPoly, true) + '"/>';
      if (pc.fold) {
        const dest = S.craftScore ? 'score' : 'bend';
        const chunk = '<path d="' + pathOf(pc.fold, false) + '"/>';
        if (dest === 'score') score += chunk; else bend += chunk;
      }
      const bb = bounds(pc.outline);
      label += '<text x="' + (bb.minX - b.minX + pad).toFixed(4) + '" y="' + (H - (bb.maxY - b.minY + pad) - 0.05).toFixed(4) + '">'
        + (pc.kind === 'kite' ? 'K' + pc.i : 'Brace ' + pc.i) + '</text>';
    }));
    titleLines().forEach((line, i) => {
      label += '<text x="' + pad.toFixed(4) + '" y="' + (0.2 + i * 0.16).toFixed(4) + '">' + escapeXml(line) + '</text>';
    });
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" '
      + 'width="' + W.toFixed(4) + S.unit + '" height="' + H.toFixed(4) + S.unit + '" viewBox="0 0 ' + W.toFixed(4) + ' ' + H.toFixed(4) + '">\n'
      + '<g id="CUT" inkscape:groupmode="layer" inkscape:label="CUT" fill="none" stroke="#ff0000" stroke-width="0.01">' + cut + '</g>\n'
      + '<g id="BEND" inkscape:groupmode="layer" inkscape:label="BEND" fill="none" stroke="#0000ff" stroke-width="0.008">' + bend + '</g>\n'
      + '<g id="SCORE" inkscape:groupmode="layer" inkscape:label="SCORE" fill="none" stroke="#00aa00" stroke-width="0.006">' + score + '</g>\n'
      + '<g id="LABEL" inkscape:groupmode="layer" inkscape:label="LABEL" fill="#666666" font-size="0.12" font-family="sans-serif">' + label + '</g>\n'
      + '</svg>\n';
    return svg;
  }

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function readSheetInches() {
    const m = UNIT_PER_INCH[S.unit] || 1;
    const w = ($('sheetW') && +$('sheetW').value) || 24 * m;
    const h = ($('sheetH') && +$('sheetH').value) || 48 * m;
    const g = ($('sheetGap') && +$('sheetGap').value) || 0.25 * m;
    return { w: Math.max(1, w / m), h: Math.max(1, h / m), gap: Math.max(0, g / m) };
  }

  function usageText() {
    const plan = piecePlan();
    if (!plan) return 'Adjust the star before nesting.';
    const sheet = readSheetInches();
    const how = ($('nestHow') && $('nestHow').value) || 'all';
    const laid = layoutCopies(plan, how === 'one' ? 'one' : 'all', sheet.w, sheet.h, sheet.gap);
    const pct = Math.min(999, (laid.used / laid.sheetArea) * 100);
    return laid.pages.length + ' sheet' + (laid.pages.length === 1 ? '' : 's')
      + ' · ' + pct.toFixed(0) + '% of the ' + fmtIn(sheet.w) + ' × ' + fmtIn(sheet.h) + ' stock'
      + ' · gap ' + fmtIn(sheet.gap);
  }

  function drawTitle(doc, pageW) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(0);
    const lines = titleLines();
    lines.forEach((line, i) => {
      doc.setFont('helvetica', i === lines.length - 1 ? 'bold' : 'normal');
      doc.setFontSize(i === lines.length - 1 ? 9 : 8);
      if (i === lines.length - 1) doc.setTextColor(150, 40, 40);
      doc.text(line, 0.45, 0.32 + i * 0.16);
    });
    doc.setTextColor(0);
    const y = 0.32 + lines.length * 0.16 + 0.08;
    doc.setLineWidth(0.012);
    doc.line(0.45, y, 1.45, y);
    doc.setFontSize(7); doc.setTextColor(80);
    doc.text('1 inch', 1.55, y + 0.03);
    doc.setTextColor(0);
    return y + 0.28;
  }

  function drawPoly(doc, pts, ox, oy) {
    if (!pts || pts.length < 2) return;
    doc.setDrawColor(0); doc.setLineWidth(0.01);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      doc.line(ox + a.x, oy - a.y, ox + b.x, oy - b.y);
    }
  }

  function pageBlob(doc, filename) {
    try { doc.save(filename); }
    catch (err) {
      try { window.open(doc.output('bloburl'), '_blank'); } catch (err2) { toast('Download blocked'); }
    }
  }

  function widePdf() {
    const plan = piecePlan();
    if (!plan) { toast('Adjust the star first'); return; }
    const roll = ($('rollWidth') && $('rollWidth').value) || 'fit';
    const sheet = readSheetInches();
    const rollW = roll === 'fit' ? Math.max(sheet.w, 12) : Number(roll);
    const laid = layoutCopies(plan, 'all', rollW - 1, 200, sheet.gap);
    let contentH = 0;
    laid.pages.forEach((page) => {
      let h = 0;
      page.forEach((pc) => { const b = bounds(pc.outline); h = Math.max(h, b.maxY); });
      contentH += h + 0.5;
    });
    const pageW = roll === 'fit' ? Math.max(8, bounds(plan.kite).w + bounds(plan.brace).w + 2) : rollW;
    const pageH = Math.max(11, contentH + 2.4);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: [pageW, pageH] });
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    const top = drawTitle(doc, pageW);
    let y = pageH - top;
    laid.pages.forEach((page) => {
      page.forEach((pc) => {
        const b = bounds(pc.outline);
        drawPoly(doc, pc.outline, 0.5 - b.minX, y);
        doc.setFontSize(8);
        doc.text((pc.kind === 'kite' ? 'K' : 'B') + pc.i, 0.5, y - b.maxY - 0.12);
      });
      y -= 1;
    });
    pageBlob(doc, 'star-wide-' + (roll === 'fit' ? 'fit' : roll + 'in') + '.pdf');
    toast('Wide-format PDF is true size');
  }

  function tiledPdf() {
    const plan = piecePlan();
    if (!plan) { toast('Adjust the star first'); return; }
    const paper = ($('tilePaper') && $('tilePaper').value) === 'a4'
      ? { w: 595.28 / 72, h: 841.89 / 72, name: 'a4' }
      : { w: 8.5, h: 11, name: 'letter' };
    const overlap = Math.max(0, (($('tileOverlap') && +$('tileOverlap').value) || 0.5) / (UNIT_PER_INCH[S.unit] || 1));
    const laid = layoutCopies(plan, 'all', 48, 48, 0.35);
    const all = [];
    laid.pages.forEach((page) => page.forEach((pc) => all.push.apply(all, pc.outline)));
    const b = bounds(all);
    const originX = b.minX - 0.4, originY = b.minY - 0.4;
    const fullW = b.w + 0.8, fullH = b.h + 0.8;
    const header = 1.35;
    const drawW = paper.w - 0.9;
    const drawH = paper.h - header - 0.45;
    const stepX = Math.max(0.5, drawW - overlap);
    const stepY = Math.max(0.5, drawH - overlap);
    const cols = Math.max(1, Math.ceil((fullW - overlap) / stepX));
    const rows = Math.max(1, Math.ceil((fullH - overlap) / stepY));
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: paper.name === 'a4' ? 'a4' : 'letter' });
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r || c) doc.addPage();
        drawTitle(doc, paper.w);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
        doc.text('Row ' + (r + 1) + ' of ' + rows + '   Col ' + (c + 1) + ' of ' + cols, 0.45, header - 0.12);
        const x0 = 0.45, y0 = header;
        doc.setDrawColor(0);
        [[x0, y0], [x0 + drawW, y0], [x0, y0 + drawH], [x0 + drawW, y0 + drawH]].forEach((p) => {
          doc.line(p[0] - 0.12, p[1], p[0] + 0.12, p[1]);
          doc.line(p[0], p[1] - 0.12, p[0], p[1] + 0.12);
        });
        const winX = originX + c * stepX;
        const winY = originY + r * stepY;
        laid.pages.forEach((page) => page.forEach((pc) => {
          doc.setDrawColor(0); doc.setLineWidth(0.008);
          const pts = pc.outline;
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], bpt = pts[(i + 1) % pts.length];
            const ax = x0 + (a.x - winX), ay = y0 + drawH - (a.y - winY);
            const bx = x0 + (bpt.x - winX), by = y0 + drawH - (bpt.y - winY);
            if (ax < x0 - 1 || ax > x0 + drawW + 1 || ay < y0 - 1 || ay > y0 + drawH + 1) continue;
            doc.line(ax, ay, bx, by);
          }
        }));
      }
    }
    pageBlob(doc, 'star-tiled-' + paper.name + '.pdf');
    toast('Tiled ' + cols + ' × ' + rows + ' pages with ' + overlap.toFixed(2) + ' in overlap');
  }

  function tracePdf() {
    const plan = piecePlan();
    if (!plan) { toast('Adjust the star first'); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: 'letter' });
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    const top = drawTitle(doc, 8.5);
    const mat = StarMaterials.get(S.materialId);
    doc.setFontSize(9);
    doc.text('Cut list: ' + S.points + ' kites (K1–K' + S.points + ') and ' + S.points + ' braces. Match D labels to the next kite’s B labels.', 0.45, top);
    let y = 11 - top - 0.2;
    const b = bounds(plan.kite);
    const scale = Math.min(3.2 / Math.max(b.w, 0.1), 3.2 / Math.max(b.h, 0.1), 1);
    const draw = (pts) => pts.map((p) => ({ x: p.x * scale, y: p.y * scale }));
    doc.setFontSize(8);
    doc.text('K1', 0.5, y - b.h * scale - 0.15);
    drawPoly(doc, draw(plan.kite), 0.6 - b.minX * scale, y);
    if (plan.fold) {
      doc.setDrawColor(0, 120, 40); doc.setLineDashPattern([0.06, 0.04], 0);
      const f = draw(plan.fold);
      if (f.length >= 2) doc.line(0.6 - b.minX * scale + f[0].x, y - f[0].y, 0.6 - b.minX * scale + f[1].x, y - f[1].y);
      doc.setLineDashPattern([], 0); doc.setDrawColor(0);
      const side = mat && mat.scoreSide ? mat.scoreSide : 'inside';
      const depth = mat && mat.scoreDepth ? Math.round(mat.scoreDepth * 100) : 50;
      doc.text('Score ' + side + ' · about ' + depth + '% through · fold the center up', 0.5, y + 0.25);
    }
    if (mat && mat.flute) {
      doc.setDrawColor(180, 80, 0);
      doc.line(4.2, y - 0.2, 4.2, y - 1.4);
      doc.line(4.2, y - 1.4, 4.05, y - 1.15);
      doc.line(4.2, y - 1.4, 4.35, y - 1.15);
      doc.setFontSize(8); doc.text('Flute runs along the score', 4.45, y - 0.7);
      doc.setDrawColor(0);
    }
    (plan.labels || []).slice(0, 8).forEach((lb, i) => {
      doc.text(lb.text + ' → ' + (lb.edge === 'D' ? 'B' : 'D') + lb.n, 4.5, top + 0.3 + i * 0.16);
    });
    pageBlob(doc, 'star-trace.pdf');
    toast('Trace template is true size');
  }

  function transferPdf() {
    const w = wedgeGeometry();
    if (!w || !w.flat) { toast('Adjust the star first'); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: 'letter' });
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    const top = drawTitle(doc, 8.5);
    const f = w.flat;
    const steps = [
      'Start at corner C, the outer tip.',
      'Measure ' + fmtIn(w.BC) + ' to corner B. The flat angle at C is ' + (f.angC || w.angC).toFixed(1) + '°.',
      'From B, measure ' + fmtIn(w.ZB) + ' to Z. The outline angle at B is ' + (f.angBflat || w.angB).toFixed(1) + '°.',
      'From Z, measure ' + fmtIn(w.ZD) + ' to D. The angle at Z is ' + (f.angZ || w.angZ).toFixed(1) + '°.',
      'Close to C. CD is ' + fmtIn(w.CD) + '. Check the diagonal BD is ' + fmtIn(w.BD) + '.',
      'Mark the ridge from Z to C, length ' + fmtIn(w.ZC) + ', and score or crease it.',
      'Repeat for each of the ' + S.points + ' kites. The brace spans B to D, height ' + fmtIn(pieceSizesInches().braceH) + '.'
    ];
    doc.setFontSize(11);
    steps.forEach((line, i) => {
      const yy = top + 0.15 + i * 0.42;
      doc.setFont('helvetica', 'bold');
      doc.text(String(i + 1), 0.5, yy);
      doc.setFont('helvetica', 'normal');
      const wrapped = doc.splitTextToSize(line, 7.2);
      doc.text(wrapped, 0.85, yy);
    });
    pageBlob(doc, 'star-transfer.pdf');
    toast('Transfer sheet is ready');
  }

  function assemblyPdf() {
    const mat = StarMaterials.get(S.materialId);
    const steps = StarJoinery.assemblySteps(S.points, S.assembly || 'fold', mat ? mat.name : 'the sheet');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: 'letter' });
    const top = drawTitle(doc, 8.5);
    doc.setFontSize(11);
    steps.forEach((line, i) => {
      const yy = top + 0.2 + i * 0.55;
      doc.setFont('helvetica', 'bold');
      doc.text(String(i + 1), 0.5, yy);
      doc.setFont('helvetica', 'normal');
      doc.text(doc.splitTextToSize(line, 7.2), 0.85, yy);
    });
    pageBlob(doc, 'star-assembly.pdf');
    toast('Assembly guide is ready');
  }

  function renderWarnings() {
    const box = $('bendWarn');
    if (!box || !window.StarMaterials) return;
    const mat = StarMaterials.get(S.materialId);
    let fold = 0;
    try {
      if (window.StarGeo) {
        const pts = allWorldPts().map((p) => ({ x: p.v.x, y: p.v.y, z: p.v.z }));
        fold = StarGeo.analyze(pts).ridge.thetaDeg;
      }
    } catch (err) { fold = 0; }
    const list = mat ? StarMaterials.warnings(mat, {
      thickness: S.thickness || 0,
      radius: (S.bendRFollows ? (S.thickness || 0) : (S.bendR || 0)),
      joint: S.craftScore ? 'score' : (S.joint || 'bend'),
      foldDeg: fold
    }) : [];
    if ((S.assembly === 'tab') && window.StarJoinery) {
      const edge = 1;
      StarJoinery.warnings({
        thickness: S.thickness || 0,
        edgeLength: edge,
        tabWidth: S.tabWidth || 0.5,
        clearance: currentClearance(),
        kerf: S.kerf || 0,
        minTabFactor: mat ? mat.minTabFactor : 2,
        edgeFactor: mat ? mat.edgeFactor : 2,
        endGap: (S.tabSpacing || 0.35) / 2,
        internalDeg: (internalRad() * 180) / Math.PI
      }).forEach((text) => list.push({ id: 'tab', text: text }));
    }
    if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const showMiter = list.some((w) => w.id && w.id !== 'score');
    box.innerHTML = list.map((w) => '<p>' + w.text + '</p>').join('')
      + (showMiter ? '<button type="button" class="btn" id="useMiter">Switch to miter</button>' : '');
    const btn = $('useMiter');
    if (btn) btn.onclick = () => {
      S.joint = 'miter';
      S.craftScore = false;
      if (typeof refresh === 'function') refresh();
      toast('Joint is a miter. Bevel is half the face angle.');
    };
  }

  function wire() {
    const sel = $('materialLib');
    if (sel && window.StarMaterials) {
      StarMaterials.LIST.forEach((m) => {
        const o = document.createElement('option');
        o.value = m.id;
        o.textContent = m.name;
        sel.appendChild(o);
      });
      sel.value = S.materialId || '';
      sel.onchange = () => {
        const mat = StarMaterials.get(sel.value);
        S.materialId = sel.value;
        if (!mat || sel.value === 'custom') {
          S.craftScore = false;
          refresh();
          return;
        }
        const craft = mat.family === 'craft';
        if (!craft && !unlocked('material')) {
          openPro(mat.name + ' thickness and bend math are part of Star Calculator Pro.');
          S.craftScore = false;
          refresh();
          return;
        }
        S.craftScore = !!mat.scored;
        if (mat.thickness) {
          S.thickness = mat.thickness;
          if (S.bendRFollows) S.bendR = mat.thickness * (mat.minRadiusFactor || 1);
        }
        if (mat.kFactor) S.kFactor = mat.kFactor;
        if (mat.recommended === 'miter') S.joint = 'miter';
        if (mat.recommended === 'bend' || mat.recommended === 'score') S.joint = 'bend';
        refresh();
      };
    }
    document.querySelectorAll('[data-assembly]').forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.assembly;
        if ((mode === 'tab') && (S.lock === 'twist' || S.lock === 'bend' || S.dogbone) && !unlocked('tabAdvanced')) {
          openPro('Bend-over tabs, twist locks, and CNC corner reliefs are part of Pro. Friction tabs stay free for paper and cardboard.');
        }
        S.assembly = mode;
        document.querySelectorAll('[data-assembly]').forEach((b) => b.classList.toggle('on', b === btn));
        const extra = $('joinExtra');
        if (extra) extra.hidden = mode === 'fold';
        refresh();
      };
    });
    const fit = $('fitPreset');
    if (fit) fit.onchange = () => { S.fit = fit.value; refresh(); };
    const lock = $('lockMode');
    if (lock) lock.onchange = () => {
      if (lock.value !== 'friction' && !unlocked('tabAdvanced')) {
        openPro('That lock is part of Pro. Friction fit stays free.');
        lock.value = 'friction';
        return;
      }
      S.lock = lock.value; refresh();
    };
    ['tabWidth', 'tabSpacing', 'kerfIn', 'clearanceIn', 'sheetW', 'sheetH', 'sheetGap'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.onchange = () => {
        const m = UNIT_PER_INCH[S.unit] || 1;
        if (id === 'tabWidth') S.tabWidth = (+el.value || 0) / m;
        if (id === 'tabSpacing') S.tabSpacing = (+el.value || 0) / m;
        if (id === 'kerfIn') {
          if (!unlocked('cnc')) { openPro('Kerf compensation is part of Pro.'); el.value = '0'; return; }
          S.kerf = (+el.value || 0) / m;
        }
        if (id === 'clearanceIn') { S.fit = 'custom'; S.clearance = (+el.value || 0) / m; if ($('fitPreset')) $('fitPreset').value = 'custom'; }
        const usage = $('nestUsage');
        if (usage) usage.textContent = usageText();
      };
    });
    const dog = $('dogbone');
    if (dog) dog.onchange = () => {
      if (dog.checked && !unlocked('tabAdvanced')) { openPro('Dogbone and T-bone reliefs are part of Pro.'); dog.checked = false; return; }
      S.dogbone = dog.checked;
    };
    const relief = $('reliefOn');
    if (relief) relief.onchange = () => {
      if (relief.checked && !unlocked('cnc')) { openPro('Relief cuts are part of Pro.'); relief.checked = false; return; }
      S.relief = relief.checked;
    };
    const guard = (name, reason, fn) => () => { if (!need(name, reason)) return; fn(); };
    if ($('btnCnc')) $('btnCnc').onclick = guard('cnc', 'Layered CNC DXF, nesting, and kerf are part of Pro.', () => {
      const how = ($('nestHow') && $('nestHow').value) || 'all';
      const built = buildCncDXF({ how: how, kerf: (S.kerf || 0) > 0, relief: !!S.relief, dogbone: !!S.dogbone });
      if (!built) { toast('Adjust the star first'); return; }
      if (typeof deliverFile === 'function') deliverFile('star-cnc.dxf', built.dxf, 'application/dxf');
      else download('star-cnc.dxf', built.dxf, 'application/dxf');
      toast('CNC DXF exported');
    });
    if ($('btnLaser')) $('btnLaser').onclick = guard('cnc', 'Laser SVG with separate layers is part of Pro.', () => {
      const how = ($('nestHow') && $('nestHow').value) || 'all';
      const svg = buildLaserSVG({ how: how, kerf: (S.kerf || 0) > 0 });
      if (!svg) { toast('Adjust the star first'); return; }
      if (typeof deliverFile === 'function') deliverFile('star-laser.svg', svg, 'image/svg+xml');
      else download('star-laser.svg', svg, 'image/svg+xml');
      toast('Laser SVG exported');
    });
    if ($('btnWide')) $('btnWide').onclick = guard('wideFormat', 'Wide-format true-scale PDF is part of Pro.', widePdf);
    if ($('btnTile')) $('btnTile').onclick = guard('tiling', 'Tiled templates are part of Pro.', tiledPdf);
    if ($('btnTrace')) $('btnTrace').onclick = () => tracePdf();
    if ($('btnTransfer')) $('btnTransfer').onclick = () => transferPdf();
    if ($('btnAssembly')) $('btnAssembly').onclick = () => assemblyPdf();
    const usage = $('nestUsage');
    if (usage) usage.textContent = usageText();
  }

  function markProButtons() {
    const map = [
      ['btnCnc', 'cnc', 'CNC DXF'],
      ['btnLaser', 'cnc', 'Laser SVG'],
      ['btnWide', 'wideFormat', 'Wide-format PDF'],
      ['btnTile', 'tiling', 'Tiled PDF']
    ];
    map.forEach((row) => {
      const el = $(row[0]);
      if (!el) return;
      el.textContent = unlocked(row[1]) ? row[2] : row[2] + ' · PRO';
    });
  }

  const prev = refresh;
  refresh = function () {
    prev.apply(this, arguments);
    try { renderWarnings(); } catch (err) { console.error(err); }
    const usage = $('nestUsage');
    if (usage) {
      try { usage.textContent = usageText(); } catch (err) { usage.textContent = ''; }
    }
  };

  wire();
  markProButtons();
  window.StarShop = { buildCncDXF: buildCncDXF, buildLaserSVG: buildLaserSVG, usageText: usageText, piecePlan: piecePlan };
})();
