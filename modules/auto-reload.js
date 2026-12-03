// Hammerspoon 2 port of the active v1 auto-reload module.
// Importing this module is inert. Manual reload and file watching are enabled
// only by explicit start(); the WebKit killall chord is opt-in separately.

function createAutoReload(api = globalThis.hs, options = {}) {
  if (!api || !api.fs || typeof api.fs.createPathWatcher !== 'function' ||
      !api.appinfo || typeof api.appinfo.configDir !== 'string' ||
      !api.timer || typeof api.timer.doAfter !== 'function' ||
      !api.hotkey || typeof api.hotkey.bind !== 'function' ||
      typeof api.hotkey.getHotkeys !== 'function' || typeof api.hotkey.assignable !== 'function' ||
      !api.task || typeof api.task.create !== 'function' ||
      typeof api.reload !== 'function') {
    throw new TypeError('Auto Reload requires documented Hammerspoon 2 filesystem, timer, hotkey, task, and reload APIs');
  }

  const enableEmergencyReload = options.enableEmergencyReload === true;
  let watcher = null;
  let reloadTimer = null;
  let hotkeys = [];
  let started = false;
  let cleanupPending = false;

  function sameSpec(a, b) {
    if (!a || !Array.isArray(a.mods) || a.key == null) return false;
    return a.mods.map(String).map(x => x.toLowerCase()).sort().join('+') ===
      b.mods.map(String).map(x => x.toLowerCase()).sort().join('+') &&
      String(a.key).toLowerCase() === b.key.toLowerCase();
  }

  function scheduleReload() {
    if (reloadTimer) reloadTimer.stop();
    reloadTimer = api.timer.doAfter(0.5, () => {
      reloadTimer = null;
      api.reload();
    });
  }

  function changedPaths(paths) {
    if (!Array.isArray(paths) || !paths.some(path => typeof path === 'string' && path.endsWith('.js'))) return;
    scheduleReload();
  }

  function emergencyReload() {
    if (api.notify && typeof api.notify.show === 'function') {
      api.notify.show('Hammerspoon 2', 'Emergency reload: terminating WebKit subprocesses, then reloading');
    } else {
      console.warn('[Auto Reload] Emergency reload: terminating WebKit subprocesses, then reloading');
    }

    const task = api.task.create(
      '/usr/bin/killall',
      ['-9', 'com.apple.WebKit.WebContent', 'com.apple.WebKit.GPU', 'com.apple.WebKit.Networking'],
      (exitCode, exitReason) => {
        if (exitCode !== 0) console.warn(`[Auto Reload] WebKit cleanup exited ${exitCode} (${exitReason}); reloading anyway`);
        api.timer.doAfter(0.5, () => api.reload());
      },
      null,
      null,
    );
    if (!task || typeof task.start !== 'function') throw new Error('Could not create the emergency WebKit cleanup task');
    task.start();
  }

  function start() {
    if (cleanupPending) throw new Error('Auto Reload cleanup is incomplete; call stop() to retry before starting again');
    if (started) return controller;

    const specs = [{ mods: ['cmd', 'shift', 'ctrl'], key: 'r' }];
    if (enableEmergencyReload) specs.push({ mods: ['cmd', 'shift', 'ctrl', 'alt'], key: 'f12' });
    const active = api.hotkey.getHotkeys();
    for (const spec of specs) {
      if (active.some(item => sameSpec(item, spec))) {
        throw new Error(`Auto Reload shortcut already active: ${spec.mods.join('+')}+${spec.key}`);
      }
      if (!api.hotkey.assignable(spec.mods, spec.key)) {
        throw new Error(`Auto Reload shortcut unavailable at the macOS level: ${spec.mods.join('+')}+${spec.key}`);
      }
    }

    const created = [];
    let candidate = null;
    try {
      candidate = api.fs.createPathWatcher(api.appinfo.configDir);
      if (!candidate || typeof candidate.setCallback !== 'function' || typeof candidate.start !== 'function') {
        throw new TypeError('hs.fs.createPathWatcher did not return a usable watcher');
      }
      candidate.setCallback(changedPaths);
      candidate.start();
      watcher = candidate;

      const manual = api.hotkey.bind(['cmd', 'shift', 'ctrl'], 'r', () => api.reload());
      if (!manual) throw new Error('Failed to bind Cmd+Shift+Ctrl+R');
      created.push(manual);
      if (enableEmergencyReload) {
        const emergency = api.hotkey.bind(['cmd', 'shift', 'ctrl', 'alt'], 'f12', emergencyReload);
        if (!emergency) throw new Error('Failed to bind Cmd+Shift+Ctrl+Alt+F12');
        created.push(emergency);
      }
      hotkeys = created;
      started = true;
      return controller;
    } catch (error) {
      const remaining = [];
      for (const hotkey of created) {
        try { hotkey.destroy(); } catch (cleanupError) { remaining.push(hotkey); }
      }
      hotkeys = remaining;
      if (reloadTimer) {
        try { reloadTimer.stop(); reloadTimer = null; } catch (_) { /* retain the timer so cleanup can be retried */ }
      }
      if (candidate) {
        try {
          candidate.stop();
          if (typeof candidate.destroy === 'function') candidate.destroy();
          if (watcher === candidate) watcher = null;
        } catch (_) {
          watcher = candidate;
        }
      }
      started = false;
      cleanupPending = hotkeys.length > 0 || watcher !== null || reloadTimer !== null;
      throw error;
    }
  }

  function stop() {
    started = false;
    if (reloadTimer) {
      try { reloadTimer.stop(); reloadTimer = null; }
      catch (_) { /* retain the handle so stop() can retry */ }
    }
    if (watcher) {
      try {
        watcher.stop();
        if (typeof watcher.destroy === 'function') watcher.destroy();
        watcher = null;
      } catch (_) { /* retain the handle so stop() can retry */ }
    }
    const remaining = [];
    for (const hotkey of hotkeys) {
      try { hotkey.destroy(); } catch (_) { remaining.push(hotkey); }
    }
    hotkeys = remaining;
    cleanupPending = hotkeys.length > 0 || watcher !== null || reloadTimer !== null;
    return controller;
  }

  const controller = {
    start,
    stop,
    getState: () => ({ active: started, cleanupPending, hotkeyCount: hotkeys.length, watching: watcher !== null, emergencyReloadEnabled: enableEmergencyReload }),
  };
  return controller;
}

module.exports = { createAutoReload };
