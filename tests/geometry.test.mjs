import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../geometry-thick.js');

function near(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, (msg || '') + ' got ' + a + ' expected ' + b);
}

// Cube corner: outward normals 90° apart. Fold 90°, bevel 45°, internal dihedral 90°.
{
  const f = G.foldFromNormals({ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 });
  near(f.thetaDeg, 90, 1e-9, 'cube fold');
  near(f.bevelDeg, 45, 1e-9, 'cube bevel');
  near(f.internalDeg, 90, 1e-9, 'cube dihedral');
}

// Flat sheet: normals parallel. No fold, no bevel.
{
  const f = G.foldFromNormals({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 });
  near(f.thetaDeg, 0, 1e-9, 'flat fold');
  near(f.bevelDeg, 0, 1e-9, 'flat bevel');
  near(f.internalDeg, 180, 1e-9, 'flat dihedral');
}

// 90° bend, R=1, T=1, K=0.5.
{
  const m = G.bendMath(Math.PI / 2, 1, 1, 0.5);
  near(m.ba, Math.PI / 2 * 1.5, 1e-12, 'BA');
  near(m.ossb, 2, 1e-12, 'OSSB');
  near(m.bd, 4 - Math.PI / 2 * 1.5, 1e-12, 'BD');
}

// Sharp zero-thickness bend (R = 0 and T = 0) does not change a flat length.
{
  const m = G.bendMath(Math.PI / 3, 0, 0, G.DEFAULT_K);
  near(m.ba, 0, 1e-15, 'BA at T=0 R=0');
  near(m.bd, 0, 1e-15, 'BD at T=0 R=0');
  near(m.ossb, 0, 1e-15, 'OSSB at T=0 R=0');
}

// Inside inset of a square corner is T√2.
{
  near(G.insideInset(Math.PI / 2, 1), Math.SQRT2, 1e-12, 'inset');
}

// Default K is in the sheet-metal air-bend band, and gauges are real thicknesses.
assert.ok(G.DEFAULT_K >= 0.33 && G.DEFAULT_K <= 0.5);
assert.equal(G.STEEL_GAUGES.find((g) => g.id === '18').inches, 0.0478);

function edgeOk(flat, lengths) {
  near(G.dist(flat.Z, flat.B), lengths.ZB, 1e-9, 'ZB');
  near(G.dist(flat.Z, flat.D), lengths.ZD, 1e-9, 'ZD');
  near(G.dist(flat.Z, flat.C), lengths.ZC, 1e-9, 'ZC');
  near(G.dist(flat.B, flat.C), lengths.BC, 1e-9, 'BC');
  near(G.dist(flat.D, flat.C), lengths.CD, 1e-9, 'CD');
}

// Paper-thin flat base: net matches the 3D edges. The quad is NOT one plane;
// the ridge fold splits it into two triangles. That is the existing construction.
{
  const pts = G.starWorld({ points: 5, outer: 2, inner: 0.8, height: 1.5, innerLift: 0 });
  const a = G.analyze(pts);
  assert.equal(a.gap, 0);
  assert.equal(a.planar, false);
  edgeOk(a.flat, a.lengths);
  assert.ok(a.ridge.thetaDeg > 20 && a.ridge.thetaDeg < 120, 'ridge ' + a.ridge.thetaDeg);
  assert.ok(a.valley.thetaDeg > 5 && a.valley.thetaDeg < 120, 'valley ' + a.valley.thetaDeg);
  assert.ok(a.bevelRidge === undefined);
  const bent = G.applyBend(a.flat, a.ridge.theta, 0, 0, G.DEFAULT_K);
  near(bent.flat.B.x, a.flat.B.x, 1e-12, 'bend T=0 does not move B');
}

// Lifted valleys: gap equals the lift, outer tips stay on the wall, net is exact,
// and the kite is still two triangles rather than one warped quad.
{
  const lift = 0.4;
  const pts = G.starWorld({ points: 5, outer: 2, inner: 0.8, height: 1.5, innerLift: lift });
  assert.equal(pts[1].y, 0, 'outer on the wall');
  assert.equal(pts[2].y, lift, 'inner lifted');
  const a = G.analyze(pts);
  near(a.gap, lift, 1e-15, 'gap');
  assert.equal(a.planar, false);
  edgeOk(a.flat, a.lengths);
  // Bend pulls the wings in by half the deduction and keeps the ridge length.
  const R = 0.06, T = 0.06, K = G.DEFAULT_K;
  const bent = G.applyBend(a.flat, a.ridge.theta, R, T, K);
  const m = G.bendMath(a.ridge.theta, R, T, K);
  near(Math.abs(bent.flat.B.x), Math.abs(a.flat.B.x) - m.bd / 2, 1e-9, 'wing inset');
  near(G.dist(bent.flat.Z, bent.flat.C), a.lengths.ZC, 1e-9, 'ridge length held');
  assert.ok(m.bd > 0);
}

// Slabs are offset by exactly T along the inward normal. T=0 adds nothing.
{
  const pts = G.starWorld({ points: 5, outer: 2, inner: 0.8, height: 1.5, innerLift: 0.3 });
  assert.equal(G.slabTriangles(pts, 0).length, 0);
  const T = 0.05;
  const tris = G.slabTriangles(pts, T);
  assert.ok(tris.length > 8);
  const Z = pts[0], P = pts[1], Q = pts[2];
  const n = (() => {
    const u = { x: P.x - Z.x, y: P.y - Z.y, z: P.z - Z.z };
    const v = { x: Q.x - Z.x, y: Q.y - Z.y, z: Q.z - Z.z };
    const c = {
      x: u.y * v.z - u.z * v.y,
      y: u.z * v.x - u.x * v.z,
      z: u.x * v.y - u.y * v.x,
    };
    const l = Math.hypot(c.x, c.y, c.z);
    const nn = { x: c.x / l, y: c.y / l, z: c.z / l };
    return nn.y < 0 ? { x: -nn.x, y: -nn.y, z: -nn.z } : nn;
  })();
  // Second triangle of the first prism is the inside cap, opposite winding.
  const inside = tris[1];
  const dx = inside[0].x - Z.x, dy = inside[0].y - Z.y, dz = inside[0].z - Z.z;
  near(dx, -n.x * T, 1e-9, 'offset x');
  near(dy, -n.y * T, 1e-9, 'offset y');
  near(dz, -n.z * T, 1e-9, 'offset z');
}

console.log('geometry tests passed');
console.log('sample ridge fold deg', G.analyze(G.starWorld({
  points: 5, outer: 2, inner: 0.8, height: 1.5, innerLift: 0,
})).ridge.thetaDeg.toFixed(2));
console.log('sample lifted ridge', G.analyze(G.starWorld({
  points: 5, outer: 2, inner: 0.8, height: 1.5, innerLift: 0.4,
})).ridge.thetaDeg.toFixed(2));
