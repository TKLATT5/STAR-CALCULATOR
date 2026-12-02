// Freeform editing. Regular centered stars keep the original export path.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const selected = [];
  let edit = false;
  let layer = null;

  function state() {
    return {
      verts: S.verts,
      apexX: S.apexX || 0,
      apexY: S.apexY || 0,
      height: S.height,
      innerLift: S.innerLift || 0,
      thickness: S.thickness || 0,
      joint: S.joint,
      radius: S.bendRFollows ? (S.thickness || 0) : (S.bendR || 0),
      kFactor: S.kFactor
    };
  }
  function on() { return StarFree.active(S); }

  function allow(kind) {
    const pro = window.StarExtras && StarExtras.featureUnlocked('freeform');
    if (kind === 'burst') return true;
    if (pro) return true;
    if (typeof openPro === 'function') {
      openPro('Moving the apex and stretching individual points are part of Star Calculator Pro. The comic burst preset stays free.');
    }
    return false;
  }

  function enter(verts, apexX, apexY, points) {
    S.shapeMode = 'free';
    S.verts = verts.map((p) => ({ x: p.x, y: p.y, role: p.role === 'inner' ? 'inner' : 'outer' }));
    S.apexX = apexX || 0;
    S.apexY = apexY || 0;
    const outers = S.verts.filter((p) => p.role !== 'inner').length;
    S.points = points || Math.max(3, outers);
    refresh();
  }
  function exitRegular(points) {
    S.shapeMode = 'regular';
    S.verts = null;
    S.apexX = 0;
    S.apexY = 0;
    if (points) S.points = points;
    selected.length = 0;
    refresh();
  }

  const _star = starVerts;
  starVerts = function (points, outer, inner, rotDeg) {
    if (!on()) return _star(points, outer, inner, rotDeg);
    return S.verts.map((p) => ({ x: p.x, y: p.y }));
  };
  const _pts = points3D;
  points3D = function () {
    if (!on()) return _pts();
    const w = StarFree.worldPoints(state());
    return w.map((p) => ({
      id: p.letter,
      label: p.letter,
      letter: p.letter,
      kind: p.kind,
      x: p.kind === 'center' ? (S.apexX || 0) : p.planX,
      y: p.kind === 'center' ? (S.apexY || 0) : p.planY,
      z: p.y
    }));
  };
  const _all = allWorldPts;
  allWorldPts = function () {
    if (!on()) return _all();
    const w = StarFree.worldPoints(state());
    return w.map((p) => ({
      letter: p.letter,
      kind: p.kind,
      v: new THREE.Vector3(p.x, p.y, p.z)
    }));
  };
  const _sizes = pieceSizesInches;
  pieceSizesInches = function () {
    if (!on()) return _sizes();
    const list = StarFree.pieces(state());
    const skin = list.filter((p) => p.kind === 'kite');
    const first = skin[0] || list[0];
    return {
      kiteW: first ? first.w : 0,
      kiteH: first ? first.h : 0,
      braceW: 1,
      braceH: 1,
      n: skin.length,
      kiteOutline: first ? first.outline : [],
      kiteFold: null,
      braceOutline: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }],
      freePieces: list
    };
  };
  const _list = pieceListInches;
  pieceListInches = function (sz) {
    if (!on()) return _list(sz);
    const list = (sz && sz.freePieces) || StarFree.pieces(state());
    return list.map((p) => ({
      w: p.w, h: p.h, nw: p.w, nh: p.h,
      kind: p.kind, i: p.i,
      outline: p.outline, fold: null, labels: p.labels
    }));
  };
  const _meas = renderMeasurements;
  renderMeasurements = function () {
    if (!on()) return _meas();
    const box = $('measureList');
    if (!box) return;
    const list = StarFree.pieces(state());
    const rows = [];
    const add = (g, n, v) => rows.push({ g: g, n: n, v: v });
    add('Size', 'Outline points', String(S.verts.length));
    add('Size', 'Apex offset', fmtIn(S.apexX || 0) + ', ' + fmtIn(S.apexY || 0));
    const skins = list.filter((p) => p.kind === 'kite');
    skins.forEach((p) => {
      add('Piece ' + p.i, 'Wall ' + p.letterA + '–' + p.letterB, fmtIn(p.edges.wall));
      add('Piece ' + p.i, 'To ' + p.letterA, fmtIn(p.edges.rawA));
      add('Piece ' + p.i, 'To ' + p.letterB, fmtIn(p.edges.rawB));
      add('Piece ' + p.i, p.letterA + ' joint', (S.joint === 'miter' ? 'bevel ' : 'bend ') + p.angles.a.thetaDeg.toFixed(1) + '°');
      add('Piece ' + p.i, p.letterB + ' joint', (S.joint === 'miter' ? 'bevel ' : 'bend ') + p.angles.b.thetaDeg.toFixed(1) + '°');
    });
    if (skins.length) {
      add('Assembly', 'Order', 'Join piece 1 through ' + skins.length + ' around the outline. The last piece closes onto the first. Braces, if any, go under the valleys after the shell is up.');
    }
    let html = '', g = '';
    rows.forEach((r) => {
      if (r.g !== g) { g = r.g; html += '<h3 class="measure-h">' + g + '</h3>'; }
      html += '<div class="measure-row"><span>' + r.n + '</span><b>' + r.v + '</b></div>';
    });
    const warns = StarFree.validate(S.verts, S.apexX, S.apexY);
    if (!StarFree.matingConsistent(list)) warns.push('Mating edges do not match. Do not cut this outline.');
    if (warns.length) html += '<h3 class="measure-h">Checks</h3>' + warns.map((w) => '<div class="measure-row"><span>' + w + '</span></div>').join('');
    box.innerHTML = html;
    const boxW = $('shapeWarn');
    if (boxW) {
      boxW.hidden = warns.length === 0;
      boxW.innerHTML = warns.map((w) => '<p>' + w + '</p>').join('');
    }
  };

  function dxfEscape(pieces) {
    const scale = UNIT_PER_INCH[S.unit] || 1;
    const ins = S.unit === 'mm' ? 4 : S.unit === 'cm' ? 5 : 1;
    const metric = S.unit === 'in' ? 0 : 1;
    const pair = (c, v) => String(c) + '\r\n' + v + '\r\n';
    const num = (n) => (isFinite(n) ? Number(n).toFixed(6) : '0.000000');
    let ents = pair(999, 'Star Calculator freeform. Each piece is unique. Units ' + S.unit + '.');
    let x = 0;
    pieces.forEach((pc) => {
      const b = pc.outline.reduce((m, p) => ({
        minX: Math.min(m.minX, p.x), minY: Math.min(m.minY, p.y)
      }), { minX: Infinity, minY: Infinity });
      let s = pair(0, 'POLYLINE') + pair(8, 'CUT') + pair(66, '1') + pair(70, '1');
      pc.outline.forEach((p) => {
        s += pair(0, 'VERTEX') + pair(8, 'CUT')
          + pair(10, num((p.x - b.minX + x) * scale))
          + pair(20, num((p.y - b.minY) * scale))
          + pair(30, '0');
      });
      s += pair(0, 'SEQEND');
      ents += s;
      x += pc.w + 0.35;
    });
    let dxf = '';
    dxf += pair(0, 'SECTION') + pair(2, 'HEADER');
    dxf += pair(9, '$ACADVER') + pair(1, 'AC1009');
    dxf += pair(9, '$INSUNITS') + pair(70, String(ins));
    dxf += pair(9, '$MEASUREMENT') + pair(70, String(metric));
    dxf += pair(0, 'ENDSEC');
    dxf += pair(0, 'SECTION') + pair(2, 'TABLES');
    dxf += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, '2');
    dxf += pair(0, 'LAYER') + pair(2, '0') + pair(70, '0') + pair(62, '7') + pair(6, 'CONTINUOUS');
    dxf += pair(0, 'LAYER') + pair(2, 'CUT') + pair(70, '0') + pair(62, '1') + pair(6, 'CONTINUOUS');
    dxf += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
    dxf += pair(0, 'SECTION') + pair(2, 'ENTITIES') + ents;
    dxf += pair(0, 'ENDSEC') + pair(0, 'EOF');
    return dxf;
  }

  if (window.StarExtras && StarExtras.buildDXF) {
    const origDXF = StarExtras.buildDXF;
    const wrapped = function () {
      if (!on()) return origDXF();
      return dxfEscape(StarFree.pieces(state()));
    };
    StarExtras.buildDXF = wrapped;
    if ($('btnDXF')) {
      const prev = $('btnDXF').onclick;
      $('btnDXF').onclick = function () {
        if (!on()) return prev && prev.call(this);
        if (window.StarExtras && !StarExtras.featureUnlocked('dxf')) {
          if (typeof openPro === 'function') openPro('DXF export is part of Star Calculator Pro.');
          return;
        }
        const dxf = wrapped();
        if (!dxf) { toast('Adjust the star first'); return; }
        download('star_freeform_' + S.unit + '.dxf', dxf, 'application/dxf');
        toast('DXF exported, one outline per piece');
      };
    }
  }

  function showFields() {
    const m = UNIT_PER_INCH[S.unit] || 1;
    const ax = $('n-apexX'), ay = $('n-apexY');
    if (ax && document.activeElement !== ax) ax.value = ((S.apexX || 0) * m).toFixed(2);
    if (ay && document.activeElement !== ay) ay.value = ((S.apexY || 0) * m).toFixed(2);
    const box = $('ptEdit');
    if (!box) return;
    if (!on() || selected.length !== 1) { box.hidden = true; return; }
    box.hidden = false;
    const p = S.verts[selected[0]];
    const r = Math.hypot(p.x, p.y);
    const a = Math.atan2(p.y, p.x) * 180 / Math.PI;
    if ($('ptEditLabel')) $('ptEditLabel').textContent = 'Point ' + (selected[0] + 1) + (p.role === 'inner' ? ' · valley' : ' · tip');
    const set = (id, val) => { const el = $(id); if (el && document.activeElement !== el) el.value = val; };
    set('n-ptR', (r * m).toFixed(2));
    set('n-ptA', a.toFixed(1));
    set('n-ptX', (p.x * m).toFixed(2));
    set('n-ptY', (p.y * m).toFixed(2));
  }

  function layoutHandles() {
    if (!layer) return;
    layer.innerHTML = '';
    layer.style.display = edit && S.view === '3d' ? 'block' : 'none';
    if (!edit || S.view !== '3d' || !camera) return;
    const canvas = document.querySelector('#view3d canvas');
    const wrap = document.querySelector('.canvas-wrap');
    if (!canvas || !wrap) return;
    const cr = canvas.getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    const place = (x, y, z, cls, label, index) => {
      const v = new THREE.Vector3(x, z, -y);
      v.project(camera);
      if (v.z > 1) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ff-handle ' + cls + (selected.indexOf(index) >= 0 ? ' on' : '');
      btn.textContent = label;
      btn.style.left = ((v.x * 0.5 + 0.5) * cr.width + cr.left - wr.left) + 'px';
      btn.style.top = ((-v.y * 0.5 + 0.5) * cr.height + cr.top - wr.top) + 'px';
      btn.addEventListener('pointerdown', (ev) => startDrag(ev, index));
      layer.appendChild(btn);
    };
    if (on()) {
      place(S.apexX || 0, S.apexY || 0, S.height, 'apex', 'Z', -1);
      S.verts.forEach((p, i) => {
        const yy = p.role === 'inner' ? (S.innerLift || 0) : 0;
        place(p.x, p.y, yy, '', String(i + 1), i);
      });
    } else {
      place(0, 0, S.height, 'apex', 'Z', -1);
    }
  }

  function rayPlan(ev, yPlane) {
    const canvas = document.querySelector('#view3d canvas');
    if (!canvas || !raycaster || !camera) return null;
    const r = canvas.getBoundingClientRect();
    pointerNDC.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    pointerNDC.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const dir = raycaster.ray.direction;
    if (Math.abs(dir.y) < 1e-6) return null;
    const t = (yPlane - raycaster.ray.origin.y) / dir.y;
    if (t < 0) return null;
    const p = raycaster.ray.origin.clone().addScaledVector(dir, t);
    return { x: p.x, y: -p.z };
  }

  function snapPoint(x, y) {
    if (S.snapAngle) {
      const r = Math.hypot(x, y);
      const inc = 15 * Math.PI / 180;
      const a = Math.round(Math.atan2(y, x) / inc) * inc;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    }
    if (S.snapGrid) {
      const step = S.unit === 'mm' ? (10 / 25.4) : S.unit === 'cm' ? (1 / 2.54) : 0.25;
      return { x: Math.round(x / step) * step, y: Math.round(y / step) * step };
    }
    return { x: x, y: y };
  }

  function ensureVerts() {
    if (on()) return;
    S.verts = StarFree.regularVerts(S.points, S.outer, S.inner, S.rot);
    S.shapeMode = 'free';
    S.apexX = S.apexX || 0;
    S.apexY = S.apexY || 0;
  }

  function startDrag(ev, index) {
    if (!allow(index === -1 ? 'apex' : 'point')) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.shiftKey) {
      const at = selected.indexOf(index);
      if (at >= 0) selected.splice(at, 1);
      else selected.push(index);
    } else if (selected.indexOf(index) < 0) {
      selected.length = 0;
      selected.push(index);
    }
    ensureVerts();
    const origin = rayPlan(ev, index < 0 ? S.height : 0);
    if (!origin) return;
    const movers = selected.filter((i) => i >= 0).map((i) => ({
      i: i, x: S.verts[i].x, y: S.verts[i].y
    }));
    const ax0 = S.apexX || 0, ay0 = S.apexY || 0;
    const move = (e) => {
      const now = rayPlan(e, index < 0 ? S.height : 0);
      if (!now) return;
      const dx = now.x - origin.x, dy = now.y - origin.y;
      if (selected.indexOf(-1) >= 0) {
        const s = snapPoint(ax0 + dx, ay0 + dy);
        S.apexX = s.x; S.apexY = s.y;
      }
      movers.forEach((m) => {
        const s = snapPoint(m.x + dx, m.y + dy);
        S.verts[m.i].x = s.x;
        S.verts[m.i].y = s.y;
      });
      refresh();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    showFields();
  }

  function wire() {
    layer = document.createElement('div');
    layer.className = 'ff-handles';
    layer.setAttribute('aria-hidden', 'true');
    const wrap = document.querySelector('.canvas-wrap');
    if (wrap) wrap.appendChild(layer);

    document.querySelectorAll('#shapePresets button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shape;
        if (id === 'regular') { exitRegular(S.points); toast('Regular star'); return; }
        if (id === 'legs') {
          if (!allow('legs')) return;
          enter(StarFree.regularVerts(5, S.outer || 2, S.inner || 0.8, 0), 0, 0.85, 5);
          if (typeof cameraTop === 'function') cameraTop();
          toast('Apex shifted. The far points read as long legs.');
          return;
        }
        if (id === 'burst') {
          const v = StarFree.burstVerts();
          enter(v, 0, 0, 5);
          if (typeof cameraTop === 'function') cameraTop();
          toast('Comic burst. Each spike is its own length.');
          return;
        }
        if (id === 'bubble') {
          if (!allow('bubble')) return;
          enter(StarFree.bubbleVerts(), 0, 0.2, 8);
          if (typeof cameraTop === 'function') cameraTop();
          toast('Speech bubble with a tail.');
        }
      });
    });
    if ($('btnEditPts')) $('btnEditPts').onclick = () => {
      if (!allow('edit')) return;
      edit = !edit;
      $('btnEditPts').classList.toggle('on', edit);
      $('btnEditPts').textContent = edit ? 'Done editing points' : 'Edit points in Top view';
      if (edit) {
        ensureVerts();
        if (typeof cameraTop === 'function') cameraTop();
      }
      refresh();
    };
    const num = (id, apply) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('change', () => {
        if (!allow('num')) return;
        ensureVerts();
        apply((+el.value || 0) / (UNIT_PER_INCH[S.unit] || 1));
        refresh();
      });
    };
    num('n-apexX', (v) => { S.apexX = v; });
    num('n-apexY', (v) => { S.apexY = v; });
    num('n-ptR', (v) => {
      if (selected.length !== 1) return;
      const p = S.verts[selected[0]];
      const a = Math.atan2(p.y, p.x);
      p.x = Math.cos(a) * Math.max(0, v);
      p.y = Math.sin(a) * Math.max(0, v);
    });
    const ang = $('n-ptA');
    if (ang) ang.addEventListener('change', () => {
      if (!allow('num') || selected.length !== 1) return;
      ensureVerts();
      const p = S.verts[selected[0]];
      const r = Math.hypot(p.x, p.y);
      const a = (+ang.value || 0) * Math.PI / 180;
      p.x = Math.cos(a) * r;
      p.y = Math.sin(a) * r;
      refresh();
    });
    num('n-ptX', (v) => { if (selected.length === 1) S.verts[selected[0]].x = v; });
    num('n-ptY', (v) => { if (selected.length === 1) S.verts[selected[0]].y = v; });
    if ($('btnMirror')) $('btnMirror').onclick = () => {
      if (!allow('mirror') || !on()) return;
      const set = selected.filter((i) => i >= 0);
      const list = set.length ? set : S.verts.map((_, i) => i);
      list.forEach((i) => { S.verts[i].x = -S.verts[i].x; });
      S.apexX = -(S.apexX || 0);
      refresh();
    };
    if ($('btnRegular')) $('btnRegular').onclick = () => {
      if (!allow('regular')) return;
      const n = Math.max(3, S.points || 5);
      enter(StarFree.regularVerts(n, S.outer, S.inner, 0), S.apexX || 0, S.apexY || 0, n);
      toast('Points are regular again. The apex offset stays.');
    };
    if ($('btnSnap')) $('btnSnap').onclick = () => {
      S.snapAngle = !S.snapAngle;
      $('btnSnap').classList.toggle('on', !!S.snapAngle);
      toast(S.snapAngle ? 'Drag snaps to 15°' : 'Angle snap off');
    };
    if ($('btnResetStar')) $('btnResetStar').onclick = () => {
      edit = false;
      if ($('btnEditPts')) {
        $('btnEditPts').classList.remove('on');
        $('btnEditPts').textContent = 'Edit points in Top view';
      }
      exitRegular(5);
      S.outer = 2; S.inner = 0.8; S.height = 1.5; S.rot = 0;
      if (typeof syncControls === 'function') syncControls();
      refresh();
      toast('Regular centered star');
    };

    const prevRefresh = refresh;
    refresh = function () {
      prevRefresh.apply(this, arguments);
      try {
        if (on() && $('r-so')) {
          const wpts = StarFree.worldPoints(state());
          const apex = wpts[0];
          let outer = 0;
          let inner = Infinity;
          wpts.slice(1).forEach((p) => {
            const d = Math.hypot(p.x - apex.x, p.y - apex.y, p.z - apex.z);
            if (p.kind === 'inner') inner = Math.min(inner, d);
            else outer = Math.max(outer, d);
          });
          $('r-so').textContent = fmtIn(outer);
          if (isFinite(inner) && $('r-si')) $('r-si').textContent = fmtIn(inner);
        }
        showFields();
        layoutHandles();
      } catch (err) { console.error(err); }
    };
    const prevAnim = animate3D;
    animate3D = function () {
      prevAnim();
      if (edit) layoutHandles();
    };
  }

  wire();
  window.StarFree.ui = { edit: () => edit };
})();
