import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const StarFree = require('../freeform.js');
const StarGeo = require('../geometry-thick.js');

function starXY(points, outer, inner, rotDeg) {
  const v = [];
  const rot = (rotDeg || 0) * Math.PI / 180;
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI / points) - Math.PI / 2 + rot;
    const r = (i % 2 === 0) ? outer : inner;
    v.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return v;
}

const regular = StarFree.regularVerts(5, 2, 0.8, 0);
const expect = starXY(5, 2, 0.8, 0);
assert.equal(regular.length, expect.length);
regular.forEach((p, i) => {
  assert.ok(Math.abs(p.x - expect[i].x) < 1e-12, 'x ' + i);
  assert.ok(Math.abs(p.y - expect[i].y) < 1e-12, 'y ' + i);
});

function checkShape(name, verts, apexX, apexY) {
  const spec = {
    verts, apexX, apexY, height: 1.5, innerLift: 0.2, thickness: 0.05,
    joint: 'bend', radius: 0.05, kFactor: 0.44
  };
  const list = StarFree.pieces(spec);
  const skins = list.filter((p) => p.kind === 'kite');
  assert.equal(skins.length, verts.length, name + ' piece count');
  assert.ok(StarFree.matingConsistent(list), name + ' mating edges differ');
  skins.forEach((p) => {
    assert.ok(p.edges.wall > 0 && p.edges.rawA > 0 && p.edges.rawB > 0, name + ' edge');
    assert.ok(isFinite(p.angles.a.thetaDeg) && isFinite(p.angles.b.bevelDeg), name + ' angle');
    const area = Math.abs(
      (p.outline[1].x - p.outline[0].x) * (p.outline[2].y - p.outline[0].y)
      - (p.outline[2].x - p.outline[0].x) * (p.outline[1].y - p.outline[0].y)
    ) / 2;
    assert.ok(area > 1e-4, name + ' flat triangle collapsed');
  });
  const world = StarFree.worldPoints(spec);
  for (let i = 0; i < verts.length; i++) {
    const A = world[0], B = world[1 + i], C = world[1 + ((i + 1) % verts.length)];
    const ab = { x: B.x - A.x, y: B.y - A.y, z: B.z - A.z };
    const ac = { x: C.x - A.x, y: C.y - A.y, z: C.z - A.z };
    const n = {
      x: ab.y * ac.z - ab.z * ac.y,
      y: ab.z * ac.x - ab.x * ac.z,
      z: ab.x * ac.y - ab.y * ac.x
    };
    const area = 0.5 * Math.hypot(n.x, n.y, n.z);
    assert.ok(area > 1e-4, name + ' facet is degenerate');
  }
}

checkShape('burst', StarFree.burstVerts(), 0, 0);
checkShape('bubble', StarFree.bubbleVerts(), 0, 0.2);
checkShape('legs', regular, 0, 0.85);

const bend = StarFree.bendMath(Math.PI / 2, 1, 1, 0.5);
const geo = StarGeo.bendMath(Math.PI / 2, 1, 1, 0.5);
assert.ok(Math.abs(bend.bd - geo.bd) < 1e-12, 'bend deduction drifted');

const bow = [
  { x: 0, y: 0, role: 'outer' },
  { x: 1, y: 1, role: 'outer' },
  { x: 0, y: 1, role: 'outer' },
  { x: 1, y: 0, role: 'outer' }
];
const warns = StarFree.validate(bow, 0.5, 0.5);
assert.ok(warns.some((w) => /crosses/i.test(w)), 'missed a self-intersection');
const outside = StarFree.validate(regular, 5, 5);
assert.ok(outside.some((w) => /outside/i.test(w)), 'missed an apex outside the outline');
assert.equal(StarFree.validate(regular, 0, 0).length, 0, 'regular star warned: ' + StarFree.validate(regular, 0, 0).join('; '));

console.log('freeform geometry checks passed');
