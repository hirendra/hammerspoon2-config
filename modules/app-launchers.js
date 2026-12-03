'use strict';

// Staged port of the active v1 Hyper+app launchers. Importing this module is inert;
// the returned controller binds nothing until start() is explicitly called and
// confirms the v1 app process is absent.

const HYPER = ['cmd', 'shift', 'ctrl', 'alt'];

function createAppLaunchers({ hs = globalThis.hs, apps = require('./apps.js'), onUnavailable } = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.create !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      !hs.application || typeof hs.application.matchingName !== 'function' ||
      typeof hs.application.runningApplications !== 'function' ||
      typeof hs.application.frontmost !== 'function' ||
      !hs.task || typeof hs.task.runAsync !== 'function' ||
      !hs.timer || typeof hs.timer.doAfter !== 'function' ||
      !hs.window || typeof hs.window.focusedWindow !== 'function' ||
      !hs.mouse || typeof hs.mouse.setAbsolutePosition !== 'function') {
    throw new TypeError('createAppLaunchers requires documented Hammerspoon 2 hotkey, task, timer, window, and mouse APIs');
  }
  if (!apps || !Array.isArray(apps.primary) || apps.primary.some(app =>
      !app || typeof app.key !== 'string' || !app.key || typeof app.name !== 'string' || !app.name ||
      typeof app.app !== 'string' || !app.app)) {
    throw new TypeError('apps.primary must contain keyed application targets');
  }

  const specs = apps.primary.map(app => ({ mods: HYPER.slice(), key: app.key, label: `Launch ${app.name}`, target: app.app }));
  let hotkeys = [];
  let cleanupPending = false;

  function unavailable(message) {
    if (typeof onUnavailable === 'function') return onUnavailable(message);
    if (typeof console !== 'undefined' && console.warn) console.warn(`[app-launchers] ${message}`);
    return false;
  }

  function sameSpec(a, b) {
    if (!a || !Array.isArray(a.mods) || a.key == null) return false;
    const modsA = a.mods.map(String).map(x => x.toLowerCase()).sort().join('+');
    const modsB = b.mods.map(String).map(x => x.toLowerCase()).sort().join('+');
    return modsA === modsB && String(a.key).toLowerCase() === String(b.key).toLowerCase();
  }

  function sameApplication(a, b) {
    if (!a || !b) return false;
    if (a.bundleID && b.bundleID) return a.bundleID === b.bundleID;
    const pathA = typeof a.bundlePath === 'string' ? a.bundlePath.replace(/\/+$/, '') : '';
    const pathB = typeof b.bundlePath === 'string' ? b.bundlePath.replace(/\/+$/, '') : '';
    return Boolean(pathA && pathB && pathA === pathB);
  }

  function expectedRunningApp(spec) {
    if (spec.target.startsWith('/')) {
      const targetPath = spec.target.replace(/\/+$/, '');
      return hs.application.runningApplications().find(app =>
        typeof app.bundlePath === 'string' && app.bundlePath.replace(/\/+$/, '') === targetPath) || null;
    }
    return hs.application.matchingName(spec.target) || hs.application.matchingName(spec.name) || null;
  }

  function centerPointer(spec) {
    try {
      const expectedApp = expectedRunningApp(spec);
      const frontmost = hs.application.frontmost();
      if (!expectedApp || !sameApplication(frontmost, expectedApp)) return;
      const win = hs.window.focusedWindow();
      const windowApp = win && win.application;
      if (!sameApplication(windowApp, expectedApp)) return;
      const frame = win.frame;
      if (!frame || !Number.isFinite(frame.x) || !Number.isFinite(frame.y) ||
          !Number.isFinite(frame.w) || !Number.isFinite(frame.h)) return;
      hs.mouse.setAbsolutePosition(frame.x + frame.w / 2, frame.y + frame.h / 2);
    } catch (error) {
      unavailable(`Could not center the pointer on the focused window: ${String(error)}`);
    }
  }

  function launch(spec) {
    let task;
    try {
      // v1 accepts app names and paths; v2 launchOrFocus requires a bundle ID.
      // Use the documented task API with the exact source target and no shell parsing.
      task = hs.task.runAsync('/usr/bin/open', ['-a', spec.target], {});
    } catch (error) {
      return unavailable(`Could not request launch of ${spec.target}: ${String(error)}`);
    }
    return Promise.resolve(task).then(result => {
      if (!result || result.exitCode !== 0) {
        return unavailable(`Could not launch ${spec.target}${result && result.stderr ? `: ${result.stderr}` : ''}`);
      }
      return hs.timer.doAfter(0.1, () => centerPointer(spec));
    }).catch(error => unavailable(`Could not launch ${spec.target}: ${String(error)}`));
  }

  function start() {
    if (cleanupPending) throw new Error('Launcher rollback is incomplete; call stop() to retry cleanup before starting again');
    if (hotkeys.length) return controller;
    const active = hs.hotkey.getHotkeys();
    for (const spec of specs) {
      if (active.some(item => sameSpec(item, spec))) {
        throw new Error(`Hammerspoon 2 shortcut already active: ${spec.mods.join('+')}+${spec.key}`);
      }
      if (!hs.hotkey.assignable(spec.mods, spec.key)) {
        throw new Error(`Shortcut is unavailable at the macOS level: ${spec.mods.join('+')}+${spec.key}`);
      }
    }

    const created = [];
    try {
      for (const spec of specs) {
        const hk = hs.hotkey.create(spec.mods, spec.key, () => launch(spec), null, null);
        if (!hk) throw new Error(`Could not create shortcut: ${spec.mods.join('+')}+${spec.key}`);
        created.push(hk);
        hk.message = spec.label;
        if (hk.enable() !== true) throw new Error(`Could not enable shortcut: ${spec.mods.join('+')}+${spec.key}`);
      }
      hotkeys = created;
      return controller;
    } catch (error) {
      const remaining = [];
      for (const hk of created) {
        try { hk.destroy(); } catch (cleanupError) {
          remaining.push(hk);
          unavailable(`Could not roll back a launcher hotkey: ${String(cleanupError)}`);
        }
      }
      hotkeys = remaining;
      cleanupPending = remaining.length > 0;
      throw error;
    }
  }

  function stop() {
    const remaining = [];
    for (const hk of hotkeys) {
      try { hk.destroy(); } catch (error) {
        remaining.push(hk);
        unavailable(`Could not destroy a launcher hotkey: ${String(error)}`);
      }
    }
    hotkeys = remaining;
    cleanupPending = remaining.length > 0;
    return controller;
  }

  const controller = {
    start,
    stop,
    getState() { return { active: hotkeys.length > 0, cleanupPending, count: hotkeys.length, shortcuts: specs.map(({ mods, key, label }) => ({ mods: mods.slice(), key, label })) }; },
  };
  return controller;
}

module.exports = { createAppLaunchers };
