// Irregular outlines. A regular centered star never calls this for export.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarFree = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) }; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }
  function dot(a, b) { return a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0); }
  function norm(a) {
    const L = Math.hypot(a.x, a.y, a.z || 0) || 1;
    return { x: a.x / L, y: a.y / L, z: (a.z || 0) / L };
  }
  function triNormal(a, b, c) { return norm(cross(sub(b, a), sub(c, a))); }
  function outward(n) { return n.y < 0 ? { x: -n.x, y: -n.y, z: -n.z } : n; }
  function foldFromNormals(n1, n2) {
    const c = Math.max(-1, Math.min(1, dot(n1, n2)));
    const theta = Math.acos(c);
    return { theta: theta, thetaDeg: theta * 180 / Math.PI, bevelDeg: (theta * 180 / Math.PI) / 2 };
  }
  // Same formula as StarGeo.bendMath. Used only on irregular pieces.
  function bendMath(thetaRad, R, T, K) {
    const th = Math.max(0, thetaRad);
    const r = Math.max(0, R);
    const t = Math.max(0, T);
    const ba = th * (r + K * t);
    const ossb = Math.tan(th / 2) * (r + t);
    const bd = 2 * ossb - ba;
    return { ba: ba, ossb: ossb, bd: bd };
  }

  function active(S) {
    return !!(S && S.shapeMode === 'free' && S.verts && S.verts.length >= 3);
  }

  function regularVerts(points, outer, inner, rotDeg) {
    const v = [];
    const n = Math.max(3, Math.round(points || 5));
    const rot = (rotDeg || 0) * Math.PI / 180;
    for (let i = 0; i < n * 2; i++) {
      const a = (i * Math.PI / n) - Math.PI / 2 + rot;
      const r = (i % 2 === 0) ? outer : inner;
      v.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, role: i % 2 === 0 ? 'outer' : 'inner' });
    }
    return v;
  }

  function burstVerts() {
    const outerR = [2.45, 1.15, 2.75, 1.25, 2.05];
    const innerR = [0.42, 0.68, 0.36, 0.72, 0.48];
    const v = [];
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI / 5) - Math.PI / 2;
      const r = (i % 2 === 0) ? outerR[i / 2] : innerR[(i - 1) / 2];
      v.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, role: i % 2 === 0 ? 'outer' : 'inner' });
    }
    return v;
  }

  function bubbleVerts() {
    const v = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * (2 * Math.PI / 10);
      const tail = i === 5;
      const shoulder = i === 4 || i === 6;
      const rx = tail ? 0.22 : 1.55;
      const ry = tail ? 3.55 : 1.32;
      v.push({
        x: Math.cos(a) * rx,
        y: Math.sin(a) * ry,
        role: shoulder ? 'inner' : 'outer'
      });
    }
    return v;
  }

  function radiusOf(p) { return Math.hypot(p.x, p.y); }

  function segmentsCross(a, b, c, d) {
    function side(p, q, r) {
      return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    }
    const d1 = side(a, b, c), d2 = side(a, b, d), d3 = side(c, d, a), d4 = side(c, d, b);
    return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9))
      && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
  }

  function pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      const hit = ((a.y > pt.y) !== (b.y > pt.y))
        && (pt.x < (b.x - a.x) * (pt.y - a.y) / ((b.y - a.y) || 1e-12) + a.x);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function validate(verts, apexX, apexY) {
    const out = [];
    if (!verts || verts.length < 3) {
      out.push('The outline needs at least three points.');
      return out;
    }
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i], b = verts[(i + 1) % verts.length];
      for (let j = i + 1; j < verts.length; j++) {
        const c = verts[j], d = verts[(j + 1) % verts.length];
        if (j === i || (j + 1) % verts.length === i || (i + 1) % verts.length === j) continue;
        if (segmentsCross(a, b, c, d)) {
          out.push('The outline crosses itself. Pieces from a crossed shape will not lie flat together.');
          i = verts.length;
          break;
        }
      }
    }
    verts.forEach((v, i) => {
      if (v.role !== 'inner') return;
      const prev = verts[(i + verts.length - 1) % verts.length];
      const next = verts[(i + 1) % verts.length];
      if (radiusOf(v) > radiusOf(prev) + 0.05 && radiusOf(v) > radiusOf(next) + 0.05) {
        out.push('A valley sits farther out than both neighboring points.');
      }
    });
    if (!pointInPoly({ x: apexX || 0, y: apexY || 0 }, verts)) {
      out.push('The apex is outside the outline. The facets will fold over each other.');
    }
    return out;
  }

  function worldPoints(spec) {
    const verts = spec.verts;
    const lift = spec.innerLift || 0;
    const apex = {
      x: spec.apexX || 0,
      y: spec.height,
      z: -(spec.apexY || 0),
      kind: 'center',
      letter: 'Z',
      role: 'center'
    };
    const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const tips = verts.map((p, i) => ({
      x: p.x,
      y: p.role === 'inner' ? lift : 0,
      z: -p.y,
      kind: p.role === 'inner' ? 'inner' : 'outer',
      role: p.role === 'inner' ? 'inner' : 'outer',
      letter: LET[i] || ('P' + (i + 1)),
      planX: p.x,
      planY: p.y
    }));
    return [apex].concat(tips);
  }

  function unfold(base, sideA, sideB) {
    const b = Math.max(base, 1e-6);
    const x = (sideA * sideA - sideB * sideB + b * b) / (2 * b);
    const y = Math.sqrt(Math.max(0, sideA * sideA - x * x));
    return [{ x: 0, y: 0 }, { x: b, y: 0 }, { x: x, y: y }];
  }

  function bbox(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    });
    return { minX: minX, minY: minY, w: maxX - minX, h: maxY - minY };
  }

  function pieces(spec) {
    const w = worldPoints(spec);
    const apex = w[0];
    const tips = w.slice(1);
    const n = tips.length;
    const normals = [];
    for (let i = 0; i < n; i++) normals.push(outward(triNormal(apex, tips[i], tips[(i + 1) % n])));
    const useBend = spec.joint !== 'miter' && (spec.thickness || 0) > 1e-9;
    const R = spec.radius || 0;
    const T = spec.thickness || 0;
    const K = spec.kFactor == null ? 0.44 : spec.kFactor;
    const facets = [];
    for (let i = 0; i < n; i++) {
      const A = tips[i], B = tips[(i + 1) % n];
      const prev = normals[(i + n - 1) % n];
      const here = normals[i];
      const next = normals[(i + 1) % n];
      const foldA = foldFromNormals(prev, here);
      const foldB = foldFromNormals(here, next);
      const rawA = dist(apex, A), rawB = dist(apex, B), rawW = dist(A, B);
      const cutA = useBend ? Math.max(0.02, rawA - bendMath(foldA.theta, R, T, K).bd / 2) : rawA;
      const cutB = useBend ? Math.max(0.02, rawB - bendMath(foldB.theta, R, T, K).bd / 2) : rawB;
      const outline = unfold(rawW, cutA, cutB);
      const box = bbox(outline);
      const labelA = (spec.joint === 'miter' ? 'bevel ' : 'bend ') + foldA.thetaDeg.toFixed(1) + '°';
      const labelB = (spec.joint === 'miter' ? 'bevel ' : 'bend ') + foldB.thetaDeg.toFixed(1) + '°';
      facets.push({
        kind: 'kite',
        i: i + 1,
        letterA: A.letter,
        letterB: B.letter,
        outline: outline,
        fold: null,
        w: box.w,
        h: box.h,
        nw: box.w,
        nh: box.h,
        labels: [
          { p: outline[0], q: outline[2], text: A.letter + ' ' + labelA },
          { p: outline[1], q: outline[2], text: B.letter + ' ' + labelB }
        ],
        edges: { radialA: cutA, radialB: cutB, wall: rawW, rawA: rawA, rawB: rawB },
        angles: { a: foldA, b: foldB }
      });
    }
    tips.forEach((tip, i) => {
      if (tip.kind !== 'inner') return;
      const P = tips[(i + n - 1) % n], N = tips[(i + 1) % n];
      const outline = unfold(dist(P, N), dist(P, tip), dist(N, tip));
      const box = bbox(outline);
      facets.push({
        kind: 'brace',
        i: i + 1,
        outline: outline,
        fold: null,
        w: box.w,
        h: box.h,
        nw: box.w,
        nh: box.h,
        labels: [{ p: outline[0], q: outline[1], text: 'brace ' + tip.letter }],
        edges: { wall: dist(P, N), rawA: dist(P, tip), rawB: dist(N, tip) }
      });
    });
    return facets;
  }

  function matingConsistent(list) {
    const kites = list.filter((p) => p.kind === 'kite');
    if (kites.length < 2) return true;
    for (let i = 0; i < kites.length; i++) {
      const a = kites[i], b = kites[(i + 1) % kites.length];
      if (Math.abs(a.edges.radialB - b.edges.radialA) > 1e-6) return false;
    }
    return true;
  }

  return {
    active: active,
    regularVerts: regularVerts,
    burstVerts: burstVerts,
    bubbleVerts: bubbleVerts,
    validate: validate,
    worldPoints: worldPoints,
    pieces: pieces,
    matingConsistent: matingConsistent,
    bendMath: bendMath,
    pointInPoly: pointInPoly
  };
});
