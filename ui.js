// Interface only: screens, sheet, theme, camera buttons. No geometry.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const UI_KEY = 'starforge.ui';

  function readUI() {
    try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; }
    catch (err) { return {}; }
  }
  function writeUI(ui) { localStorage.setItem(UI_KEY, JSON.stringify(ui)); }

  function resolvedTheme(choice) {
    if (choice === 'light' || choice === 'dark') return choice;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function applyUI(ui) {
    const choice = ui.theme || 'system';
    const accent = ui.accent || 'amber';
    document.documentElement.dataset.themeChoice = choice;
    document.documentElement.dataset.theme = resolvedTheme(choice);
    document.documentElement.dataset.accent = accent;
    document.querySelectorAll('#themeSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.theme === choice);
    });
    document.querySelectorAll('#accentSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.accent === accent);
    });
    if (typeof rebuildMeasureGrid === 'function') {
      try { rebuildMeasureGrid(); } catch (err) {}
    }
  }

  const ui = readUI();
  applyUI(ui);
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if ((readUI().theme || 'system') === 'system') applyUI(readUI());
  });

  document.querySelectorAll('#themeSeg button').forEach((b) => {
    b.addEventListener('click', () => {
      const next = Object.assign(readUI(), { theme: b.dataset.theme });
      writeUI(next); applyUI(next);
    });
  });
  document.querySelectorAll('#accentSeg button').forEach((b) => {
    b.addEventListener('click', () => {
      const next = Object.assign(readUI(), { accent: b.dataset.accent });
      writeUI(next); applyUI(next);
    });
  });

  function showScreen(name) {
    document.body.dataset.screen = name;
    document.querySelectorAll('.bottomnav button').forEach((b) => {
      b.classList.toggle('on', b.dataset.screen === name);
    });
    const drawer = $('drawer');
    if (drawer) {
      const open = name === 'presets';
      drawer.classList.toggle('open', open);
      drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    }
    if (name === 'templates') showSheet('export');
    if (name === 'design' || name === 'templates') {
      requestAnimationFrame(() => {
        if (typeof S !== 'undefined' && S.view === '3d' && typeof resize3D === 'function') resize3D();
        else if (typeof build2D === 'function') build2D();
      });
    }
  }
  function showSheet(name) {
    document.querySelectorAll('.sheet-tabs button').forEach((b) => {
      const on = b.dataset.sheet === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.sheet-panel').forEach((p) => {
      p.classList.toggle('on', p.dataset.panel === name);
    });
  }

  document.querySelectorAll('.bottomnav button').forEach((b) => {
    b.addEventListener('click', () => showScreen(b.dataset.screen));
  });
  document.querySelectorAll('.sheet-tabs button').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.sheet === 'material' || b.dataset.sheet === 'lift') {
        const badge = b.querySelector('.pro-badge');
        if (badge && !badge.hidden && typeof openPro === 'function') {
          openPro(b.dataset.sheet === 'lift'
            ? 'Lifted valleys are part of Star Calculator Pro.'
            : 'Sheet thickness, bends, and miters are part of Star Calculator Pro.');
        }
      }
      showSheet(b.dataset.sheet);
    });
  });
  if ($('btnSettingsGear')) $('btnSettingsGear').onclick = () => showScreen('settings');

  window.openDrawer = function () {
    if (typeof renderSaved === 'function') renderSaved();
    showScreen('presets');
  };
  window.closeDrawer = function () {
    showScreen('design');
  };
  if ($('closeDrawer')) $('closeDrawer').onclick = () => closeDrawer();

  if ($('btnTop') && typeof cameraTop === 'function') $('btnTop').onclick = () => cameraTop();
  if ($('btnCamReset') && typeof cameraHome === 'function') $('btnCamReset').onclick = () => cameraHome();

  const handle = $('sheetHandle');
  const sheet = $('sheet');
  if (handle && sheet) {
    let startY = 0, startH = 0;
    const snaps = () => [window.innerHeight * 0.32, window.innerHeight * 0.5, window.innerHeight * 0.78];
    function setH(px) {
      const nav = 64;
      const max = window.innerHeight - 56 - nav;
      const h = Math.max(160, Math.min(max, px));
      document.documentElement.style.setProperty('--sheet', h + 'px');
    }
    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth >= 980) return;
      handle.setPointerCapture(e.pointerId);
      startY = e.clientY;
      startH = sheet.getBoundingClientRect().height;
    });
    handle.addEventListener('pointermove', (e) => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      setH(startH + (startY - e.clientY));
      if (typeof S !== 'undefined' && S.view === '3d' && typeof resize3D === 'function') resize3D();
      else if (typeof build2D === 'function') build2D();
    });
    handle.addEventListener('pointerup', (e) => {
      if (window.innerWidth >= 980) return;
      const h = sheet.getBoundingClientRect().height;
      const nearest = snaps().reduce((a, b) => Math.abs(b - h) < Math.abs(a - h) ? b : a);
      setH(nearest);
    });
  }

  showScreen('design');
  showSheet('shape');
})();
