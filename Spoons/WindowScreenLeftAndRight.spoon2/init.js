'use strict';

// WindowScreenLeftAndRight.spoon2 — Spoon surface for Cmd+Ctrl+Left/Right display
// transfer, ported from the v1 Spoon `windowmgmt.lua` loaded.
//
// Self-contained: the implementation is in ./lib and nothing here requires a path
// outside the bundle, so the directory is installable on its own.
//
// Lifecycle mirrors the documented v2 conventions — init() runs on load and is
// inert, start() installs the two hotkeys, stop() removes them. Chords are fixed at
// v1's Cmd+Ctrl+arrows, so `bindHotkeys()` selects which actions to bind.

const { createScreenController, SUPPORTED_KEYS } = require('./lib/screens.js');

let controller = null;
let selectedKeys = null;

/**
 * Builds a controller without storing it on the Spoon, so `modules/window.js` can
 * preflight this Spoon alongside MiroWindowsManager before either one binds.
 *
 * @param {object} [options]
 * @param {object} [options.hs]       Hammerspoon root; defaults to the global.
 * @param {Function} [options.HSRect] Rect constructor; defaults to the global.
 * @param {string[]} [options.keys]   Subset of `screen-left` / `screen-right`.
 * @returns {object} A controller exposing start/stop/preflight/bind/getState.
 */
function createController(options = {}) {
  return createScreenController(options);
}

/** Called automatically on load. Inert by design: binds nothing, moves nothing. */
function init() {
  return module.exports;
}

/**
 * Selects which transfer actions `start()` will bind.
 * @param {Record<string, unknown>} mapping `screen-left` / `screen-right` mapped to
 *   a truthy value to enable them. Chords are fixed for v1 parity.
 */
function bindHotkeys(mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new TypeError('[WindowScreenLeftAndRight] bindHotkeys() needs an object of action names');
  }
  const requested = Object.keys(mapping).filter(name => mapping[name]);
  const unknown = requested.filter(name => !SUPPORTED_KEYS.includes(name));
  if (unknown.length) {
    throw new TypeError(`[WindowScreenLeftAndRight] unknown actions: ${unknown.join(', ')}`);
  }
  selectedKeys = SUPPORTED_KEYS.filter(name => requested.includes(name));
  return module.exports;
}

/** Installs the hotkeys behind the v1-running, conflict, and assignability guards. */
function start(options = {}) {
  if (!controller) {
    controller = createScreenController({ ...options, keys: options.keys ?? selectedKeys ?? undefined });
  }
  const result = controller.start();
  if (result === false) {
    console.error('[WindowScreenLeftAndRight] start failed; bindings were rolled back');
    return false;
  }
  console.log(`[WindowScreenLeftAndRight] started (${controller.getState().count} hotkeys)`);
  return module.exports;
}

/** Destroys the hotkeys. Safe before start(). */
function stop() {
  if (controller) {
    controller.stop();
    console.log('[WindowScreenLeftAndRight] stopped');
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
