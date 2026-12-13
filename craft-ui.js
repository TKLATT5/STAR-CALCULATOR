// Trace templates, hand sheets, and the assembly guide.
// The existing 1:1 template button is left alone.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const BAND = 0.26;
  const GUTTER = 0.4;
  const CONTENT_TOP = 1.52;

  function unlocked(name) {
    return !window.StarExtras || StarExtras.featureUnlocked(name);
  }
  function need(name, reason) {
    if (unlocked(name)) return true;
    if (typeof openPro === 'function') openPro(reason);
    return false;
  }
  function copyPts(pts) {
    return (pts || []).map((p) => ({ x: p.x, y: p.y }));
  }
  function bounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { minX: minX, minY: minY, w: maxX - minX, h: maxY - minY };
  }
  function tooThick() {
    toast('This board is thicker than the panel, so the flat kite has no width. Use a thinner sheet or a wider star.');
  }
  function tabInches() {
    const m = UNIT_PER_INCH[S.unit] || 1;
    const el = $('n-tabW');
    const shown = el && +el.value > 0 ? +el.value : 0.6 * m;
    return shown / m;
  }
  function taperDeg() {
    const el = $('n-tabTaper');
    return el && el.value !== '' ? +el.value : 15;
  }

  let tabShownUnit = 'in';
  function syncTabField() {
    const el = $('n-tabW');
    if (!el || S.unit === tabShownUnit || document.activeElement === el) return;
    const from = UNIT_PER_INCH[tabShownUnit] || 1;
    const inches = (+el.value > 0 ? +el.value : 0.6) / from;
    const m = UNIT_PER_INCH[S.unit] || 1;
    el.value = (inches * m).toFixed(S.unit === 'mm' ? 1 : 2);
    tabShownUnit = S.unit;
  }
  function syncBadges() {
    const flute = $('fluteBadge');
    const asm = $('assemblyBadge');
    if (flute) flute.hidden = unlocked('craftFlute');
    if (asm) asm.hidden = unlocked('craftAssembly');
  }

  function buildPanels() {
    const sz = pieceSizesInches();
    const raw = pieceListInches(sz).filter((p) => p.kind === 'kite' && p.outline && p.outline.length >= 3);
    const labels = StarCraft.labelKites(raw.length);
    const joineryOn = $('craftJoinery') && $('craftJoinery').checked;
    const tabsOn = $('craftTabs') && $('craftTabs').checked && !joineryOn;
    const scoresOn = $('craftScore') && $('craftScore').checked;
    const widthIn = tabInches();
    const taper = taperDeg();
    const offset = scoresOn ? StarCraft.scoreOffsetInches(S.thickness || 0) : 0;
    const valleyDist = scoresOn ? Math.max(offset, 0.06) : 0;
    const kites = raw.map((pc, i) => {
      const outline = copyPts(pc.baseOutline || pc.outline);
      const lab = labels[i] || labels[0];
      const fold0 = pc.fold ? copyPts(pc.fold) : (sz.kiteFold ? copyPts(sz.kiteFold) : null);
      const fold = scoresOn && fold0 ? StarCraft.scoreShift(fold0, outline, offset) : (scoresOn ? fold0 : null);
      const valleys = [];
      if (scoresOn && outline.length >= 4) {
        [lab.receiveEdge, lab.tabEdge].forEach((edge) => {
          const seg = StarCraft.insetSegment(outline, edge, valleyDist);
          if (seg) valleys.push(seg);
        });
      }
      let cut = joineryOn && pc.baseOutline ? copyPts(pc.outline) : outline;
      let tab = null;
      if (tabsOn && outline.length >= 4) {
        tab = StarCraft.glueTab(outline, lab.tabEdge, widthIn, Math.max(0.35, widthIn * 0.75), taper);
        cut = outline.slice(0, lab.tabEdge + 1).concat(tab, outline.slice(lab.tabEdge + 1));
      }
      const box = bounds(cut);
      return {
        kind: 'kite', i: i + 1, w: box.w, h: box.h,
        outline: cut, base: outline, fold: fold, valleys: valleys,
        tab: tab, label: lab, rot: 0, large: box.w >= 1.15 && box.h >= 1.45,
        slots: pc.slots || null, joineryFolds: pc.joineryFolds || null,
        joineryLabels: pc.joineryLabels || null, joineryRole: pc.joineryRole || null
      };
    });
    const braces = pieceListInches(sz).filter((p) => p.kind === 'brace' && p.outline && p.outline.length >= 3).map((pc, i) => {
      const outline = copyPts(pc.outline);
      const box = bounds(outline);
      return {
        kind: 'brace', i: i + 1, w: box.w, h: box.h,
        outline: outline, base: outline, fold: null, valleys: [],
        tab: null, label: null, rot: 0, large: false
      };
    }).filter((p) => p.w > 0.04 && p.h > 0.04);
    return kites.concat(braces);
  }

  function foldsOf(panel) {
    const folds = [];
    if (panel.fold) folds.push(panel.fold);
    (panel.valleys || []).forEach((seg) => folds.push(seg));
    return folds;
  }

  const layout = { texts: [] };
  let layoutPage = 1;
  function resetLayout() { layout.texts = []; layoutPage = 1; }
  function textSize(doc, text, size) {
    doc.setFontSize(size);
    return { w: doc.getTextWidth(text), h: size / 72 * 1.2 };
  }
  function rectFor(doc, text, x, y, size, align) {
    const dim = textSize(doc, text, size);
    let left = x;
    if (align === 'center') left = x - dim.w / 2;
    else if (align === 'right') left = x - dim.w;
    return { text: text, x: left, y: y - dim.h, w: dim.w, h: dim.h, page: layoutPage };
  }
  function hits(a, b, gap) {
    const g = gap == null ? 0.02 : gap;
    return a.x < b.x + b.w + g && a.x + a.w + g > b.x && a.y < b.y + b.h + g && a.y + a.h + g > b.y;
  }
  function clearOf(r, bounds) {
    if (bounds) {
      if (r.x < bounds.x || r.y < bounds.y || r.x + r.w > bounds.x + bounds.w || r.y + r.h > bounds.y + bounds.h) return false;
    }
    return !layout.texts.some((p) => p.page === r.page && hits(r, p, 0.02));
  }
  function commit(doc, text, x, y, size, align, bounds) {
    const prefer = rectFor(doc, text, x, y, size, align);
    const shifts = [{ dx: 0, dy: 0 }];
    for (let ring = 1; ring <= 5; ring++) {
      const d = ring * 0.07;
      shifts.push({ dx: 0, dy: -d }, { dx: 0, dy: d }, { dx: d, dy: 0 }, { dx: -d, dy: 0 });
    }
    for (let s = 0; s < shifts.length; s++) {
      const at = rectFor(doc, text, x + shifts[s].dx, y + shifts[s].dy, size, align);
      if (!clearOf(at, bounds)) continue;
      doc.setFontSize(size);
      doc.text(text, x + shifts[s].dx, y + shifts[s].dy, align ? { align: align } : undefined);
      layout.texts.push(at);
      return true;
    }
    return false;
  }
  function reserve(r) {
    r.page = layoutPage;
    layout.texts.push(r);
  }

  function drawArrow(doc, x1, y1, x2, y2) {
    doc.line(x1, y1, x2, y2);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const ah = 0.07;
    doc.line(x2, y2, x2 - ah * Math.cos(ang - 0.45), y2 - ah * Math.sin(ang - 0.45));
    doc.line(x2, y2, x2 - ah * Math.cos(ang + 0.45), y2 - ah * Math.sin(ang + 0.45));
  }

  function drawScaleSquare(doc, x, y) {
    doc.setDrawColor(0);
    doc.setLineWidth(0.016);
    doc.setLineDashPattern([], 0);
    doc.line(x, y, x + 1, y);
    doc.line(x + 1, y, x + 1, y + 1);
    doc.line(x + 1, y + 1, x, y + 1);
    doc.line(x, y + 1, x, y);
    reserve({ text: '', x: x, y: y, w: 1, h: 1 });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0);
    commit(doc, '1.00 in square', x, y + 1.16, 7, null, null);
  }

  function drawLegend(doc, x, y, scoresOn) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0);
    doc.setLineWidth(0.018);
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(0);
    doc.line(x, y, x + 0.32, y);
    commit(doc, 'Cut', x + 0.38, y + 0.03, 7, null, null);
    if (!scoresOn) return;
    doc.setDrawColor(20, 90, 40);
    doc.setLineDashPattern([0.08, 0.05], 0);
    doc.line(x + 0.85, y, x + 1.17, y);
    commit(doc, 'Mountain', x + 1.23, y + 0.03, 7, null, null);
    doc.setDrawColor(30, 70, 160);
    doc.setLineDashPattern([0.1, 0.03, 0.02, 0.03], 0);
    doc.line(x + 2.15, y, x + 2.47, y);
    commit(doc, 'Valley', x + 2.53, y + 0.03, 7, null, null);
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(0);
  }

  function drawPanel(doc, panel, ox, oy, slot, opts) {
    const cut = panel.outline;
    const t = ((panel.rot || 0) * Math.PI) / 180;
    const c = Math.cos(t), s = Math.sin(t);
    const rp = (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const all = cut.map(rp);
    let mnx = Infinity, mny = Infinity;
    all.forEach((p) => { mnx = Math.min(mnx, p.x); mny = Math.min(mny, p.y); });
    const PG = (p) => {
      const r = rp(p);
      return [ox + (r.x - mnx), oy + (r.y - mny)];
    };
    const name = (panel.kind === 'brace' ? 'B' : 'K') + panel.i;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0);
    commit(doc, name, ox + panel.w / 2, oy - 0.1, 8, 'center', {
      x: slot.x - 0.16, y: slot.y, w: slot.w + 0.32, h: BAND
    });

    doc.setDrawColor(0);
    doc.setLineWidth(0.018);
    doc.setLineDashPattern([], 0);
    for (let i = 0; i < cut.length; i++) {
      const a = PG(cut[i]);
      const b = PG(cut[(i + 1) % cut.length]);
      doc.line(a[0], a[1], b[0], b[1]);
    }
    if (panel.slots) {
      doc.setDrawColor(0);
      doc.setLineWidth(0.014);
      doc.setLineDashPattern([], 0);
      panel.slots.forEach((loop) => {
        for (let i = 0; i < loop.length; i++) {
          const a = PG(loop[i]);
          const b = PG(loop[(i + 1) % loop.length]);
          doc.line(a[0], a[1], b[0], b[1]);
        }
      });
    }
    if (panel.joineryFolds) {
      doc.setDrawColor(20, 90, 40);
      doc.setLineDashPattern([0.05, 0.04], 0);
      panel.joineryFolds.forEach((seg) => {
        const a = PG(seg[0]);
        const b = PG(seg[1]);
        doc.line(a[0], a[1], b[0], b[1]);
      });
      doc.setLineDashPattern([], 0);
    }
    if (panel.joineryLabels) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0);
      panel.joineryLabels.forEach((lb) => {
        const at = PG(lb);
        commit(doc, lb.text, at[0], at[1], 6, 'center', null);
      });
    }
    if (opts.scores && panel.fold && panel.fold.length >= 2) {
      doc.setLineWidth(0.016);
      doc.setLineDashPattern([0.08, 0.05], 0);
      doc.setDrawColor(20, 140, 50);
      const a = PG(panel.fold[0]);
      const b = PG(panel.fold[1]);
      doc.line(a[0], a[1], b[0], b[1]);
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(0, 0, 0);
    }
    if (opts.scores && panel.valleys) {
      doc.setLineWidth(0.012);
      doc.setLineDashPattern([0.1, 0.03, 0.02, 0.03], 0);
      doc.setDrawColor(20, 80, 180);
      panel.valleys.forEach((seg) => {
        const a = PG(seg[0]);
        const b = PG(seg[1]);
        doc.line(a[0], a[1], b[0], b[1]);
      });
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(0, 0, 0);
    }
    doc.setDrawColor(0, 0, 0);

    const base = panel.base;
    if (panel.kind === 'kite' && base.length >= 4) {
      let cx = 0, cy = 0;
      base.forEach((p) => { cx += p.x; cy += p.y; });
      cx /= base.length;
      cy /= base.length;
      const tip = base[3];
      const rdx = tip.x - cx, rdy = tip.y - cy;
      const rl = Math.hypot(rdx, rdy) || 1;
      const px = -rdy / rl * 0.14, py = rdx / rl * 0.14;
      const from = PG({ x: cx + rdx * 0.62 + px, y: cy + rdy * 0.62 + py });
      const to = PG({ x: cx + rdx * 0.9 + px, y: cy + rdy * 0.9 + py });
      doc.setLineWidth(0.008);
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(40, 40, 40);
      drawArrow(doc, from[0], from[1], to[0], to[1]);
      if (opts.flute && panel.fold && panel.fold.length >= 2) {
        const a = panel.fold[0], b = panel.fold[1];
        const vx = b.x - a.x, vy = b.y - a.y;
        const len = Math.hypot(vx, vy) || 1;
        const ux = vx / len, uy = vy / len;
        const span = Math.min(0.42, len * 0.28);
        const left = { x: -uy, y: ux };
        let shift = 0.13;
        let mid = { x: cx + left.x * shift, y: cy + left.y * shift };
        if (!StarCraft.pointInPoly(base, mid)) {
          shift = -shift;
          mid = { x: cx + left.x * shift, y: cy + left.y * shift };
        }
        if (!StarCraft.pointInPoly(base, mid)) mid = { x: cx, y: cy };
        const p0 = PG({ x: mid.x - ux * span, y: mid.y - uy * span });
        const p1 = PG({ x: mid.x + ux * span, y: mid.y + uy * span });
        doc.setDrawColor(180, 90, 0);
        doc.setLineWidth(0.012);
        drawArrow(doc, p0[0], p0[1], p1[0], p1[1]);
      }
      doc.setDrawColor(0);
      doc.setTextColor(0);
      if (panel.large) {
        const pad = {
          x: slot.x - 0.16, y: slot.y, w: slot.w + 0.32, h: slot.h + 0.08
        };
        doc.setFont('helvetica', 'bold');
        const lab = panel.label;
        const edges = [
          { i: lab.receiveEdge, text: lab.receiveLetter },
          { i: lab.tabEdge, text: panel.tab ? '' : lab.tabLetter },
          { i: 2, text: 'rim' },
          { i: 3, text: 'rim' }
        ];
        edges.forEach((e) => {
          if (!e.text) return;
          if (panel.slots && (e.i === 0 || e.i === 1)) return;
          const a = base[e.i], b = base[(e.i + 1) % base.length];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 0.45) return;
          const n = StarCraft.outwardNormal(base, e.i);
          const at = PG({ x: (a.x + b.x) / 2 + n.x * 0.14, y: (a.y + b.y) / 2 + n.y * 0.14 });
          commit(doc, e.text, at[0], at[1], 7, 'center', pad);
        });
        if (panel.tab) {
          let tx = 0, ty = 0;
          panel.tab.forEach((p) => { tx += p.x; ty += p.y; });
          tx /= panel.tab.length;
          ty /= panel.tab.length;
          const at = PG({ x: tx, y: ty });
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(0);
          commit(doc, 'tab ' + lab.tabLetter, at[0], at[1], 6, 'center', pad);
        }
      }
    }
  }

  function pageHeader(doc, spec, pageNo, pageCount, scoresOn) {
    layoutPage = pageNo;
    const M = 0.45;
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0);
    commit(doc, 'STAR CALCULATOR — TRACE TEMPLATE', M, 0.32, 11, null, null);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(80);
    const name = ($('projectName') && $('projectName').value.trim()) || 'Untitled Star';
    const sub = name + '  ·  ' + S.points + '-point  ·  ' + spec.label + '  ·  page ' + pageNo + ' of ' + pageCount;
    const line = doc.splitTextToSize(sub, pageW - M - 1.85)[0];
    commit(doc, line, M, 0.48, 8, null, null);
    doc.setTextColor(150, 40, 40);
    doc.setFont('helvetica', 'bold');
    commit(doc, 'PRINT AT 100% — the square is exactly 1.00 inch.', M, 0.66, 8, null, null);
    doc.setTextColor(0);
    doc.setFont('helvetica', 'normal');
    drawLegend(doc, M, 0.88, scoresOn);
    drawScaleSquare(doc, pageW - M - 1.15, 0.18);
  }

  function keyContent(panels, scoresOn, fluteOn) {
    const kites = panels.filter((p) => p.kind === 'kite');
    const intro = [];
    intro.push(scoresOn
      ? 'Dashed green is the mountain score. Dash-dot blue is a valley score. Solid is a cut.'
      : 'Solid lines are cuts. Turn on score lines to print mountain and valley scores.');
    intro.push('The black arrow points at the outer tip.'
      + (fluteOn ? ' The orange arrow is the flute; run the corrugation with that arrow.' : ''));
    intro.push(kites.some((p) => p.slots)
      ? 'Tabs and slots replace glue. The letter on a tab matches the slot it enters.'
      : 'Each seam has one glue tab. The letter on the tab matches the letter on the next kite.');
    const braces = panels.filter((p) => p.kind === 'brace');
    if (braces.length) {
      intro.push('Braces B' + braces[0].i + ' through B' + braces[braces.length - 1].i + ' use base B to D and sit under that kite’s ridge.');
    }
    const off = scoresOn ? StarCraft.scoreOffsetInches(S.thickness || 0) : 0;
    if (off > 0) intro.push('Thick board: the mountain score is shifted ' + off.toFixed(3) + ' in toward the inside of each kite.');
    const rows = kites.map((p) => {
      const next = (p.i % kites.length) + 1;
      const prev = ((p.i + kites.length - 2) % kites.length) + 1;
      if (p.slots) {
        const how = p.joineryRole && p.joineryRole.flagged ? 'flagged open'
          : (p.joineryRole && p.joineryRole.forced ? 'bend-over close' : (p.joineryRole && p.joineryRole.style) || 'straight');
        return 'K' + p.i + ' tab ' + p.label.tabLetter + ' into K' + next + ' slot ' + p.label.tabLetter + ' (' + how + ')';
      }
      return 'K' + p.i + '  tab ' + p.label.tabLetter + ' to K' + next
        + '    receives ' + p.label.receiveLetter + ' from K' + prev;
    });
    return { intro: intro, rows: rows };
  }

  function drawKeyPage(doc, spec, content, pageNo, pageCount, scoresOn) {
    doc.addPage();
    pageHeader(doc, spec, pageNo, pageCount, scoresOn);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0);
    commit(doc, 'Edge key', 0.45, CONTENT_TOP, 11, null, null);
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    let y = CONTENT_TOP + 0.26;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    content.intro.forEach((line) => {
      doc.splitTextToSize(line, pageW - 0.9).forEach((part) => {
        if (y > pageH - 0.45) return;
        commit(doc, part, 0.45, y, 8, null, null);
        y += 0.18;
      });
    });
    y += 0.08;
    const colW = (pageW - 1.15) / 2;
    const perCol = Math.ceil(content.rows.length / 2) || 1;
    content.rows.forEach((line, i) => {
      const col = i < perCol ? 0 : 1;
      const row = i < perCol ? i : i - perCol;
      const x = 0.45 + col * (colW + 0.25);
      doc.setFontSize(8);
      const parts = doc.splitTextToSize(line, colW - 0.08);
      parts.forEach((part, pi) => {
        const yy = y + row * 0.36 + pi * 0.16;
        if (yy > pageH - 0.4) return;
        commit(doc, part, x, yy, 8, null, null);
      });
    });
  }

  function tracePdf() {
    if (!need('craftBasics', 'Score lines, edge labels, and glue tabs are part of Star Calculator Pro.')) return;
    const sz = pieceSizesInches();
    if (!sz || !isFinite(sz.kiteW) || sz.kiteW <= 0.02) { tooThick(); return; }
    const panels = buildPanels();
    const kites = panels.filter((p) => p.kind === 'kite');
    if (!kites.length) { toast('Adjust the star first'); return; }
    const scoresOn = !!($('craftScore') && $('craftScore').checked);
    const fluteOn = scoresOn && unlocked('craftFlute');
    const paperId = StarExtras.selectedPaper();
    const spec = StarExtras.paperSpec(paperId);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: spec.format });
    try { doc.viewerPreferences({ PrintScaling: 'None' }); } catch (err) {}
    resetLayout();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const packW = pageW - 0.9;
    const packH = pageH - CONTENT_TOP - 0.4;
    const pages = [];
    let cur = { items: [], x: 0, y: 0, rowH: 0 };
    pages.push(cur);
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      let pw = p.w, ph = p.h, rot = 0;
      if (pw > packW + 1e-6 && ph <= packW + 1e-6) { rot = 90; pw = p.h; ph = p.w; }
      const slotW = pw;
      const slotH = ph + BAND;
      if (slotW > packW + 1e-6 || slotH > packH + 1e-6) { toast('A piece is too long for this page'); return; }
      if (cur.x > 0 && cur.x + slotW > packW) { cur.y += cur.rowH + GUTTER; cur.x = 0; cur.rowH = 0; }
      if (cur.y > 0 && cur.y + slotH > packH) { cur = { items: [], x: 0, y: 0, rowH: 0 }; pages.push(cur); }
      cur.items.push(Object.assign({}, p, { x: cur.x, y: cur.y, w: pw, h: ph, rot: rot, slotW: slotW, slotH: slotH }));
      cur.x += slotW + GUTTER;
      cur.rowH = Math.max(cur.rowH, slotH);
    }
    const pageCount = pages.length + 1;
    pages.forEach((page, pi) => {
      if (pi > 0) doc.addPage();
      pageHeader(doc, spec, pi + 1, pageCount, scoresOn);
      page.items.forEach((pc) => {
        const slot = {
          x: 0.45 + pc.x,
          y: CONTENT_TOP + pc.y,
          w: pc.slotW,
          h: pc.slotH
        };
        drawPanel(doc, pc, slot.x, slot.y + BAND, slot, { scores: scoresOn, flute: fluteOn });
      });
    });
    drawKeyPage(doc, spec, keyContent(panels, scoresOn, fluteOn), pageCount, pageCount, scoresOn);
    const sample = kites[0];
    const warn = fluteOn ? StarCraft.fluteWarning(foldsOf(sample)) : '';
    if (fluteOn && $('fluteNote')) {
      $('fluteNote').textContent = warn || 'Align the flute with the orange arrow so the mountain fold runs with the corrugation.';
    }
    StarCraft.lastLayout = { texts: layout.texts.slice(), pages: pageCount };
    try { doc.save('star-trace_' + spec.format + '.pdf'); }
    catch (err) { toast('Download blocked'); return; }
    toast('Trace template: ' + pageCount + ' page' + (pageCount > 1 ? 's' : ''));
  }

  function handPdf() {
    if (!need('craftBasics', 'The measurement sheet is part of Star Calculator Pro.')) return;
    const sz = pieceSizesInches();
    if (!sz || !isFinite(sz.kiteW) || sz.kiteW <= 0.02) { tooThick(); return; }
    const w = wedgeGeometry();
    if (!w) { toast('Adjust the star first'); return; }
    const unit = S.unit;
    const m = UNIT_PER_INCH[unit] || 1;
    const tabsOn = $('craftTabs') && $('craftTabs').checked;
    const scaled = {
      ZB: w.ZB * m, ZC: w.ZC * m, ZD: w.ZD * m, BC: w.BC * m, CD: w.CD * m, BD: w.BD * m,
      angZ: w.angZ, angC: w.angC, angB: w.angB, angD: w.angD,
      flat: w.flat, count: S.points
    };
    const steps = StarCraft.handSteps(scaled, unit, {
      scoreOffset: StarCraft.scoreOffsetInches(S.thickness || 0) * m,
      tabWidth: tabsOn ? tabInches() * m : 0,
      taper: taperDeg(),
      braceH: sz.braceH * m
    });
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: 'letter' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Lay this out with a ruler and a protractor', 0.55, 0.55);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const intro = doc.splitTextToSize('Units are ' + unit + '. Every kite of this star matches this one panel. A compass can transfer a length.', 7.4);
    doc.text(intro, 0.55, 0.82);
    let y = 0.95 + intro.length * 0.2;
    steps.forEach((line, i) => {
      doc.setFontSize(11);
      const parts = doc.splitTextToSize(line, 6.9);
      const h = 0.18 + parts.length * 0.2;
      if (y + h > 10.4) { doc.addPage(); y = 0.6; }
      doc.setFont('helvetica', 'bold');
      doc.text(String(i + 1), 0.55, y);
      doc.setFont('helvetica', 'normal');
      doc.text(parts, 0.9, y);
      y += h;
    });
    try { doc.save('star-hand-layout.pdf'); }
    catch (err) { toast('Download blocked'); return; }
    toast('Measurement sheet ready');
  }

  function drawJoin(doc, x, y, left, right, letter) {
    doc.setDrawColor(0);
    doc.setLineWidth(0.012);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.rect(x, y, 0.85, 0.36);
    doc.text(left, x + 0.42, y + 0.23, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(letter, x + 1.05, y + 0.23, { align: 'center' });
    doc.line(x + 0.9, y + 0.18, x + 1.35, y + 0.18);
    doc.line(x + 1.28, y + 0.14, x + 1.35, y + 0.18);
    doc.line(x + 1.28, y + 0.22, x + 1.35, y + 0.18);
    doc.rect(x + 1.45, y, 0.85, 0.36);
    doc.setFont('helvetica', 'bold');
    doc.text(right, x + 1.87, y + 0.23, { align: 'center' });
  }

  function assemblyPdf() {
    if (!need('craftAssembly', 'The assembly guide is part of Star Calculator Pro.')) return;
    const n = S.points;
    const joineryOn = $('craftJoinery') && $('craftJoinery').checked && window.StarJoineryUI;
    const steps = joineryOn ? StarJoineryUI.steps(n) : StarCraft.assemblySteps(n);
    const labels = StarCraft.labelKites(n);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'in', format: 'letter' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Assembly', 0.55, 0.5);
    const v = starVerts(S.points, S.outer, S.inner, S.rot);
    let maxR = 1;
    v.forEach((p) => { maxR = Math.max(maxR, Math.hypot(p.x, p.y)); });
    const sc = 0.85 / maxR;
    const ox = 6.55, oy = 1.55;
    doc.setLineWidth(0.012);
    doc.setDrawColor(0);
    for (let i = 0; i < v.length; i++) {
      const a = v[i], b = v[(i + 1) % v.length];
      doc.line(ox + a.x * sc, oy - a.y * sc, ox + b.x * sc, oy - b.y * sc);
    }
    doc.setFontSize(8);
    doc.text('K1', ox + v[0].x * sc + 0.06, oy - v[0].y * sc);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Close the shell in this order. Each diagram is one seam.', 0.55, 0.78);
    let y = 2.6;
    steps.forEach((line, i) => {
      const seamAt = joineryOn ? 1 : 2;
      const glue = i >= seamAt && i < seamAt + n;
      const block = glue ? 0.72 : 0.42;
      if (y + block > 10.35) { doc.addPage(); y = 0.6; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(String(i + 1), 0.55, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(doc.splitTextToSize(line, 7.2), 0.9, y);
      if (glue) {
        const k = labels[i - seamAt];
        const next = (k.index % n) + 1;
        drawJoin(doc, 0.9, y + 0.14, 'K' + k.index, 'K' + next, k.tabLetter);
      }
      y += block;
    });
    try { doc.save('star-assembly.pdf'); }
    catch (err) { toast('Download blocked'); return; }
    toast('Assembly guide ready');
  }

  function fluteNote() {
    if (!need('craftFlute', 'Flute direction is part of Star Calculator Pro.')) return;
    const sz = pieceSizesInches();
    if (!sz || !isFinite(sz.kiteW) || sz.kiteW <= 0.02) { tooThick(); return; }
    const panels = buildPanels().filter((p) => p.kind === 'kite');
    const warn = panels[0] ? StarCraft.fluteWarning(foldsOf(panels[0])) : '';
    const text = warn || 'Put the flute parallel to the orange arrow (the mountain ridge). Valley seams that cross the flute crush the board.';
    if ($('fluteNote')) $('fluteNote').textContent = text;
    toast(warn ? 'Flute warning' : 'Flute follows the ridge');
  }

  if ($('btnTrace')) $('btnTrace').onclick = () => tracePdf();
  if ($('btnHand')) $('btnHand').onclick = () => handPdf();
  if ($('btnAssembly')) $('btnAssembly').onclick = () => assemblyPdf();
  if ($('btnFlute')) $('btnFlute').onclick = () => fluteNote();
  window.StarCraft.buildPanels = buildPanels;
  window.StarCraft.lastLayout = layout;
  syncBadges();
  if (typeof refresh === 'function') {
    const prev = refresh;
    refresh = function () {
      const out = prev.apply(this, arguments);
      syncTabField();
      syncBadges();
      return out;
    };
  }
})();
