'use strict';

// MiroWindowsManager.spoon2 — Spoon surface for Hyper+arrow / Hyper+F snapping.
//
// This is a real Spoon bundle, not a pointer at config code: the implementation
// lives in ./lib and nothing here requires a path outside the bundle, so the
// directory can be installed on its own (see docs/spoons-guide.html).
//
// Lifecycle follows the documented v2 conventions:
//   init()  — called automatically by hs.spoons.load(); safe to call repeatedly.
//   start() — installs the hotkeys. Nothing is bound before this.
//   stop()  — destroys them.
//
// Chords are fixed at v1's Hyper+arrows / Hyper+F rather than configurable:
// the two-opposing-arrows "fill axis" gesture depends on press/release pairs on a
// known chord, and the migration's conflict checks are written against those keys.
// `bindHotkeys()` therefore selects *which* actions to bind, not which keys.

const { createSnapController, SUPPORTED_KEYS } = require('./lib/snap.js');

let controller = null;
let selectedKeys = null;

/**
 * Builds a controller without storing it on the Spoon. Used by `modules/window.js`,
 * which composes this Spoon with WindowScreenLeftAndRight and needs to run both
 * preflights before either binds.
 *
 * @param {object} [options]
 * @param {object} [options.hs]      Hammerspoon root; defaults to the global.
 * @param {Function} [options.HSRect] Rect constructor; defaults to the global.
 * @param {string[]} [options.keys]  Subset of SUPPORTED_KEYS. Omit for all of them.
 * @returns {object} A controller exposing start/stop/preflight/bind/getState.
 */
function createController(options = {}) {
  return createSnapController(options);
}

/** Called automatically on load. Deliberately inert: no hotkey, no window query. */
function init() {
  return module.exports;
}

/**
 * Selects which snap actions `start()` will bind.
 * @param {Record<string, unknown>} mapping Action names (`up`, `down`, `left`,
 *   `right`, `f`) mapped to a truthy value to enable them. Chords are fixed.
 */
function bindHotkeys(mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new TypeError('[MiroWindowsManager] bindHotkeys() needs an object of action names');
  }
  const requested = Object.keys(mapping).filter(name => mapping[name]);
  const unknown = requested.filter(name => !SUPPORTED_KEYS.includes(name));
  if (unknown.length) {
    throw new TypeError(`[MiroWindowsManager] unknown actions: ${unknown.join(', ')}`);
  }
  // Preserve canonical order so teardown order does not depend on object key order.
  selectedKeys = SUPPORTED_KEYS.filter(name => requested.includes(name));
  return module.exports;
}

/**
 * Installs the hotkeys. Refuses if any chord is already claimed, or if macOS
 * reports one unassignable.
 * @param {object} [options] Passed through to createController() on first start.
 */
function start(options = {}) {
  if (!controller) {
    controller = createSnapController({ ...options, keys: options.keys ?? selectedKeys ?? undefined });
  }
  const result = controller.start();
  if (result === false) {
    console.error('[MiroWindowsManager] start failed; bindings were rolled back');
    return false;
  }
  console.log(`[MiroWindowsManager] started (${controller.getState().count} hotkeys)`);
  return module.exports;
}

/** Destroys the hotkeys. Safe before start(). Retries any handle that refused to die. */
function stop() {
  if (controller) {
    controller.stop();
    console.log('[MiroWindowsManager] stopped');
  }
  return module.exports;
}

/** @returns {{active: boolean, cleanupPending: boolean, count: number}} */
function getState() {
  return controller ? controller.getState() : { active: false, cleanupPending: false, count: 0 };
}

module.exports = {
  init, start, stop, bindHotkeys, getState, createController,
  supportedKeys: SUPPORTED_KEYS,
};
