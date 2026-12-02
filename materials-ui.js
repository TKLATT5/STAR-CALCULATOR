// Material picker, warnings, and custom sheets. Default material is unset.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const CUSTOM_KEY = 'starforge.customMaterials';

  function readCustom() {
    try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]') || []; }
    catch (err) { return []; }
  }
  function writeCustom(list) { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); }

  function metalLocked() {
    return window.StarExtras && !StarExtras.featureUnlocked('material');
  }
  function foldDeg() {
    try {
      if (!window.StarGeo) return 0;
      const pts = allWorldPts().map((p) => ({ x: p.v.x, y: p.v.y, z: p.v.z }));
      if (pts.length < 5) return 0;
      return StarGeo.analyze(pts).ridge.thetaDeg;
    } catch (err) { return 0; }
  }
  function currentMat() {
    if (S.materialId === 'custom') return S.customMaterial || null;
    return window.StarMaterials ? StarMaterials.get(S.materialId) : null;
  }

  function renderWarn() {
    const box = $('bendWarn');
    if (!box) return;
    const mat = currentMat();
    if (!mat) { box.hidden = true; box.innerHTML = ''; return; }
    const list = StarMaterials.warnings(mat, {
      thickness: S.thickness || 0,
      radius: S.bendRFollows ? (S.thickness || 0) : (S.bendR || 0),
      joint: S.joint || 'bend',
      foldDeg: foldDeg()
    });
    if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.className = 'warn-box' + (list.every((w) => w.level === 'info') ? ' info' : '');
    box.innerHTML = list.map((w) => '<p>' + w.text + '</p>').join('')
      + (list.some((w) => w.action === 'miter') ? '<button type="button" class="btn" id="useMiter">Switch to miter</button>' : '')
      + (list.some((w) => w.action === 'bend') ? '<button type="button" class="btn" id="useBend">Use a bend</button>' : '');
    const miter = $('useMiter');
    if (miter) miter.onclick = () => {
      if (metalLocked()) {
        openPro('Miter cuts and the bevel angle are part of Star Calculator Pro.');
        return;
      }
      S.joint = 'miter';
      refresh();
      toast('Joint is a miter. Bevel is half the angle between the faces.');
    };
    const bend = $('useBend');
    if (bend) bend.onclick = () => {
      if (mat.family === 'metal' && metalLocked()) {
        openPro('Metal bend data is part of Star Calculator Pro.');
        return;
      }
      S.joint = 'bend';
      refresh();
      toast('Joint is a bend.');
    };
  }

  function fillPresets(mat) {
    const sel = $('thickPreset');
    if (!sel) return;
    const key = (mat && (mat.id || mat.name)) || '';
    const n = mat && mat.presets ? mat.presets.length : 0;
    if (!n) { sel.hidden = true; return; }
    if (sel.dataset.mat === key && sel.options.length === n) { sel.hidden = false; return; }
    sel.innerHTML = '';
    mat.presets.forEach((p, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = p.label;
      sel.appendChild(o);
    });
    sel.dataset.mat = key;
    sel.hidden = false;
  }

  function applyLibrary(id, presetIndex) {
    const mat = StarMaterials.get(id);
    S.materialId = id || '';
    S.customMaterial = null;
    if (!mat) { refresh(); return; }
    if (mat.family === 'metal' && metalLocked()) {
      openPro(mat.name + ' gauges, K-factor, and miter cuts are part of Pro. Paper and cardboard stay free.');
      refresh();
      return;
    }
    const preset = (mat.presets || [])[presetIndex || 0];
    if (preset) {
      S.thickness = preset.inches;
      if (S.bendRFollows) S.bendR = preset.inches * (mat.minRadiusFactor || 0);
    }
    if (mat.kFactor) S.kFactor = mat.kFactor;
    const g = $('gauge');
    if (g) g.value = 'custom';
    refresh();
  }

  function applyCustom(rec) {
    S.materialId = 'custom';
    S.customMaterial = {
      id: 'custom',
      name: rec.name || 'Custom',
      family: rec.family === 'craft' ? 'craft' : 'metal',
      bendable: !!rec.bendable,
      scored: !!rec.scored,
      kFactor: rec.kFactor == null ? 0.44 : Number(rec.kFactor),
      minRadiusFactor: Number(rec.minRadiusFactor) || 0,
      maxFold: Number(rec.maxFold) || 135,
      springback: rec.springback || '',
      note: rec.note || '',
      presets: [{ id: 't', label: 'Custom thickness', inches: Number(rec.thickness) || 0 }]
    };
    if (S.customMaterial.family === 'metal' && metalLocked()) {
      openPro('A custom metal sheet uses Pro bend data. Mark it as paper or cardboard to keep it free.');
      refresh();
      return;
    }
    S.thickness = Number(rec.thickness) || 0;
    if (S.customMaterial.kFactor) S.kFactor = S.customMaterial.kFactor;
    if (S.bendRFollows) S.bendR = S.thickness * S.customMaterial.minRadiusFactor;
    refresh();
  }

  function noteText(mat) {
    if (!mat) return 'No material chosen. Thickness 0 keeps the original paper-thin star.';
    const bits = [mat.note || ''];
    if (mat.kFactor) bits.push('K ' + Number(mat.kFactor).toFixed(2) + '.');
    if (mat.minRadiusFactor) bits.push('Minimum inside radius ' + mat.minRadiusFactor + '× thickness.');
    if (mat.springback) bits.push('Springback ' + mat.springback + '.');
    return bits.filter(Boolean).join(' ');
  }

  function syncPicker() {
    const sel = $('materialLib');
    if (sel && sel.value !== (S.materialId || '')) sel.value = S.materialId || '';
    const mat = currentMat();
    const note = $('materialNote');
    if (note) note.textContent = noteText(mat);
    const custom = $('customMat');
    if (custom) custom.hidden = S.materialId !== 'custom';
    if (mat && mat.presets) fillPresets(mat);
    renderWarn();
  }

  function wire() {
    const sel = $('materialLib');
    if (!sel) return;
    StarMaterials.LIST.forEach((m) => {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.name;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      if (sel.value === 'custom') {
        S.materialId = 'custom';
        if (!S.customMaterial) {
          S.customMaterial = { id: 'custom', name: 'Custom', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 0.5, maxFold: 150, presets: [{ id: 't', label: 'Custom', inches: S.thickness || 0 }] };
        }
        refresh();
        return;
      }
      applyLibrary(sel.value, 0);
    });
    const preset = $('thickPreset');
    if (preset) preset.addEventListener('change', () => {
      const mat = currentMat();
      if (!mat || !(mat.presets && mat.presets.length)) return;
      if (mat.family === 'metal' && metalLocked()) {
        openPro('Metal gauges are part of Pro.');
        return;
      }
      const p = mat.presets[+preset.value || 0];
      if (!p) return;
      S.thickness = p.inches;
      if (S.bendRFollows) S.bendR = p.inches * (mat.minRadiusFactor || 0);
      if (mat.kFactor) S.kFactor = mat.kFactor;
      const g = $('gauge');
      if (g) g.value = 'custom';
      refresh();
    });
    const save = $('btnSaveCustom');
    if (save) save.onclick = () => {
      const rec = {
        id: 'c' + Date.now(),
        name: ($('customName') && $('customName').value.trim()) || 'Custom',
        family: ($('customFamily') && $('customFamily').value) || 'craft',
        bendable: $('customBend') ? $('customBend').checked : true,
        scored: $('customScore') ? $('customScore').checked : false,
        kFactor: $('customK') && $('customK').value !== '' ? +$('customK').value : null,
        minRadiusFactor: $('customMinR') ? +$('customMinR').value || 0 : 0,
        maxFold: $('customMaxFold') ? +$('customMaxFold').value || 135 : 135,
        thickness: ($('customT') ? +$('customT').value : 0) / (UNIT_PER_INCH[S.unit] || 1),
        note: 'Saved custom sheet.'
      };
      const all = readCustom();
      all.unshift(rec);
      writeCustom(all.slice(0, 24));
      applyCustom(rec);
      toast('Custom material saved on this device');
    };
    const savedBox = $('savedCustoms');
    if (savedBox) {
      const paint = () => {
        const all = readCustom();
        savedBox.innerHTML = '';
        if (!all.length) { savedBox.hidden = true; return; }
        savedBox.hidden = false;
        all.forEach((rec) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn';
          b.textContent = rec.name;
          b.onclick = () => applyCustom(rec);
          savedBox.appendChild(b);
        });
      };
      paint();
      const oldSave = save && save.onclick;
      if (save) save.onclick = () => { oldSave(); paint(); };
    }
    const prev = refresh;
    refresh = function () {
      prev.apply(this, arguments);
      try { syncPicker(); } catch (err) { console.error(err); }
    };
  }

  wire();
  window.StarMaterials.warningsFor = function (mat, state) { return StarMaterials.warnings(mat, state); };
})();
