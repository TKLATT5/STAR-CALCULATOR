// Wires the layered shop exports. Classic DXF and SVG are left alone.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function unlocked(name) {
    return !window.StarExtras || StarExtras.featureUnlocked(name);
  }
  function need(name, reason) {
    if (unlocked(name)) return true;
    if (typeof openPro === 'function') openPro(reason);
    return false;
  }
  function inches(id, fallback) {
    const el = $(id);
    const v = el && el.value !== '' ? +el.value : fallback;
    return (v || 0) / (UNIT_PER_INCH[S.unit] || 1);
  }
  function sheetSize() {
    const id = $('shopStock') ? $('shopStock').value : '24x12';
    if (id === '4x8') return { w: 48, h: 96, label: '4 x 8 ft' };
    if (id === 'laser') return { w: 600 / 25.4, h: 400 / 25.4, label: '600 x 400 mm' };
    if (id === 'custom') return { w: Math.max(1, inches('shopW', 24)), h: Math.max(1, inches('shopH', 12)), label: 'custom' };
    return { w: 24, h: 12, label: '24 x 12 in' };
  }
  function parts() {
    const list = pieceListInches(pieceSizesInches());
    const score = $('craftScore') && $('craftScore').checked;
    const kerf = ($('shopKerfOn') && $('shopKerfOn').checked && unlocked('shopKerf')) ? inches('n-kerf', 0) : 0;
    const reliefOn = $('shopReliefOn') && $('shopReliefOn').checked && unlocked('shopRelief');
    const metal = window.StarJoinery && StarJoinery.materialClass(S.materialId) === 'metal';
    return list.filter((p) => (p.kind === 'kite' || p.kind === 'brace') && p.outline && p.outline.length >= 3).map((p) => {
      const base = p.baseOutline || p.outline;
      const valley = [];
      if (score && p.kind === 'kite' && base.length >= 4 && window.StarCraft) {
        [0, 1].forEach((edge) => {
          const seg = StarCraft.insetSegment(base, edge, 0.06);
          if (seg) valley.push(seg);
        });
      }
      const mountain = p.fold && p.fold.length >= 2 ? [p.fold] : [];
      let reliefs = [];
      if (reliefOn && metal && (S.thickness || 0) > 0 && mountain.length) {
        reliefs = StarShop.bendReliefs(mountain[0], S.thickness);
      }
      return StarShop.applyKerf({
        name: (p.kind === 'brace' ? 'B' : 'K') + p.i,
        kind: p.kind,
        outline: p.outline,
        holes: (p.slots || []).slice(),
        mountain: mountain,
        valley: valley,
        reliefs: reliefs,
        labels: (p.joineryLabels || []).slice()
      }, kerf);
    });
  }
  function title(page, pages, sheetLabel) {
    const name = ($('projectName') && $('projectName').value.trim()) || 'Untitled Star';
    const mat = window.StarMaterials && StarMaterials.get(S.materialId);
    const len = (v) => (isFinite(v) ? (v * (UNIT_PER_INCH[S.unit] || 1)).toFixed(2) + ' ' + S.unit : '—');
    const now = new Date();
    const date = now.getFullYear() + '-'
      + String(now.getMonth() + 1).padStart(2, '0') + '-'
      + String(now.getDate()).padStart(2, '0');
    return [
      name + '  ·  ' + S.points + '-point  ·  ' + (mat ? mat.name : 'no material'),
      'outer ' + len(S.outer) + '  ·  apex ' + len(S.height) + '  ·  thickness ' + len(S.thickness || 0),
      '1:1  ·  ' + S.unit + '  ·  ' + sheetLabel + '  ·  ' + date + '  ·  page ' + page + ' of ' + pages
    ];
  }
  function layout() {
    const made = parts();
    if (!made.length) return { error: 'Adjust the star first', sheets: [] };
    const sheet = sheetSize();
    const gap = Math.max(0, inches('shopGap', 0.25));
    const rotate = $('shopRotate') && $('shopRotate').checked && unlocked('shopNest');
    let packed;
    if (!unlocked('shopNest')) {
      let x = gap;
      let rowH = 0;
      const placed = made.map((part) => {
        const b = StarShop.bounds(part.outline);
        const pl = { part: part, x: x, y: gap, w: b.w, h: b.h, rot: 0 };
        x += b.w + gap;
        rowH = Math.max(rowH, b.h);
        return pl;
      });
      packed = { sheets: [{ placed: placed }], utilization: 0, error: '', sheetW: x + gap, sheetH: rowH + gap * 2 };
    } else {
      packed = StarShop.nest(made, sheet.w, sheet.h, gap, rotate);
      packed.sheetW = sheet.w;
      packed.sheetH = sheet.h;
    }
    if (packed.error) return packed;
    packed.sheets.forEach((sh, i) => { sh.title = title(i + 1, packed.sheets.length, sheet.label); });
    packed.label = sheet.label;
    return packed;
  }
  function usage() {
    const el = $('shopUsage');
    if (!el) return;
    const pack = layout();
    if (pack.error) { el.textContent = pack.error; return; }
    const pct = Math.round(pack.utilization * 1000) / 10;
    el.textContent = pack.sheets.length + ' sheet' + (pack.sheets.length === 1 ? '' : 's')
      + (unlocked('shopNest') ? '  ·  ' + pct + '% of the stock used' : '  ·  nesting is part of Pro, so this is one row');
  }
  function saveDxf() {
    if (!need('shopLayers', 'Layered DXF is part of Star Calculator Pro.')) return;
    const pack = layout();
    if (pack.error) { toast(pack.error); return; }
    const scale = UNIT_PER_INCH[S.unit] || 1;
    const ents = StarShop.entitiesForLayout(pack, scale, pack.sheetW, pack.sheetH);
    const dxf = StarShop.dxfDocument(ents, S.unit);
    download('star-shop-' + S.points + 'pt.dxf', dxf, 'application/dxf');
    toast('Layered DXF (' + S.unit + ')');
  }
  function saveSvg() {
    if (!need('shopLayers', 'Layered SVG is part of Star Calculator Pro.')) return;
    const pack = layout();
    if (pack.error) { toast(pack.error); return; }
    const svg = StarShop.svgDocument(pack, S.unit, UNIT_PER_INCH[S.unit] || 1, pack.sheetW, pack.sheetH);
    download('star-shop-' + S.points + 'pt.svg', svg, 'image/svg+xml');
    toast('Layered SVG (' + S.unit + ')');
  }
  function drawTitle(doc, lines, pageW) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(40);
    lines.forEach((line, i) => doc.text(line, 0.4, 0.28 + i * 0.16));
    doc.setDrawColor(160);
    doc.setLineWidth(0.01);
    doc.line(0.4, 0.78, pageW - 0.4, 0.78);
    doc.setTextColor(0);
  }
  // Dash is set first, then the stroke color, then the line. jsPDF keeps the
  // previous color space (a gray "0 G") if the color is written before the dash,
  // which painted every other mountain score black.
  function stroke(doc, pts, color, dash, width) {
    if (!pts || pts.length < 2) return;
    doc.setLineWidth(width || 0.012);
    doc.setLineDashPattern(dash && dash.length ? dash : [], 0);
    doc.setDrawColor(color[0], color[1], color[2]);
    for (let i = 0; i < pts.length - 1; i++) {
      doc.setDrawColor(color[0], color[1], color[2]);
      doc.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    }
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(0, 0, 0);
  }
  function pageGeom(doc, geom, map) {
    const cut = geom.outline.map(map);
    stroke(doc, cut.concat([cut[0]]), [0, 0, 0], null);
    geom.holes.forEach((h) => { const q = h.map(map); stroke(doc, q.concat([q[0]]), [160, 0, 160], null); });
    geom.reliefs.forEach((h) => { const q = h.map(map); stroke(doc, q.concat([q[0]]), [160, 0, 160], null); });
    geom.mountain.forEach((seg) => stroke(doc, seg.map(map), [20, 140, 50], [0.08, 0.05], 0.016));
    geom.valley.forEach((seg) => stroke(doc, seg.map(map), [20, 80, 180], [0.1, 0.04, 0.02, 0.04], 0.012));
  }
  function widePdf() {
    if (!need('shopWide', 'Wide-format printing is part of Star Calculator Pro.')) return;
    const pack = layout();
    if (pack.error) { toast(pack.error); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: [Math.max(pack.sheetW + 0.2, 4), Math.max(pack.sheetH + 1.1, 4)] });
    pack.sheets.forEach((sheet, i) => {
      if (i) doc.addPage([Math.max(pack.sheetW + 0.2, 4), Math.max(pack.sheetH + 1.1, 4)]);
      const pageW = doc.internal.pageSize.getWidth();
      drawTitle(doc, title(i + 1, pack.sheets.length, pack.label), pageW);
      sheet.placed.forEach((pl) => {
        const geom = StarShop.placePart(pl);
        pageGeom(doc, geom, (p) => ({ x: 0.3 + p.x, y: 0.95 + p.y }));
      });
    });
    doc.save('star-wide.pdf');
    toast('Wide-format PDF, 1:1');
  }
  function tiledPdf() {
    if (!need('shopWide', 'Tiled printing is part of Star Calculator Pro.')) return;
    const pack = layout();
    if (pack.error) { toast(pack.error); return; }
    const paperId = $('tilePaper') && $('tilePaper').value === 'a4' ? 'a4' : 'letter';
    const spec = StarExtras.paperSpec(paperId);
    const pageW = spec.w, pageH = spec.h;
    const margin = 0.4, titleH = 0.85, overlap = 0.5;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: spec.format });
    const geoms = [];
    pack.sheets.forEach((sheet, si) => {
      const oy = si * (pack.sheetH + 1);
      sheet.placed.forEach((pl) => {
        const g = StarShop.placePart(pl);
        const lift = (pts) => pts.map((p) => ({ x: p.x, y: p.y + oy }));
        geoms.push({
          outline: lift(g.outline),
          holes: g.holes.map(lift),
          reliefs: g.reliefs.map(lift),
          mountain: g.mountain.map(lift),
          valley: g.valley.map(lift)
        });
      });
    });
    let maxX = 0.5, maxY = 0.5;
    pack.sheets.forEach((sheet, si) => {
      const oy = si * (pack.sheetH + 1);
      sheet.placed.forEach((pl) => {
        maxX = Math.max(maxX, pl.x + pl.w + 0.2);
        maxY = Math.max(maxY, oy + pl.y + pl.h + 0.2);
      });
    });
    const full = StarShop.tiles(maxX, maxY, pageW, pageH, margin, titleH, overlap);
    full.tiles.forEach((tile, i) => {
      if (i) doc.addPage(spec.format);
      drawTitle(doc, title(i + 1, full.tiles.length, pack.label + '  ·  tile ' + (tile.col + 1) + ',' + (tile.row + 1)), pageW);
      const ox = margin, oy = titleH + 0.15;
      const win = { x: tile.x, y: tile.y, w: tile.w, h: tile.h };
      function mapSeg(a, b, color, dash, width) {
        const hit = StarShop.clipLine(a, b, win);
        if (!hit) return;
        doc.setLineWidth(width || 0.012);
        doc.setLineDashPattern(dash && dash.length ? dash : [], 0);
        doc.setDrawColor(color[0], color[1], color[2]);
        doc.line(ox + hit[0].x - tile.x, oy + hit[0].y - tile.y, ox + hit[1].x - tile.x, oy + hit[1].y - tile.y);
      }
      geoms.forEach((g) => {
        const loops = [g.outline].concat(g.holes, g.reliefs);
        loops.forEach((loop, li) => {
          const color = li === 0 ? [0, 0, 0] : [160, 0, 160];
          for (let k = 0; k < loop.length; k++) mapSeg(loop[k], loop[(k + 1) % loop.length], color, null, 0.014);
        });
        g.mountain.forEach((seg) => mapSeg(seg[0], seg[1], [20, 140, 50], [0.08, 0.05], 0.016));
        g.valley.forEach((seg) => mapSeg(seg[0], seg[1], [20, 80, 180], [0.1, 0.04, 0.02, 0.04], 0.012));
        doc.setLineDashPattern([], 0);
        doc.setDrawColor(0, 0, 0);
      });
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(180);
      const x0 = ox, y0 = oy, x1 = ox + tile.w, y1 = oy + tile.h;
      [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach((c) => {
        doc.line(c[0] - 0.12, c[1], c[0] + 0.12, c[1]);
        doc.line(c[0], c[1] - 0.12, c[0], c[1] + 0.12);
      });
      const cell = 0.16;
      const mapX = pageW - margin - full.nx * cell - 0.05;
      const mapY = 0.22;
      for (let r = 0; r < full.ny; r++) {
        for (let c = 0; c < full.nx; c++) {
          doc.setDrawColor(80);
          if (c === tile.col && r === tile.row) doc.setFillColor(255, 176, 0);
          else doc.setFillColor(255, 255, 255);
          doc.rect(mapX + c * cell, mapY + r * cell, cell - 0.02, cell - 0.02, 'FD');
        }
      }
    });
    doc.save('star-tiled-' + paperId + '.pdf');
    toast('Tiled PDF, ' + full.tiles.length + ' pages');
  }
  if ($('btnShopDxf')) $('btnShopDxf').onclick = saveDxf;
  if ($('btnShopSvg')) $('btnShopSvg').onclick = saveSvg;
  if ($('btnWide')) $('btnWide').onclick = widePdf;
  if ($('btnTile')) $('btnTile').onclick = tiledPdf;
  function syncShop() {
    const badge = $('shopBadge');
    if (badge) badge.hidden = unlocked('shopLayers');
    if ($('shopKerfOn')) $('shopKerfOn').disabled = !unlocked('shopKerf');
    if ($('shopReliefOn')) $('shopReliefOn').disabled = !unlocked('shopRelief');
    try { usage(); } catch (err) { /* the star may not be ready */ }
  }
  if (typeof refresh === 'function') {
    const prev = refresh;
    refresh = function () {
      const out = prev.apply(this, arguments);
      syncShop();
      return out;
    };
  }
  syncShop();
  window.StarShopUI = { layout: layout, parts: parts };
})();
