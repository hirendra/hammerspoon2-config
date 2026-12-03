'use strict';

// Coffee.spoon2 — keep the Mac awake from the menubar.
//
// Ported from necrom4's Hammerspoon 1 Coffee Spoon, which `init.lua` loaded as:
//
//     Install:andUse("Coffee")
//     spoon.Coffee.durations = { 15, 30, 60, 120, 300 }
//     spoon.Coffee:start()
//
// That v1 call shape is preserved: set `.durations` (and optionally
// `.lowBatteryThreshold`) before `start()`, and the values are picked up when the
// controller is built. The implementation is in ./lib/coffee.js, inside the bundle,
// with no requires reaching outside it — so this directory is installable on its own.
//
// HISTORY WORTH KNOWING: an earlier step of this migration shipped a 50-line
// `Caffeine.spoon2` that only called `hs.power.preventSleep('display')`. It had no
// duration menu, no countdown, no persistence and no power watchers, while a much
// fuller port sat unused in `modules/coffee.js`. This Spoon replaces it, restores
// the v1 name, and uses that fuller port. `setState()` below is retained from the
// Caffeine surface so existing callers keep working unchanged.
//
// Importing this file is inert: no menubar item, no sleep assertion, no watcher.

const {
  createCoffee,
  createCaffeinateSpoonAdapter,
  createCaffeinateActions,
  parseDuration,
  parseTimeOfDay,
} = require('./lib/coffee.js');

let controller = null;

/** Builds the controller on first use, honouring whatever config was set on the Spoon. */
function ensureController(options = {}) {
  if (!controller) {
    controller = createCoffee(options.hs ?? globalThis.hs, {
      durations: module.exports.durations,
      lowBatteryThreshold: module.exports.lowBatteryThreshold,
      ...options,
    });
  }
  return controller;
}

/**
 * Builds a controller without storing it on the Spoon — for tests and for callers
 * that want a second, independent instance.
 *
 * @param {object} [options]
 * @param {object} [options.hs] Hammerspoon root; defaults to the global.
 * @param {number[]} [options.durations] Menu durations in minutes.
 * @param {number} [options.lowBatteryThreshold] Percentage at which to end a session.
 * @returns {object} The Coffee controller.
 */
function createController(options = {}) {
  return createCoffee(options.hs ?? globalThis.hs, options);
}

/** Called automatically on load. Deliberately inert; `durations` is read at start(). */
function init() {
  return module.exports;
}

/**
 * Adds the menubar item, restores any saved session, and registers power watchers.
 * Safe to call twice.
 */
function start(options = {}) {
  ensureController(options).start();
  console.log(`[Coffee] started (durations: ${module.exports.durations.join(', ')} min)`);
  return module.exports;
}

/** Ends any session, removes the menubar item, and deregisters the watchers. */
function stop() {
  if (controller) {
    controller.stop();
    console.log('[Coffee] stopped');
  }
  return module.exports;
}

/** Toggles between an indefinite session and off — the menubar item's click action. */
function toggle() {
  ensureController().toggle();
  return module.exports;
}

/**
 * Starts a session.
 * @param {number} [minutes] Session length. Omit for an indefinite session.
 */
function startSession(minutes) {
  ensureController().startSession(minutes);
  return module.exports;
}

/**
 * Keeps the display awake as well as the system during sessions. Persisted, and
 * shown as "Keep display awake" in the menubar menu.
 * @param {boolean} value
 */
function setKeepDisplayAwake(value) {
  ensureController().setKeepDisplayAwake(value);
  return module.exports;
}

/** Ends the current session, if any. */
function endSession() {
  ensureController().endSession();
  return module.exports;
}

/**
 * Boolean sleep-prevention switch: `true` starts an indefinite session, `false`
 * ends it.
 *
 * Retained from the `Caffeine.spoon2` surface this Spoon replaces, because
 * `createCaffeinateSpoonAdapter()` and the Hyper+A Actions Grid drive sleep
 * prevention through exactly this call. The adapter layers timed expiry on top, so
 * an indefinite session here plus the adapter's timer is what produces the grid's
 * 15/30/60/120/300-minute choices.
 *
 * @param {boolean} value
 */
function setState(value) {
  return value ? startSession() : endSession();
}

/**
 * Selects a hotkey for toggling a session. Unlike the window Spoons, Coffee has no
 * v1 chord to preserve, so the caller picks the keys outright.
 *
 * @param {object} mapping e.g. `{ toggle: [["cmd","alt"], "c"] }`.
 */
function bindHotkeys(mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new TypeError('[Coffee] bindHotkeys() needs an object such as { toggle: [mods, key] }');
  }
  const hs = globalThis.hs;
  if (mapping.toggle) {
    if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function') {
      throw new TypeError('[Coffee] hs.hotkey.bind() is unavailable');
    }
    const [mods, key] = mapping.toggle;
    hs.hotkey.bind(mods, key, () => toggle());
  }
  return module.exports;
}

/**
 * @returns {{session: number|null, keepDisplayAwake: boolean, endOnLowBattery: boolean,
 *            started: boolean, cleanupPending: boolean}}
 *   `session` is null when off, 0 when indefinite, else the end time in epoch ms.
 */
function getState() {
  return controller
    ? controller.getState()
    : { session: null, keepDisplayAwake: false, endOnLowBattery: false, started: false, cleanupPending: false };
}

/**
 * Wraps a `setState(bool)` target with timed expiry, for the Actions Grid's
 * fixed-duration choices. Defaults to wrapping this Spoon.
 *
 * @param {object} [target] Anything exposing setState(bool); defaults to the Spoon.
 * @param {object} [api] Hammerspoon root; defaults to the global.
 * @param {object} [options]
 * @param {boolean} [options.keepDisplayAwake] Turn on "Keep display awake" whenever
 *   the adapter starts a session.
 */
function createCaffeinateAdapter(target = module.exports, api = globalThis.hs, options = {}) {
  return createCaffeinateSpoonAdapter(target, api, options);
}

module.exports = {
  // v1-compatible configuration, read when the controller is first built.
  durations: [15, 30, 60, 120, 300],
  lowBatteryThreshold: 15,

  init, start, stop, toggle, startSession, endSession, setState, setKeepDisplayAwake,
  bindHotkeys, getState, createController,

  // Actions Grid integration.
  createCaffeinateAdapter,
  createCaffeinateActions,

  // Duration parsers, exported for the Custom…/Until… prompts and for tests.
  parseDuration, parseTimeOfDay,
};
