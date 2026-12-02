// Cardboard helpers. They do not run unless a craft export is requested,
// so the default template and DXF stay byte-for-byte the same.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarCraft = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function seamLetter(i) {
    let n = i;
    let s = '';
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  }

  // Kite outline is B, Z, D, C. Edge Z–D (index 1) carries the tab and
  // shares its letter with the next kite's edge B–Z.
  function labelKites(count) {
    const n = Math.max(1, count | 0);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({
        index: i + 1,
        tabEdge: 1,
        receiveEdge: 0,
        tabLetter: seamLetter(i),
        receiveLetter: seamLetter((i + n - 1) % n)
      });
    }
    return out;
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
    const toward = left.x * (cx - mx) + left.y * (cy - my);
    return toward > 0 ? { x: -left.x, y: -left.y } : left;
  }

  function glueTab(poly, edge, width, depth, taperDeg) {
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const normal = outwardNormal(poly, edge);
    const useW = Math.min(Math.max(0.15, width), len * 0.72);
    const useD = Math.max(0.12, depth);
    const taper = Math.max(0, Math.min(40, taperDeg || 0)) * Math.PI / 180;
    const inset = Math.min(useW * 0.45, useD * Math.tan(taper));
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const p0 = { x: mx - ux * useW / 2, y: my - uy * useW / 2 };
    const p1 = { x: mx + ux * useW / 2, y: my + uy * useW / 2 };
    const o0 = { x: p0.x + ux * inset + normal.x * useD, y: p0.y + uy * inset + normal.y * useD };
    const o1 = { x: p1.x - ux * inset + normal.x * useD, y: p1.y - uy * inset + normal.y * useD };
    return [p0, o0, o1, p1];
  }

  function scoreShift(fold, poly, offset) {
    if (!fold || fold.length < 2 || !(offset > 0)) return fold;
    const a = fold[0];
    const b = fold[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const left = { x: -dy / len, y: dx / len };
    let cx = 0, cy = 0;
    poly.forEach((p) => { cx += p.x; cy += p.y; });
    cx /= poly.length;
    cy /= poly.length;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const toward = left.x * (cx - mx) + left.y * (cy - my);
    const n = toward > 0 ? left : { x: -left.x, y: -left.y };
    return [
      { x: a.x + n.x * offset, y: a.y + n.y * offset },
      { x: b.x + n.x * offset, y: b.y + n.y * offset }
    ];
  }

  // Thick board: shift the score toward the inside by half the thickness, capped.
  function scoreOffsetInches(thickness) {
    const t = Math.max(0, thickness || 0);
    if (t < 0.02) return 0;
    return Math.min(t * 0.5, 0.2);
  }

  function pointInPoly(poly, p) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      const den = (b.y - a.y) || 1e-12;
      if (((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / den + a.x)) c = !c;
    }
    return c;
  }

  // A score parallel to an edge, shifted inside the panel. Dist is capped so a
  // skinny kite does not push the line out the far side.
  function insetSegment(poly, edge, dist) {
    const n = poly.length;
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const outward = outwardNormal(poly, edge);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    let cx = 0, cy = 0;
    poly.forEach((p) => { cx += p.x; cy += p.y; });
    cx /= n;
    cy /= n;
    const room = Math.hypot(cx - mx, cy - my);
    const d = Math.min(Math.max(0, dist || 0), room * 0.45);
    if (!(d >= 0.025)) return null;
    const seg = [
      { x: a.x - outward.x * d, y: a.y - outward.y * d },
      { x: b.x - outward.x * d, y: b.y - outward.y * d }
    ];
    const mid = { x: (seg[0].x + seg[1].x) / 2, y: (seg[0].y + seg[1].y) / 2 };
    if (!pointInPoly(poly, mid)) return null;
    return seg;
  }

  function foldAngle(seg) {
    return Math.atan2(seg[1].y - seg[0].y, seg[1].x - seg[0].x);
  }

  function acute(a, b) {
    let d = Math.abs(a - b) % Math.PI;
    if (d > Math.PI / 2) d = Math.PI - d;
    return d;
  }

  // folds[0] is the flute direction (the mountain ridge). A later fold more
  // than 55° from it creases across the flutes.
  function fluteWarning(folds) {
    const dirs = (folds || []).filter((f) => {
      return f && f.length >= 2 && Math.hypot(f[1].x - f[0].x, f[1].y - f[0].y) > 1e-6;
    }).map(foldAngle);
    if (dirs.length < 2) return '';
    const base = dirs[0];
    for (let i = 1; i < dirs.length; i++) {
      if (acute(base, dirs[i]) > (55 * Math.PI / 180)) {
        return 'A fold runs across the flute. Keep the mountain ridge with the flute; a valley seam that crosses the flutes will crush the board.';
      }
    }
    return '';
  }

  function handSteps(w, unitLabel, extra) {
    const opt = extra || {};
    const len = (v) => (isFinite(v) ? v.toFixed(2) + ' ' + unitLabel : '—');
    const ang = (v) => (isFinite(v) ? v.toFixed(1) + '°' : '—');
    const f = w.flat || {};
    const zAng = f.angZ != null ? f.angZ : w.angZ;
    const cAng = f.angC != null ? f.angC : w.angC;
    const bAng = f.angBflat != null ? f.angBflat : w.angB;
    const dAng = f.angDflat != null ? f.angDflat : w.angD;
    const steps = [
      'Work in ' + unitLabel + '. Use a ruler and a protractor. A compass can copy a length instead of measuring it again.',
      'Start at corner B. Draw B to Z, ' + len(w.ZB) + '.',
      'At Z, the inside angle between ZB and ZD is ' + ang(zAng) + '. Set the protractor and draw Z to D, ' + len(w.ZD) + '. With a compass, swing that length from Z to confirm D.',
      'At D, the outline angle is ' + ang(dAng) + '. Draw D to C, ' + len(w.CD) + '. C is the outer tip.',
      'At B, the outline angle is ' + ang(bAng) + '. Draw B to C, ' + len(w.BC) + ', and check that it meets C.',
      'The angle at C is ' + ang(cAng) + '. The diagonal B to D must measure ' + len(w.BD) + ' before you cut.',
      'Score the ridge Z to C, ' + len(w.ZC) + ', on the inside face. It is a mountain fold: the outside faces meet at a peak.',
      'The seams B–Z and Z–D are valley folds. Score those on the outside face. Each one meets the next kite.'
    ];
    if (opt.scoreOffset > 0.001) {
      steps.push('This board is thick. Shift the mountain score ' + len(opt.scoreOffset) + ' toward the inside of the kite so the outside corner lands on the cut.');
    }
    if (opt.tabWidth > 0) {
      steps.push('Add a glue tab on edge Z–D only, ' + len(opt.tabWidth) + ' wide, sides tapered ' + ang(opt.taper) + '. The next kite carries the same letter and no tab on that seam.');
    }
    if (opt.braceH > 0) {
      steps.push('The brace is a triangle. Base ' + len(w.BD) + ' (the same B to D), height ' + len(opt.braceH) + ', sitting under the mountain ridge.');
    }
    steps.push('Cut ' + (w.count || '') + ' matching kites and the same number of braces. Letter the edges so A meets A.');
    return steps;
  }

  function assemblySteps(count) {
    const n = Math.max(1, count | 0);
    const labels = labelKites(n);
    const steps = [
      'Cut kite panels K1 through K' + n + ' and the matching braces. Keep the printed letters on the edges.',
      'Score each ridge on the inside face. Fold it mountain-style so the outside is the peak.'
    ];
    labels.forEach((k) => {
      const next = (k.index % n) + 1;
      steps.push('Glue the tab on K' + k.index + ' edge ' + k.tabLetter + ' to K' + next + ' edge ' + k.tabLetter + '.');
    });
    steps.push('Seat a brace under each ridge after the shell is closed.');
    return steps;
  }

  return {
    seamLetter: seamLetter,
    labelKites: labelKites,
    outwardNormal: outwardNormal,
    glueTab: glueTab,
    scoreShift: scoreShift,
    scoreOffsetInches: scoreOffsetInches,
    pointInPoly: pointInPoly,
    insetSegment: insetSegment,
    fluteWarning: fluteWarning,
    handSteps: handSteps,
    assemblySteps: assemblySteps
  };
});
