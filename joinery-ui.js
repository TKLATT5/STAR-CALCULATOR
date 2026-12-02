// Applies tab-and-slot only while the joinery toggle is on.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  function unlocked(name) {
    return !window.StarExtras || StarExtras.featureUnlocked(name);
  }
  function on() {
    const el = $('craftJoinery');
    return !!(el && el.checked);
  }
  function cls() {
    return StarJoinery.materialClass(S.materialId);
  }
  function inchesOf(id) {
    const el = $(id);
    if (!el || el.value === '' || !(+el.value > 0)) return 0;
    return (+el.value) / (UNIT_PER_INCH[S.unit] || 1);
  }
  function readOpts(style) {
    const kerf = unlocked('joineryKerf') ? inchesOf('n-kerf') : 0;
    const angleAware = unlocked('joineryAngle');
    const process = $('joineryProcess') ? $('joineryProcess').value : 'laser';
    const reliefOn = unlocked('joineryRelief') && process === 'router';
    const relief = reliefOn && $('joineryRelief') ? $('joineryRelief').value : 'none';
    const bit = reliefOn ? inchesOf('n-bit') : 0;
    let use = style || ($('joineryStyle') ? $('joineryStyle').value : 'straight');
    if (!unlocked('joineryLocks') && use !== 'straight') use = 'straight';
    const fit = $('joineryFit') ? $('joineryFit').value : StarJoinery.defaultFit(cls());
    let internal = Math.PI / 2;
    if (window.StarGeo) {
      const pts = StarGeo.starWorld({
        points: S.points, outer: S.outer, inner: S.inner, rot: S.rot || 0,
        height: S.height, innerLift: S.innerLift || 0
      });
      internal = StarGeo.analyze(pts).valley.internal;
    }
    return {
      thickness: S.thickness || 0,
      clearance: StarJoinery.clearanceOf(fit),
      kerf: kerf,
      angleAware: angleAware,
      internalRad: internal,
      style: use,
      materialClass: cls(),
      tabWidth: inchesOf('n-jTabW'),
      tabLength: inchesOf('n-jTabL'),
      count: $('n-jCount') && +$('n-jCount').value > 0 ? +$('n-jCount').value : 0,
      relief: relief,
      bit: bit,
      fit: fit
    };
  }
  function copy(pts) { return (pts || []).map((p) => ({ x: p.x, y: p.y })); }
  function edgeLen(poly) {
    if (!poly || poly.length < 3) return 0;
    const a = poly[1], b = poly[2];
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  function letter(i) {
    return window.StarCraft ? StarCraft.seamLetter(i) : String.fromCharCode(65 + (i % 26));
  }
  function mid(loop) {
    let x = 0, y = 0;
    loop.forEach((p) => { x += p.x; y += p.y; });
    return { x: x / loop.length, y: y / loop.length };
  }

  function buildSpecs(outline, count) {
    const T = S.thickness || 0;
    if (!(T > 0.002) || !(count > 1) || !outline || outline.length < 4) return null;
    const edge = edgeLen(outline);
    if (!(edge > 0.05)) return null;
    const base = readOpts();
    const specs = [];
    for (let i = 0; i < count; i++) {
      const tabRole = StarJoinery.seamRole(i, count, base.style, base.materialClass);
      const slotRole = StarJoinery.seamRole((i + count - 1) % count, count, base.style, base.materialClass);
      const tabPlan = StarJoinery.planSeam(Object.assign({}, base, { edgeLength: edge, style: tabRole.style }));
      const slotPlan = StarJoinery.planSeam(Object.assign({}, base, { edgeLength: edge, style: slotRole.style }));
      const cut = StarJoinery.outlineWithTabs(outline, 1, tabPlan, true);
      const slots = [];
      const folds = [];
      slotPlan.items.forEach((it) => {
        const loop = StarJoinery.slotLoop(outline, 0, it, slotPlan, false);
        slots.push(loop);
        if (base.relief && base.relief !== 'none') {
          StarJoinery.reliefs(loop, base.relief, base.bit).forEach((c) => slots.push(c));
        }
      });
      tabPlan.items.forEach((it) => {
        const fold = StarJoinery.tabFold(outline, 1, it, tabPlan, true);
        if (fold) folds.push(fold);
      });
      const labels = [];
      if (edge > 0.7 && tabPlan.items.length && slots.length) {
        const normal = StarJoinery.outwardNormal(outline, 1);
        const a = outline[1], b = outline[2];
        const c = tabPlan.items[0].centerU;
        const at = {
          x: a.x + (b.x - a.x) * c + normal.x * (tabPlan.length + 0.18),
          y: a.y + (b.y - a.y) * c + normal.y * (tabPlan.length + 0.18)
        };
        labels.push({ x: at.x, y: at.y, text: letter(i) + ' tab' });
        const ea = outline[0], eb = outline[1];
        const slotOut = StarJoinery.outwardNormal(outline, 0);
        labels.push({
          x: (ea.x + eb.x) / 2 + slotOut.x * 0.24,
          y: (ea.y + eb.y) / 2 + slotOut.y * 0.24,
          text: letter((i + count - 1) % count) + ' slot'
        });
      }
      specs.push({
        outline: cut, slots: slots, folds: folds, labels: labels,
        role: tabRole, plan: tabPlan
      });
    }
    return specs;
  }

  function bounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { w: maxX - minX, h: maxY - minY };
  }

  const prevSizes = pieceSizesInches;
  pieceSizesInches = function () {
    const sz = prevSizes();
    if (!on() || !sz || !sz.kiteOutline) return sz;
    const specs = buildSpecs(sz.kiteOutline, sz.n);
    if (!specs) return sz;
    sz.joineryPerKite = specs;
    return sz;
  };

  const prevList = pieceListInches;
  pieceListInches = function (sz) {
    const list = prevList(sz);
    if (!sz || !sz.joineryPerKite) return list;
    let k = 0;
    list.forEach((it) => {
      if (it.kind !== 'kite') return;
      const spec = sz.joineryPerKite[k++];
      if (!spec) return;
      it.baseOutline = it.outline;
      it.outline = spec.outline;
      it.slots = spec.slots;
      it.joineryFolds = spec.folds;
      it.joineryLabels = spec.labels;
      it.joineryRole = spec.role;
      const box = bounds(spec.outline);
      it.w = box.w; it.h = box.h; it.nw = box.w; it.nh = box.h;
    });
    return list;
  };

  function netSVG() {
    const sz = pieceSizesInches();
    const specs = sz.joineryPerKite;
    if (!specs) return liveSVGString._plain();
    const PPI = 96;
    let x = 0;
    let height = 1;
    const parts = [];
    specs.forEach((spec) => {
      const box = bounds(spec.outline);
      height = Math.max(height, box.h);
      const path = spec.outline.map((p, i) => (i ? 'L' : 'M') + ((p.x + x) * PPI).toFixed(2) + ' ' + (p.y * PPI).toFixed(2)).join(' ') + ' Z';
      parts.push('<path d="' + path + '" fill="none" stroke="#111" stroke-width="1.25"/>');
      (spec.slots || []).forEach((loop) => {
        const d = loop.map((p, i) => (i ? 'L' : 'M') + ((p.x + x) * PPI).toFixed(2) + ' ' + (p.y * PPI).toFixed(2)).join(' ') + ' Z';
        parts.push('<path d="' + d + '" fill="none" stroke="#111" stroke-width="1"/>');
      });
      (spec.folds || []).forEach((seg) => {
        const d = 'M' + ((seg[0].x + x) * PPI).toFixed(2) + ' ' + (seg[0].y * PPI).toFixed(2)
          + ' L' + ((seg[1].x + x) * PPI).toFixed(2) + ' ' + (seg[1].y * PPI).toFixed(2);
        parts.push('<path d="' + d + '" fill="none" stroke="#1b7a32" stroke-width="0.8" stroke-dasharray="4 3"/>');
      });
      x += box.w + 0.35;
    });
    const W = Math.max(1, x) * PPI;
    const H = (height + 0.2) * PPI;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W.toFixed(0) + '" height="' + H.toFixed(0)
      + '" viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '"><desc>tab and slot net</desc>' + parts.join('') + '</svg>';
  }

  if (typeof liveSVGString === 'function') {
    const plain = liveSVGString;
    liveSVGString = function () { return on() ? netSVG() : plain(); };
    liveSVGString._plain = plain;
  }

  function steps(n) {
    const roles = [];
    const base = readOpts();
    for (let i = 0; i < n; i++) roles.push(StarJoinery.seamRole(i, n, base.style, base.materialClass));
    return StarJoinery.assemblyText(n, roles, letter);
  }

  let fitTouched = false;
  let shownUnit = 'in';
  function syncUnits() {
    if (S.unit === shownUnit) return;
    ['n-kerf', 'n-jTabW', 'n-jTabL', 'n-bit'].forEach((id) => {
      const el = $(id);
      if (!el || el.value === '' || document.activeElement === el) return;
      const inches = (+el.value) / (UNIT_PER_INCH[shownUnit] || 1);
      const m = UNIT_PER_INCH[S.unit] || 1;
      el.value = (inches * m).toFixed(S.unit === 'mm' ? 2 : 3);
    });
    shownUnit = S.unit;
  }
  function syncUI() {
    const box = $('joineryBox');
    if (box) box.hidden = !on();
    const allowed = StarJoinery.supports(cls());
    const sel = $('joineryStyle');
    const names = { straight: 'Straight', bend: 'Bend-over', twist: 'Twist', barb: 'Barbed snap' };
    if (sel) {
      Array.prototype.forEach.call(sel.options, (opt) => {
        const ok = allowed.indexOf(opt.value) >= 0;
        const pro = opt.value !== 'straight' && !unlocked('joineryLocks');
        opt.disabled = !ok || pro;
        opt.textContent = names[opt.value] + (!ok ? ' — not for this sheet' : (pro ? ' · Pro' : ''));
      });
      if (sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].disabled) sel.value = 'straight';
    }
    const support = $('joinerySupport');
    if (support) {
      support.textContent = 'This sheet can use ' + allowed.map((id) => names[id] || id).join(', ') + '.';
    }
    ['kerfBadge', 'reliefBadge', 'angleBadge'].forEach((id, i) => {
      const el = $(id);
      const flag = ['joineryKerf', 'joineryRelief', 'joineryAngle'][i];
      if (el) el.hidden = unlocked(flag);
    });
    const kerf = $('n-kerf');
    if (kerf) kerf.disabled = !unlocked('joineryKerf');
    const process = $('joineryProcess');
    const bit = $('n-bit');
    const relief = $('joineryRelief');
    const reliefOn = unlocked('joineryRelief');
    if (process) process.disabled = !reliefOn;
    if (bit) bit.disabled = !reliefOn || !process || process.value !== 'router';
    if (relief) relief.disabled = !reliefOn || !process || process.value !== 'router';
    if ($('joineryFit') && !fitTouched) $('joineryFit').value = StarJoinery.defaultFit(cls());
    const note = $('joineryNote');
    if (note && on()) {
      const sz = prevSizes();
      const specs = sz && sz.kiteOutline ? buildSpecs(sz.kiteOutline, sz.n || S.points) : null;
      if (!(S.thickness > 0.002)) note.textContent = 'Set a thickness first. The slot is the sheet plus a little clearance.';
      else if (!specs) note.textContent = 'This panel is too small for a tab.';
      else {
        const plan = specs[0].plan;
        const role = specs[specs.length - 1].role;
        let text = plan.count + ' tab' + (plan.count === 1 ? '' : 's') + ' per seam.';
        if (plan.warns.length) text += ' ' + plan.warns[0];
        if (role.flagged) text += ' The last seam cannot close with a rigid tab. It is flagged in the assembly guide.';
        else if (role.forced) text += ' The last seam is a bend-over tab so the shell can still close.';
        note.textContent = text;
      }
    } else if (note) note.textContent = '';
  }

  if ($('joineryFit')) $('joineryFit').addEventListener('change', () => { fitTouched = true; });
  if ($('craftJoinery')) $('craftJoinery').addEventListener('change', syncUI);
  if (typeof refresh === 'function') {
    const prev = refresh;
    refresh = function () {
      const out = prev.apply(this, arguments);
      syncUnits();
      syncUI();
      return out;
    };
  }
  syncUI();

  window.StarJoineryUI = { steps: steps, on: on };
})();
