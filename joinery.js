// Tab, slot, and clearance math. Inches in, inches out.
// The star's developed outline is not modified here; callers apply the plan.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarJoinery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CLEARANCE = { press: 0, snug: 0.005, loose: 0.015 };

  function presetClearance(name) {
    if (name === 'press') return CLEARANCE.press;
    if (name === 'loose') return CLEARANCE.loose;
    if (name === 'snug') return CLEARANCE.snug;
    return null;
  }

  // Finished opening the sheet thickness must pass through.
  function slotWidth(thickness, clearance) {
    const t = Math.max(0, Number(thickness) || 0);
    const c = Number(clearance) || 0;
    return t + c;
  }

  // A laser or bit removes `kerf` from the slot, so the drawn opening is smaller.
  function drawnSlotWidth(thickness, clearance, kerf) {
    const finished = slotWidth(thickness, clearance);
    const k = Math.max(0, Number(kerf) || 0);
    return finished - k;
  }

  // Panels that meet at an internal angle need a wider opening.
  // At 90° this is the plain slot width. Sharper meetings open it up.
  function angledSlotWidth(thickness, clearance, internalRad) {
    const base = slotWidth(thickness, clearance);
    const ang = Number(internalRad);
    if (!isFinite(ang)) return base;
    const s = Math.sin(Math.max(0.35, Math.min(Math.PI - 0.35, ang)));
    return base / s;
  }

  function autoCount(edgeLength, tabWidth, spacing) {
    const edge = Math.max(0, Number(edgeLength) || 0);
    const w = Math.max(0.05, Number(tabWidth) || 0.5);
    const g = Math.max(0.05, Number(spacing) || 0.35);
    if (edge < w * 1.25) return 1;
    const pitch = w + g;
    return Math.max(1, Math.floor((edge - g) / pitch));
  }

  // Fractions along the edge for each tab. End gaps keep the tab off the corner.
  function planTabs(edgeLength, tabWidth, spacing, count) {
    const edge = Math.max(0, Number(edgeLength) || 0);
    const wantW = Math.max(0.05, Number(tabWidth) || 0.5);
    const gap = Math.max(0.02, Number(spacing) || 0.35);
    let n = count > 0 ? Math.round(count) : autoCount(edge, wantW, gap);
    if (!(edge > 0)) return { count: 0, tabWidth: wantW, spacing: gap, items: [], warn: 'no edge' };
    let w = wantW;
    let used = n * w + (n + 1) * gap;
    if (used > edge && n > 0) {
      const scale = edge / used;
      w *= scale;
      used = edge;
    }
    const start = Math.max(0, (edge - (n * w + (n - 1) * gap)) / 2);
    const items = [];
    let x = start;
    for (let i = 0; i < n; i++) {
      items.push({ index: i + 1, t0: x / edge, t1: (x + w) / edge, width: w });
      x += w + gap;
    }
    const warn = w + 1e-6 < wantW ? 'tabs were narrowed to fit the edge' : '';
    return { count: n, tabWidth: w, spacing: gap, items: items, warn: warn };
  }

  function tabProtrusion(thickness, clearance, internalRad, lock) {
    const through = angledSlotWidth(thickness, clearance, internalRad);
    const extra = lock === 'bend' ? Math.max(thickness * 2, 0.25) : lock === 'twist' ? Math.max(thickness, 0.2) : 0;
    return Math.max(through, thickness || 0) + extra;
  }

  function warnings(opts) {
    const out = [];
    const T = Math.max(0, opts.thickness || 0);
    const edge = opts.edgeLength || 0;
    const tabW = opts.tabWidth || 0;
    const factor = opts.minTabFactor || 2;
    const edgeFactor = opts.edgeFactor || 2;
    const drawn = drawnSlotWidth(T, opts.clearance || 0, opts.kerf || 0);
    if (T > 0 && drawn <= 0.01) {
      out.push('Kerf is wider than the slot. The finished opening would close up. Lower the kerf or open the fit.');
    }
    if (T > 0 && tabW + 1e-6 < T * factor) {
      out.push('Tabs are narrower than ' + factor + '× the thickness. They are likely to tear or snap.');
    }
    if (T > 0 && edge > 0 && opts.endGap != null && opts.endGap + 1e-6 < T * edgeFactor) {
      out.push('A slot sits closer to the corner than ' + edgeFactor + '× the thickness. Move it in or use fewer tabs.');
    }
    if (opts.internalDeg != null && opts.internalDeg < 35) {
      out.push('The panels meet at ' + opts.internalDeg.toFixed(0) + '°, which leaves a weak tab. Consider a miter on this edge.');
    }
    return out;
  }

  function assemblySteps(points, mode, materialName) {
    const n = Math.max(3, points || 5);
    const mat = materialName || 'the sheet';
    const steps = [
      'Cut ' + n + ' kite panels and ' + n + ' braces from ' + mat + '. Label each kite K1 through K' + n + ' as you cut, matching the template.',
      'Check one edge with a ruler against the printed length before cutting the rest.'
    ];
    if (mode === 'tab') {
      steps.push('Start with K1. Its B edge has open slots so the last panel can still slide in.');
      for (let i = 1; i < n; i++) {
        steps.push('Seat K' + (i + 1) + ' tabs D into K' + i + ' slots B. Match label D' + i + ' to B' + i + '.');
      }
      steps.push('Slide K' + n + ' into K1 last. The slots on K1 open to the edge, so nothing is trapped.');
      steps.push('Drop the braces in from the open center before the last kite closes, then seat K' + n + '.');
    } else if (mode === 'glue') {
      steps.push('Score or crease every ridge. Glue tabs face the inside.');
      steps.push('Join K1 to K2 along the valley, then continue around the star. The last valley closes K' + n + ' to K1.');
      steps.push('Glue each brace against the inside of a ridge.');
    } else {
      steps.push('Score the ridge on the face the template marks, about halfway through, and fold the center up.');
      steps.push('Join valleys in order K1 to K2 through K' + n + ' back to K1.');
      steps.push('Fit a brace under each ridge so the outside points stay on the wall.');
    }
    return steps;
  }

  return {
    CLEARANCE: CLEARANCE,
    presetClearance: presetClearance,
    slotWidth: slotWidth,
    drawnSlotWidth: drawnSlotWidth,
    angledSlotWidth: angledSlotWidth,
    autoCount: autoCount,
    planTabs: planTabs,
    tabProtrusion: tabProtrusion,
    warnings: warnings,
    assemblySteps: assemblySteps
  };
});
