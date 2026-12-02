// Pure geometry for material thickness, miters, bends, and lifted valleys.
// No DOM and no THREE. Distances stay in the same inches the rest of the app uses.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarGeo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Manufacturers' Standard Gage, steel sheet, nominal thickness in inches.
  // Other materials use the numeric thickness instead of a preset.
  const STEEL_GAUGES = [
    { id: '26', label: '26 ga steel', inches: 0.0179 },
    { id: '24', label: '24 ga steel', inches: 0.0239 },
    { id: '22', label: '22 ga steel', inches: 0.0299 },
    { id: '20', label: '20 ga steel', inches: 0.0359 },
    { id: '18', label: '18 ga steel', inches: 0.0478 },
    { id: '16', label: '16 ga steel', inches: 0.0598 },
    { id: '14', label: '14 ga steel', inches: 0.0747 },
    { id: '12', label: '12 ga steel', inches: 0.1046 },
    { id: '11', label: '11 ga steel', inches: 0.1196 },
  ];
  // Air-bend K for mild steel sits in the middle of the usual 0.33–0.50 band.
  const DEFAULT_K = 0.44;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function mul(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    };
  }
  function len(a) { return Math.hypot(a.x, a.y, a.z || 0); }
  function dist(a, b) { return len(sub(a, b)); }
  function norm(a) {
    const l = len(a);
    if (l < 1e-15) return { x: 0, y: 1, z: 0 };
    return mul(a, 1 / l);
  }
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }

  function starVerts(points, outer, inner, rotDeg) {
    const v = [];
    const rot = (rotDeg || 0) * Math.PI / 180;
    for (let i = 0; i < points * 2; i++) {
      const a = (i * Math.PI / points) - Math.PI / 2 + rot;
      const r = (i % 2 === 0) ? outer : inner;
      v.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return v;
  }

  // Same world frame as the app: plan X, up +Y, Z = -planY. Outer tips on the wall (Y=0).
  function starWorld(spec) {
    const flat = starVerts(spec.points, spec.outer, spec.inner, spec.rot || 0);
    const lift = spec.innerLift || 0;
    const tips = flat.map((p, i) => ({
      x: p.x,
      y: (i % 2 === 0) ? 0 : lift,
      z: -p.y,
      kind: (i % 2 === 0) ? 'outer' : 'inner',
    }));
    return [{ x: 0, y: spec.height, z: 0, kind: 'center' }].concat(tips);
  }

  function triNormal(a, b, c) {
    return norm(cross(sub(b, a), sub(c, a)));
  }
  // Room side is +Y (away from the wall). Flip a downward normal.
  function outward(n) {
    if (n.y < 0) return mul(n, -1);
    return n;
  }

  // Fold angle θ: how far the sheet turns from flat (0 = flat, 90 = a square corner).
  // It is the angle between the outward normals. Internal dihedral through the
  // material is 180° − θ. Saw bevel from a square cut is θ/2.
  function foldFromNormals(n1, n2) {
    const c = clamp(dot(n1, n2), -1, 1);
    const theta = Math.acos(c);
    const internal = Math.PI - theta;
    return {
      theta: theta,
      thetaDeg: deg(theta),
      internal: internal,
      internalDeg: deg(internal),
      bevelDeg: deg(theta / 2),
    };
  }

  function faceToWallDeg(n) {
    const c = clamp(n.y, -1, 1);
    return deg(Math.acos(c));
  }

  // Bend allowance and deduction. Legs are OUTSIDE mold-line lengths.
  // BA = θ(R + KT), OSSB = tan(θ/2)(R + T), BD = 2·OSSB − BA.
  function bendMath(thetaRad, R, T, K) {
    const th = Math.max(0, thetaRad);
    const r = Math.max(0, R);
    const t = Math.max(0, T);
    const k = K;
    const ba = th * (r + k * t);
    const ossb = Math.tan(th / 2) * (r + t);
    const bd = 2 * ossb - ba;
    return { ba: ba, ossb: ossb, bd: bd };
  }

  // Inside corner sits this far from the outside corner along the bisector.
  function insideInset(thetaRad, T) {
    const delta = (Math.PI - thetaRad) / 2;
    const s = Math.sin(delta);
    if (s < 1e-4) return T;
    return T / s;
  }

  // Unfold triangles ZBC and ZDC about the ridge ZC. Edge lengths match 3D.
  // C at (0,0), Z at (0, ZC), B on −X, D on +X.
  function unfoldPair(Z, B, C, D) {
    const ZC = dist(Z, C);
    const place = (dC, dZ) => {
      const base = Math.max(ZC, 1e-12);
      const y = (dC * dC - dZ * dZ + base * base) / (2 * base);
      const h2 = dC * dC - y * y;
      return { h: Math.sqrt(Math.max(0, h2)), y: y };
    };
    const pb = place(dist(B, C), dist(Z, B));
    const pd = place(dist(D, C), dist(Z, D));
    return {
      Z: { x: 0, y: ZC },
      C: { x: 0, y: 0 },
      B: { x: -pb.h, y: pb.y },
      D: { x: pd.h, y: pd.y },
      ZC: ZC,
    };
  }

  function quadVolume(B, Z, D, C) {
    return dot(sub(B, Z), cross(sub(D, Z), sub(C, Z)));
  }

  // Representative panel: B and D are the valleys beside outer tip C (indices 2,3,4).
  function analyze(pts) {
    const Z = pts[0], A = pts[1], B = pts[2], C = pts[3], D = pts[4];
    const nL = outward(triNormal(Z, B, C));
    const nR = outward(triNormal(Z, C, D));
    const nOther = outward(triNormal(Z, A, B));
    const ridge = foldFromNormals(nL, nR);
    const valley = foldFromNormals(nL, nOther);
    const wall = faceToWallDeg(nL);
    const flat = unfoldPair(Z, B, C, D);
    return {
      ridge: ridge,
      valley: valley,
      wallDeg: wall,
      gap: B.y,
      flat: flat,
      planar: Math.abs(quadVolume(B, Z, D, C)) < 1e-8,
      lengths: {
        ZB: dist(Z, B), ZC: dist(Z, C), ZD: dist(Z, D),
        BC: dist(B, C), CD: dist(C, D),
      },
    };
  }

  // Move B and D toward the ridge by half the bend deduction. Z and C stay.
  // T = 0 or θ = 0 leaves the net untouched.
  function applyBend(flat, thetaRad, R, T, K) {
    const m = bendMath(thetaRad, R, T, K);
    const pull = m.bd / 2;
    const move = (p) => {
      const sign = p.x < 0 ? -1 : 1;
      const nx = sign * Math.max(0, Math.abs(p.x) - pull);
      return { x: nx, y: p.y };
    };
    const half = m.ba / 2;
    return {
      flat: { Z: flat.Z, C: flat.C, B: move(flat.B), D: move(flat.D) },
      ba: m.ba,
      bd: m.bd,
      ossb: m.ossb,
      zone: half,
    };
  }

  function slabTriangles(pts, T) {
    if (!(T > 0)) return [];
    const tris = [];
    const Z = pts[0];
    const nTips = pts.length - 1;
    for (let i = 0; i < nTips; i++) {
      const P = pts[1 + i];
      const Q = pts[1 + ((i + 1) % nTips)];
      const n = outward(triNormal(Z, P, Q));
      const o = mul(n, -T);
      const A = Z, B = P, C = Q;
      const A2 = add(A, o), B2 = add(B, o), C2 = add(C, o);
      tris.push([A, B, C], [A2, C2, B2]);
      const cap = [A, B, C];
      const inn = [A2, B2, C2];
      for (let e = 0; e < 3; e++) {
        const a = cap[e], b = cap[(e + 1) % 3];
        const a2 = inn[e], b2 = inn[(e + 1) % 3];
        tris.push([a, b, b2], [a, b2, a2]);
      }
    }
    return tris;
  }

  return {
    STEEL_GAUGES: STEEL_GAUGES,
    DEFAULT_K: DEFAULT_K,
    starWorld: starWorld,
    analyze: analyze,
    bendMath: bendMath,
    applyBend: applyBend,
    insideInset: insideInset,
    slabTriangles: slabTriangles,
    foldFromNormals: foldFromNormals,
    dist: dist,
  };
});
