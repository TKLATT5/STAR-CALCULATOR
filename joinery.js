// Tab-and-slot math. Inches in, inches out. Nothing here runs unless joinery is on.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarJoinery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FIT = { press: 0, snug: 0.005, loose: 0.012 };

  function materialClass(id) {
    const s = String(id || '');
    if (/alum|steel|stainless|copper|brass/.test(s)) return 'metal';
    if (/plywood|mdf|acrylic|petg|styrene|foam/.test(s)) return 'rigid';
    return 'cardboard';
  }

  function supports(cls) {
    if (cls === 'metal') return ['straight', 'bend', 'twist'];
    if (cls === 'rigid') return ['straight'];
    return ['straight', 'bend', 'barb'];
  }

  function defaultFit(cls) {
    return cls === 'cardboard' ? 'press' : 'snug';
  }

  function clearanceOf(name) {
    if (name === 'press') return FIT.press;
    if (name === 'loose') return FIT.loose;
    if (name === 'snug') return FIT.snug;
    return FIT.snug;
  }

  function sinClamp(rad) {
    const a = Math.max(20 * Math.PI / 180, Math.min(160 * Math.PI / 180, Number(rad)));
    if (!isFinite(a)) return 1;
    return Math.max(0.2, Math.sin(a));
  }

  function slotGapFinished(thickness, clearance, internalRad, angleAware) {
    const base = Math.max(0, thickness) + (Number(clearance) || 0);
    if (!angleAware || !isFinite(internalRad)) return base;
    return base / sinClamp(internalRad);
  }

  function autoCount(edge, tabWidth, spacing) {
    const w = Math.max(0.08, tabWidth);
    const g = Math.max(0.04, spacing);
    if (edge < w * 1.2) return 1;
    return Math.max(1, Math.floor((edge - g) / (w + g)));
  }

  function lockExtra(style, T) {
    const t = Math.max(T, 0);
    if (style === 'bend') return Math.max(t * 2, 0.22);
    if (style === 'twist') return Math.max(t * 1.2, 0.18);
    if (style === 'barb') return Math.max(t * 1.4, 0.16);
    return Math.max(t * 0.35, 0.04);
  }

  // Positions are fractions of the edge measured from the apex Z, so a tab
  // and its mating slot share a center even though the outline walks the two
  // copies of that edge in opposite directions.
  function planSeam(opts) {
    const o = opts || {};
    const T = Math.max(0, Number(o.thickness) || 0);
    const edge = Math.max(0, Number(o.edgeLength) || 0);
    const clearance = o.clearance != null ? Number(o.clearance) : clearanceOf(o.fit || 'snug');
    const kerf = Math.max(0, Number(o.kerf) || 0);
    const cls = o.materialClass || 'cardboard';
    const allowed = supports(cls);
    let style = o.style || 'straight';
    if (allowed.indexOf(style) < 0) style = 'straight';
    const gap = slotGapFinished(T, clearance, o.internalRad, !!o.angleAware);
    const autoW = Math.min(Math.max(edge * 0.2, Math.max(T * 2.5, 0.12)), Math.max(edge * 0.55, 0.12));
    let tabW = Number(o.tabWidth) > 0 ? Number(o.tabWidth) : autoW;
    if (!(tabW > 0)) tabW = 0.2;
    if (edge > 0) tabW = Math.min(tabW, edge * 0.8);
    const spacing = Math.max(tabW * 0.6, T * 2, 0.08);
    let n = Number(o.count) > 0 ? Math.round(Number(o.count)) : autoCount(edge, tabW, spacing);
    const margin = Math.max(T * 1.25, 0.05);
    const between = spacing;
    while (n > 1 && (n * tabW + (n - 1) * between + 2 * margin) > edge + 1e-9) n -= 1;
    if (n < 1) n = edge > margin * 2 + 0.08 ? 1 : 0;
    if (n >= 1 && edge > 0 && n * tabW + (n - 1) * between + 2 * margin > edge) {
      const room = Math.max(0.08, edge - 2 * margin - (n - 1) * between);
      tabW = room / n;
    }
    const used = n * tabW + Math.max(0, n - 1) * between;
    const start = Math.max(0, (edge - used) / 2);
    const items = [];
    for (let i = 0; i < n; i++) {
      const a = start + i * (tabW + between);
      const center = a + tabW / 2;
      const finishedTab = tabW;
      const finishedSlot = tabW + clearance;
      items.push({
        index: i + 1,
        centerU: edge > 0 ? center / edge : 0,
        u0: edge > 0 ? a / edge : 0,
        u1: edge > 0 ? (a + tabW) / edge : 0,
        finishedTabSpan: finishedTab,
        finishedSlotSpan: finishedSlot,
        finishedSlotGap: gap,
        drawnTabSpan: finishedTab + kerf,
        drawnSlotSpan: finishedSlot - kerf,
        drawnSlotGap: gap - kerf
      });
    }
    const through = gap;
    const autoLen = through + Math.max(T * 0.55, 0.05) + lockExtra(style, T);
    const length = Number(o.tabLength) > 0 ? Number(o.tabLength) : autoLen;
    const warns = [];
    if (T > 0 && items.some((it) => it.drawnSlotSpan <= 0.008 || it.drawnSlotGap <= 0.008)) {
      warns.push('Kerf is wider than the slot. The finished opening would close up.');
    }
    if (T > 0 && tabW + 1e-6 < T * 2) warns.push('Tabs are narrower than twice the thickness.');
    return {
      style: style, count: n, length: length, through: through,
      clearance: clearance, kerf: kerf, edge: edge, thickness: T,
      items: items, warns: warns
    };
  }

  function seamRole(index, count, style, materialClass) {
    const cls = materialClass || 'cardboard';
    const allowed = supports(cls);
    const want = allowed.indexOf(style) >= 0 ? style : 'straight';
    const closing = count > 2 && index === count - 1;
    if (!closing) return { style: want, closing: false, flagged: false };
    if (want === 'bend' || want === 'barb') return { style: want, closing: true, flagged: false };
    if (allowed.indexOf('bend') >= 0) return { style: 'bend', closing: true, flagged: false, forced: true };
    return { style: want, closing: true, flagged: true };
  }

  function outwardNormal(poly, edge) {
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const left = { x: -dy / len, y: dx / len };
    let cx = 0, cy = 0;
    poly.forEach((p) => { cx += p.x; cy += p.y; });
    cx /= n;
    cy /= n;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    return left.x * (cx - mx) + left.y * (cy - my) > 0 ? { x: -left.x, y: -left.y } : left;
  }

  function pointOn(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function spanT(item, edgeLen, kind) {
    const half = ((kind === 'tab' ? item.drawnTabSpan : item.drawnSlotSpan) / 2) / (edgeLen || 1);
    return { t0: item.centerU - half, t1: item.centerU + half };
  }

  function outlineWithTabs(poly, edge, plan, fromZ) {
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const normal = outwardNormal(poly, edge);
    const edgeLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const tx = (b.x - a.x) / edgeLen;
    const ty = (b.y - a.y) / edgeLen;
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ x: poly[i].x, y: poly[i].y });
      if (i !== edge) continue;
      plan.items.forEach((it) => {
        const span = spanT(it, edgeLen, 'tab');
        const t0 = fromZ ? span.t0 : 1 - span.t1;
        const t1 = fromZ ? span.t1 : 1 - span.t0;
        const lo = Math.min(t0, t1);
        const hi = Math.max(t0, t1);
        const p0 = pointOn(a, b, lo);
        const p1 = pointOn(a, b, hi);
        const len = plan.length;
        const o0 = { x: p0.x + normal.x * len, y: p0.y + normal.y * len };
        const o1 = { x: p1.x + normal.x * len, y: p1.y + normal.y * len };
        if (plan.style === 'barb') {
          const flare = Math.min(len * 0.28, Math.max(plan.thickness, 0.06));
          const neck = Math.max(len * 0.45, plan.through);
          const n0 = { x: p0.x + normal.x * neck, y: p0.y + normal.y * neck };
          const n1 = { x: p1.x + normal.x * neck, y: p1.y + normal.y * neck };
          const h0 = { x: o0.x - tx * flare, y: o0.y - ty * flare };
          const h1 = { x: o1.x + tx * flare, y: o1.y + ty * flare };
          out.push(p0, n0, h0, h1, n1, p1);
        } else if (plan.style === 'twist') {
          const waist = Math.min(it.drawnTabSpan * 0.18, 0.06);
          const mid = len * 0.55;
          const m0 = { x: p0.x + normal.x * mid + tx * waist, y: p0.y + normal.y * mid + ty * waist };
          const m1 = { x: p1.x + normal.x * mid - tx * waist, y: p1.y + normal.y * mid - ty * waist };
          out.push(p0, m0, o0, o1, m1, p1);
        } else {
          out.push(p0, o0, o1, p1);
        }
      });
    }
    return out;
  }

  function slotLoop(poly, edge, item, plan, fromZ) {
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const normal = outwardNormal(poly, edge);
    const inward = { x: -normal.x, y: -normal.y };
    const edgeLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const span = spanT(item, edgeLen, 'slot');
    const t0 = fromZ ? span.t0 : 1 - span.t1;
    const t1 = fromZ ? span.t1 : 1 - span.t0;
    const land = Math.max(plan.thickness * 0.5, 0.04);
    const gap = Math.max(0.01, item.drawnSlotGap);
    const p0 = pointOn(a, b, Math.min(t0, t1));
    const p1 = pointOn(a, b, Math.max(t0, t1));
    const s0 = { x: p0.x + inward.x * land, y: p0.y + inward.y * land };
    const s1 = { x: p1.x + inward.x * land, y: p1.y + inward.y * land };
    const s2 = { x: s1.x + inward.x * gap, y: s1.y + inward.y * gap };
    const s3 = { x: s0.x + inward.x * gap, y: s0.y + inward.y * gap };
    return [s0, s1, s2, s3];
  }

  function circle(cx, cy, r) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  }

  function reliefs(loop, kind, bitDiameter) {
    const r = Math.max(0, Number(bitDiameter) || 0) / 2;
    if (!(r > 0.004) || !kind || kind === 'none') return [];
    const out = [];
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const prev = loop[(i + loop.length - 1) % loop.length];
      const next = loop[(i + 1) % loop.length];
      let cx = p.x;
      let cy = p.y;
      if (kind === 'tbone') {
        const vx = next.x - prev.x;
        const vy = next.y - prev.y;
        const len = Math.hypot(vx, vy) || 1;
        cx += (vx / len) * r;
        cy += (vy / len) * r;
      }
      out.push(circle(cx, cy, r));
    }
    return out;
  }

  function tabFold(poly, edge, item, plan, fromZ) {
    if (plan.style !== 'bend') return null;
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const normal = outwardNormal(poly, edge);
    const edgeLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const span = spanT(item, edgeLen, 'tab');
    const t0 = fromZ ? span.t0 : 1 - span.t1;
    const t1 = fromZ ? span.t1 : 1 - span.t0;
    const p0 = pointOn(a, b, Math.min(t0, t1));
    const p1 = pointOn(a, b, Math.max(t0, t1));
    const d = Math.max(plan.through, 0.02);
    return [
      { x: p0.x + normal.x * d, y: p0.y + normal.y * d },
      { x: p1.x + normal.x * d, y: p1.y + normal.y * d }
    ];
  }

  function assemblyText(count, roles, letterOf) {
    const n = Math.max(1, count | 0);
    const steps = ['Cut kite panels K1 through K' + n + '. Each tab letter matches the slot it enters.'];
    const flagged = roles.some((r) => r.flagged);
    for (let i = 0; i < n; i++) {
      const role = roles[i];
      const letter = letterOf ? letterOf(i) : String.fromCharCode(65 + (i % 26));
      const host = i + 1;
      const mate = (i + 1) % n + 1;
      if (role.flagged) {
        steps.push('Seam ' + letter + ' cannot close with a rigid tab. Leave K' + host + ' to K' + mate + ' open, or glue that one seam.');
      } else if (role.closing && role.forced) {
        steps.push('Close last: fold the bend-over tab on K' + host + ' edge ' + letter + ' through the slot on K' + mate + ', then flatten it. A straight tab cannot enter once the shell is a ring.');
      } else if (role.closing) {
        steps.push('Close K' + host + ' edge ' + letter + ' into K' + mate + ' with the ' + role.style + ' lock.');
      } else {
        steps.push('Join K' + host + ' tab ' + letter + ' into K' + mate + ' slot ' + letter + ' (' + role.style + ').');
      }
    }
    steps.push(flagged
      ? 'Seat the braces, then close every seam that has a lock. The flagged seam stays open.'
      : 'Seat each brace under its ridge before the last seam closes.');
    return steps;
  }

  return {
    FIT: FIT,
    materialClass: materialClass,
    supports: supports,
    defaultFit: defaultFit,
    clearanceOf: clearanceOf,
    slotGapFinished: slotGapFinished,
    planSeam: planSeam,
    seamRole: seamRole,
    outlineWithTabs: outlineWithTabs,
    slotLoop: slotLoop,
    reliefs: reliefs,
    tabFold: tabFold,
    assemblyText: assemblyText,
    outwardNormal: outwardNormal
  };
});
