'use strict';

// ModalMgr supervisor — the guarded Super-key hotkey supervisor.
//
// Ported from the Hammerspoon 1 ModalMgr Spoon. v1's ModalMgr was a *framework*:
// `init.lua` called `spoon.ModalMgr.supervisor:bind(superkey, "a", "App Actions
// Grid", function() ... end)` and supplied the action bodies itself. That split is
// preserved here on purpose — this file owns the supervisor machinery (chord
// guards, enable/disable, rollback) and knows nothing about what the actions do.
//
// The action bodies therefore arrive through the `handlers` option rather than a
// `require()` reaching out of the bundle, which is what keeps this `.spoon2`
// directory self-contained and installable on its own.
//
// Importing or creating a supervisor binds nothing.

/**
 * @param {object} options
 * @param {object} [options.hs]         Hammerspoon root; defaults to the global.
 * @param {object} [options.gridConfig] Supplies `hotkeys.super`, the Super chord.
 * @param {object} [options.GridCraft]  Passed through to the App Actions handler.
 * @param {object} [options.adapters]   Passed through to the App Actions handler.
 * @param {Function} [options.onUnavailable] Receives a human-readable message for
 *   any binding or action failure instead of it being thrown at the keypress.
 * @param {string[]} [options.keys]     Subset of `a`, `/`. Omit for both.
 * @param {object|Function} [options.handlers] The action bodies, as an object with
 *   `showAppActions` / `launchEspansoSearch`, or a function
 *   returning one. Resolved lazily on first keypress, never at construction, so a
 *   caller can wire up heavy action modules without paying for them at load time.
 */
function createSupervisor({
  hs = globalThis.hs,
  gridConfig = globalThis.gridConfig,
  GridCraft = globalThis.GridCraft,
  adapters = {},
  onUnavailable,
  keys,
  handlers = null,
} = {}) {
  const modifiers = gridConfig && gridConfig.hotkeys && gridConfig.hotkeys.super;
  if (!hs || !hs.hotkey || typeof hs.hotkey.create !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      !Array.isArray(modifiers) || !hs.task || typeof hs.task.runAsync !== 'function') {
    throw new TypeError('Super hotkeys require GridCraft config and documented Hammerspoon 2 hotkey/task APIs');
  }
  // The supervisor knows each action's chord and label; the body comes from the
  // injected handlers. v1 ModalMgr had exactly this division of labour.
  const allSpecs = [
    { key: 'a', label: 'App Actions', run: () => handler('showAppActions')({ hs, gridConfig, GridCraft, adapters, onUnavailable }) },
    { key: '/', label: 'Espanso Search', run: () => handler('launchEspansoSearch')({ hs }) },
  ];
  if (keys !== undefined && (!Array.isArray(keys) || keys.length === 0 ||
      keys.some(key => typeof key !== 'string' || !allSpecs.some(spec => spec.key === key)) ||
      new Set(keys).size !== keys.length)) {
    throw new TypeError('keys must be a non-empty array of unique Super action keys: a, /');
  }
  const specs = keys === undefined ? allSpecs : allSpecs.filter(spec => keys.includes(spec.key));
  let hotkeys = [];
  let cleanupPending = false;
  let actionHandlers = null;

  // Resolved on first use, not at construction, and cached thereafter. A missing
  // handler is reported through report()/onUnavailable like any other action
  // failure rather than crashing the keypress.
  function handler(name) {
    if (!actionHandlers) {
      actionHandlers = (typeof handlers === 'function' ? handlers() : handlers) || {};
    }
    const fn = actionHandlers[name];
    if (typeof fn !== 'function') {
      throw new Error(`ModalMgr supervisor has no '${name}' handler; pass one via the handlers option`);
    }
    return fn;
  }
  function sameSpec(a, b) {
    if (!a || !Array.isArray(a.mods) || a.key == null) return false;
    return a.mods.map(String).map(x => x.toLowerCase()).sort().join('+') ===
      modifiers.map(String).map(x => x.toLowerCase()).sort().join('+') &&
      String(a.key).toLowerCase() === b.key.toLowerCase();
  }
  function report(error, spec) {
    const message = `Super+${spec ? spec.key : '?'} (${spec ? spec.label : 'teardown'}): ${error && error.message ? error.message : String(error)}`;
    if (typeof onUnavailable === 'function') onUnavailable(message);
    else if (typeof console !== 'undefined' && console.warn) console.warn(`[super-hotkeys] ${message}`);
  }
  function start() {
    if (cleanupPending) throw new Error('Super hotkey rollback is incomplete; call stop() to retry cleanup before starting again');
    if (hotkeys.length) return controller;
    const active = hs.hotkey.getHotkeys();
    for (const spec of specs) {
      if (active.some(item => sameSpec(item, spec))) throw new Error(`Super+${spec.key} is already bound in Hammerspoon 2`);
      if (!hs.hotkey.assignable(modifiers, spec.key)) throw new Error(`Super+${spec.key} is unavailable at the macOS level`);
    }

    const created = [];
    const createdSpecs = [];
    try {
      for (const spec of specs) {
        const hk = hs.hotkey.create(modifiers, spec.key, () => {
          try { return spec.run(); } catch (error) { report(error, spec); return false; }
        }, null, null);
        if (!hk) throw new Error(`Could not create Super+${spec.key}`);
        created.push(hk);
        createdSpecs.push(spec);
        hk.message = spec.label;
        if (hk.enable() !== true) throw new Error(`Could not enable Super+${spec.key}`);
      }
      hotkeys = created;
      cleanupPending = false;
      return controller;
    } catch (error) {
      const remaining = [];
      for (let i = 0; i < created.length; i += 1) {
        try { created[i].destroy(); } catch (cleanupError) {
          remaining.push(created[i]);
          report(cleanupError, createdSpecs[i]);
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
      try { hk.destroy(); } catch (error) { remaining.push(hk); report(error); }
    }
    hotkeys = remaining;
    cleanupPending = remaining.length > 0;
    return controller;
  }
  const controller = {
    start,
    stop,
    getState: () => ({ active: hotkeys.length > 0, cleanupPending, count: hotkeys.length, keys: specs.map(({ key, label }) => ({ key, label })) }),
  };
  return controller;
}

// `createSuperHotkeys` is retained as an alias: it is the name the pre-Spoon
// module used, and `modules/super-hotkeys.js` still re-exports it under that name.
module.exports = { createSupervisor, createSuperHotkeys: createSupervisor };
