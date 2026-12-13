// Layered shop files. The classic DXF and SVG buttons are not replaced.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarShop = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LAYERS = [
    ['CUT', 1],
    ['CUT_INNER', 6],
    ['SCORE_MOUNTAIN', 3],
    ['SCORE_VALLEY', 4],
    ['ENGRAVE', 2],
    ['REFERENCE', 8]
  ];

  function dxfPair(code, value) { return String(code) + '\r\n' + value + '\r\n'; }
  function dxfNum(n) { return (isFinite(n) ? Number(n) : 0).toFixed(6); }
  function dedupe(pts) {
    const out = [];
    (pts || []).forEach((p) => {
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
  // Positive distance moves toward the interior of a CCW ring (shrinks it).
  function offsetPolygon(pts, dist) {
    const poly = dedupe(pts);
    if (!(Math.abs(dist) > 1e-9) || poly.length < 3) return poly.slice();
    const sign = signedArea(poly) >= 0 ? 1 : -1;
    const lines = poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      return { px: a.x + (-dy / len) * sign * dist, py: a.y + (dx / len) * sign * dist, dx: dx, dy: dy };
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
  function bounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: maxX - minX, h: maxY - minY };
  }
  function mapPts(pts, fn) { return pts.map(fn); }
  function rot90(pts) { return pts.map((p) => ({ x: -p.y, y: p.x })); }
  function toOrigin(pts) {
    const b = bounds(pts);
    return pts.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY }));
  }

  function applyKerf(part, kerf) {
    const half = (Number(kerf) || 0) / 2;
    if (!(Math.abs(half) > 1e-9)) return part;
    return {
      outline: offsetPolygon(part.outline, -half),
      holes: (part.holes || []).map((h) => offsetPolygon(h, half)),
      mountain: part.mountain, valley: part.valley, labels: part.labels,
      reliefs: part.reliefs, kind: part.kind, name: part.name
    };
  }

  function bendReliefs(fold, thickness) {
    if (!fold || fold.length < 2 || !(thickness > 0)) return [];
    const a = fold[0], b = fold[1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const w = thickness;
    const d = Math.max(thickness * 1.5, thickness);
    function rect(p, dir) {
      const c = { x: p.x + ux * dir * d / 2, y: p.y + uy * dir * d / 2 };
      const hw = w / 2, hd = d / 2;
      return [
        { x: c.x - ux * hd - nx * hw, y: c.y - uy * hd - ny * hw },
        { x: c.x + ux * hd - nx * hw, y: c.y + uy * hd - ny * hw },
        { x: c.x + ux * hd + nx * hw, y: c.y + uy * hd + ny * hw },
        { x: c.x - ux * hd + nx * hw, y: c.y - uy * hd + ny * hw }
      ];
    }
    if (len < d * 2) return [];
    return [rect(a, 1), rect(b, -1)];
  }

  function nest(parts, sheetW, sheetH, gap, rotate) {
    const g = Math.max(0, gap || 0);
    const items = parts.map((p) => {
      const b = bounds(p.outline && p.outline.length ? p.outline : [{ x: 0, y: 0 }, { x: p.w || 0, y: 0 }, { x: p.w || 0, y: p.h || 0 }]);
      return { part: p, w: b.w, h: b.h };
    }).sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h));
    const sheets = [];
    function fresh() { const s = { placed: [], x: g, y: g, rowH: 0 }; sheets.push(s); return s; }
    let sheet = fresh();
    for (let n = 0; n < items.length; n++) {
      const it = items[n];
      const orients = [{ w: it.w, h: it.h, rot: 0 }];
      if (rotate && Math.abs(it.w - it.h) > 1e-6) orients.push({ w: it.h, h: it.w, rot: 90 });
      const fits = orients.filter((o) => o.w + 2 * g <= sheetW + 1e-6 && o.h + 2 * g <= sheetH + 1e-6);
      if (!fits.length) return { sheets: [], utilization: 0, error: 'A part is larger than the sheet' };
      let placed = false;
      function put(o, x, y) {
        sheet.placed.push({ part: it.part, x: x, y: y, w: o.w, h: o.h, rot: o.rot });
        sheet.x = x + o.w + g;
        sheet.rowH = Math.max(sheet.rowH, o.h);
        placed = true;
      }
      for (let i = 0; i < fits.length && !placed; i++) {
        const o = fits[i];
        if (sheet.x + o.w + g <= sheetW + 1e-6 && sheet.y + o.h + g <= sheetH + 1e-6) put(o, sheet.x, sheet.y);
      }
      if (placed) continue;
      const ny = sheet.y + sheet.rowH + g;
      for (let i = 0; i < fits.length && !placed; i++) {
        const o = fits[i];
        if (g + o.w + g <= sheetW + 1e-6 && ny + o.h + g <= sheetH + 1e-6) {
          sheet.y = ny; sheet.rowH = 0; put(o, g, ny);
        }
      }
      if (placed) continue;
      sheet = fresh();
      put(fits[0], g, g);
    }
    const used = sheets.reduce((s, sh) => s + sh.placed.reduce((a, p) => a + p.w * p.h, 0), 0);
    const util = sheets.length ? used / (sheets.length * sheetW * sheetH) : 0;
    return { sheets: sheets, utilization: util, error: '' };
  }

  function overlaps(sheets) {
    for (let s = 0; s < sheets.length; s++) {
      const p = sheets[s].placed;
      for (let i = 0; i < p.length; i++) {
        for (let j = i + 1; j < p.length; j++) {
          const a = p[i], b = p[j];
          const sep = a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6;
          if (!sep) return true;
        }
      }
    }
    return false;
  }

  function tiles(contentW, contentH, pageW, pageH, margin, titleH, overlap) {
    const innerW = pageW - 2 * margin;
    const innerH = pageH - 2 * margin - titleH;
    const stepX = Math.max(0.4, innerW - overlap);
    const stepY = Math.max(0.4, innerH - overlap);
    const nx = Math.max(1, Math.ceil((Math.max(contentW, 0.1) - overlap) / stepX - 1e-9));
    const ny = Math.max(1, Math.ceil((Math.max(contentH, 0.1) - overlap) / stepY - 1e-9));
    const out = [];
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        out.push({ col: x, row: y, x: x * stepX, y: y * stepY, w: innerW, h: innerH, nx: nx, ny: ny, stepX: stepX, stepY: stepY });
      }
    }
    return { tiles: out, innerW: innerW, innerH: innerH, nx: nx, ny: ny };
  }

  function covers(plan, contentW, contentH) {
    let maxX = 0, maxY = 0;
    plan.tiles.forEach((t) => { maxX = Math.max(maxX, t.x + t.w); maxY = Math.max(maxY, t.y + t.h); });
    return maxX + 1e-6 >= contentW && maxY + 1e-6 >= contentH;
  }

  function placePart(placed) {
    let pts = placed.part.outline || [];
    if (placed.rot === 90) pts = rot90(pts);
    pts = toOrigin(pts);
    const shift = (list) => (list || []).map((p) => ({ x: p.x + placed.x, y: p.y + placed.y }));
    const shiftLoop = (loops) => (loops || []).map((loop) => {
      let q = loop;
      if (placed.rot === 90) q = rot90(q);
      const b = bounds(placed.rot === 90 ? rot90(placed.part.outline) : placed.part.outline);
      const origin = toOrigin(placed.rot === 90 ? rot90(loop) : loop.map((p) => ({
        x: p.x - bounds(placed.part.outline).minX,
        y: p.y - bounds(placed.part.outline).minY
      })));
      return shift(placed.rot === 90 ? toOrigin(rot90(loop)) : origin);
    });
    const normList = (list) => (list || []).map((seg) => {
      const src = placed.rot === 90 ? rot90(seg) : seg;
      const base = placed.rot === 90 ? rot90(placed.part.outline) : placed.part.outline;
      const b = bounds(base);
      return src.map((p) => ({ x: p.x - b.minX + placed.x, y: p.y - b.minY + placed.y }));
    });
    return {
      outline: shift(pts),
      holes: normList(placed.part.holes),
      mountain: normList(placed.part.mountain),
      valley: normList(placed.part.valley),
      reliefs: normList(placed.part.reliefs),
      labels: (placed.part.labels || []).map((lb) => {
        const src = placed.rot === 90 ? { x: -lb.y, y: lb.x } : lb;
        const base = placed.rot === 90 ? rot90(placed.part.outline) : placed.part.outline;
        const b = bounds(base);
        return { x: src.x - b.minX + placed.x, y: src.y - b.minY + placed.y, text: lb.text };
      })
    };
  }

  function dxfPolyline(layer, pts, closed) {
    const clean = dedupe(pts);
    if (clean.length < (closed ? 3 : 2)) return '';
    let s = dxfPair(0, 'POLYLINE') + dxfPair(8, layer) + dxfPair(66, '1') + dxfPair(70, closed ? '1' : '0');
    clean.forEach((p) => {
      s += dxfPair(0, 'VERTEX') + dxfPair(8, layer) + dxfPair(10, dxfNum(p.x)) + dxfPair(20, dxfNum(p.y)) + dxfPair(30, '0');
    });
    s += dxfPair(0, 'SEQEND');
    return s;
  }
  function dxfText(layer, x, y, h, text) {
    const safe = String(text || '').replace(/[\r\n]/g, ' ').slice(0, 140);
    return dxfPair(0, 'TEXT') + dxfPair(8, layer) + dxfPair(10, dxfNum(x)) + dxfPair(20, dxfNum(y))
      + dxfPair(40, dxfNum(h)) + dxfPair(1, safe);
  }

  function insunits(unit) {
    if (unit === 'mm') return 4;
    if (unit === 'cm') return 5;
    return 1;
  }

  function dxfDocument(ents, unit) {
    let dxf = '';
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER');
    dxf += dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1009');
    dxf += dxfPair(9, '$INSUNITS') + dxfPair(70, String(insunits(unit)));
    dxf += dxfPair(9, '$MEASUREMENT') + dxfPair(70, unit === 'in' ? '0' : '1');
    dxf += dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES');
    dxf += dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, String(LAYERS.length));
    LAYERS.forEach((layer) => {
      dxf += dxfPair(0, 'LAYER') + dxfPair(2, layer[0]) + dxfPair(70, '0') + dxfPair(62, String(layer[1])) + dxfPair(6, 'CONTINUOUS');
    });
    dxf += dxfPair(0, 'ENDTAB') + dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES');
    dxf += ents;
    dxf += dxfPair(0, 'ENDSEC');
    dxf += dxfPair(0, 'EOF');
    return dxf;
  }

  function scale(p, s) { return { x: p.x * s, y: p.y * s }; }

  function entitiesForLayout(layout, unitScale, sheetW, sheetH) {
    let ents = '';
    const sc = (p) => scale(p, unitScale);
    layout.sheets.forEach((sheet, si) => {
      const oy = si * (sheetH + 1);
      const rect = [
        { x: 0, y: oy }, { x: sheetW, y: oy }, { x: sheetW, y: oy + sheetH }, { x: 0, y: oy + sheetH }
      ].map(sc);
      ents += dxfPolyline('REFERENCE', rect, true);
      (sheet.title || []).forEach((line, i) => {
        ents += dxfText('REFERENCE', 0.15 * unitScale, (oy + sheetH - 0.28 - i * 0.18) * unitScale, 0.12 * unitScale, line);
      });
      sheet.placed.forEach((pl) => {
        const geom = placePart(pl);
        const move = (pts) => pts.map((p) => sc({ x: p.x, y: p.y + oy }));
        ents += dxfPolyline('CUT', move(geom.outline), true);
        geom.holes.forEach((h) => { ents += dxfPolyline('CUT_INNER', move(h), true); });
        geom.reliefs.forEach((h) => { ents += dxfPolyline('CUT_INNER', move(h), true); });
        geom.mountain.forEach((seg) => { ents += dxfPolyline('SCORE_MOUNTAIN', move(seg), false); });
        geom.valley.forEach((seg) => { ents += dxfPolyline('SCORE_VALLEY', move(seg), false); });
        geom.labels.forEach((lb) => {
          const at = sc({ x: lb.x, y: lb.y + oy });
          ents += dxfText('ENGRAVE', at.x, at.y, 0.1 * unitScale, lb.text);
        });
      });
    });
    return ents;
  }

  function svgDocument(layout, unit, unitScale, sheetW, sheetH) {
    const unitName = unit === 'mm' ? 'mm' : unit === 'cm' ? 'cm' : 'in';
    const sc = unitScale;
    let w = 1, h = 1;
    const groups = { CUT: '', CUT_INNER: '', SCORE_MOUNTAIN: '', SCORE_VALLEY: '', ENGRAVE: '', REFERENCE: '' };
    function path(pts, close) {
      if (!pts || pts.length < 2) return '';
      return pts.map((p, i) => (i ? 'L' : 'M') + (p.x * sc).toFixed(3) + ' ' + (-p.y * sc).toFixed(3)).join(' ') + (close ? ' Z' : '');
    }
    layout.sheets.forEach((sheet, si) => {
      const oy = si * (sheetH + 1);
      w = Math.max(w, sheetW * sc);
      h = Math.max(h, (oy + sheetH) * sc);
      groups.REFERENCE += '<path d="' + path([
        { x: 0, y: -oy }, { x: sheetW, y: -oy }, { x: sheetW, y: -(oy + sheetH) }, { x: 0, y: -(oy + sheetH) }
      ], true) + '"/>';
      sheet.placed.forEach((pl) => {
        const geom = placePart(pl);
        const up = (pts) => pts.map((p) => ({ x: p.x, y: p.y + oy }));
        groups.CUT += '<path d="' + path(up(geom.outline), true) + '"/>';
        geom.holes.forEach((loop) => { groups.CUT_INNER += '<path d="' + path(up(loop), true) + '"/>'; });
        geom.reliefs.forEach((loop) => { groups.CUT_INNER += '<path d="' + path(up(loop), true) + '"/>'; });
        geom.mountain.forEach((seg) => { groups.SCORE_MOUNTAIN += '<path d="' + path(up(seg), false) + '"/>'; });
        geom.valley.forEach((seg) => { groups.SCORE_VALLEY += '<path d="' + path(up(seg), false) + '"/>'; });
        geom.labels.forEach((lb) => {
          groups.ENGRAVE += '<text x="' + (lb.x * sc).toFixed(3) + '" y="' + (-(lb.y + oy) * sc).toFixed(3) + '">'
            + String(lb.text).replace(/[&<>]/g, '') + '</text>';
        });
      });
    });
    const colors = {
      CUT: '#ff0000', CUT_INNER: '#ff00ff', SCORE_MOUNTAIN: '#00aa00',
      SCORE_VALLEY: '#0088ff', ENGRAVE: '#333333', REFERENCE: '#888888'
    };
    let body = '';
    Object.keys(groups).forEach((name) => {
      body += '<g id="' + name + '" inkscape:groupmode="layer" inkscape:label="' + name
        + '" fill="none" stroke="' + colors[name] + '" stroke-width="0.2">' + groups[name] + '</g>';
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" '
      + 'width="' + w.toFixed(2) + unitName + '" height="' + h.toFixed(2) + unitName + '" '
      + 'viewBox="0 ' + (-h).toFixed(3) + ' ' + w.toFixed(3) + ' ' + h.toFixed(3) + '">'
      + '<desc>units ' + unitName + ' 1:1</desc>' + body + '</svg>';
  }

  function clipLine(a, b, r) {
    const xmin = r.x, xmax = r.x + r.w, ymin = r.y, ymax = r.y + r.h;
    let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
    const LEFT = 1, RIGHT = 2, BOTTOM = 4, TOP = 8;
    function code(x, y) {
      let c = 0;
      if (x < xmin) c |= LEFT; else if (x > xmax) c |= RIGHT;
      if (y < ymin) c |= BOTTOM; else if (y > ymax) c |= TOP;
      return c;
    }
    let c0 = code(x0, y0), c1 = code(x1, y1);
    for (let n = 0; n < 16; n++) {
      if (!(c0 | c1)) return [{ x: x0, y: y0 }, { x: x1, y: y1 }];
      if (c0 & c1) return null;
      const c = c0 || c1;
      let x, y;
      if (c & TOP) { x = x0 + (x1 - x0) * (ymax - y0) / ((y1 - y0) || 1e-12); y = ymax; }
      else if (c & BOTTOM) { x = x0 + (x1 - x0) * (ymin - y0) / ((y1 - y0) || 1e-12); y = ymin; }
      else if (c & RIGHT) { y = y0 + (y1 - y0) * (xmax - x0) / ((x1 - x0) || 1e-12); x = xmax; }
      else { y = y0 + (y1 - y0) * (xmin - x0) / ((x1 - x0) || 1e-12); x = xmin; }
      if (c === c0) { x0 = x; y0 = y; c0 = code(x0, y0); }
      else { x1 = x; y1 = y; c1 = code(x1, y1); }
    }
    return null;
  }

  return {
    LAYERS: LAYERS,
    offsetPolygon: offsetPolygon,
    bounds: bounds,
    applyKerf: applyKerf,
    bendReliefs: bendReliefs,
    nest: nest,
    overlaps: overlaps,
    tiles: tiles,
    covers: covers,
    placePart: placePart,
    dxfDocument: dxfDocument,
    dxfPolyline: dxfPolyline,
    entitiesForLayout: entitiesForLayout,
    svgDocument: svgDocument,
    clipLine: clipLine,
    insunits: insunits
  };
});
