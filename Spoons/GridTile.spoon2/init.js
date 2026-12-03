'use strict';

// GridTile.spoon2 — the F18 window-tiling overlay.
//
// Ported from the Hammerspoon 1 GridTile Spoon that `init.lua` loaded and started.
// The implementation is in ./lib/grid-tile.js, inside the bundle.
//
// The chord is F18 with no modifiers, which is what Karabiner Elements emits for a
// double-tap of F3 in this setup — so "double-tap F3" is the user-facing gesture and
// F18 is the mechanism. The v1 8x5 cell labels (including v1's duplicate uppercase
// `I`) are preserved verbatim so muscle memory carries over.
//
// Importing this file binds nothing; start() installs F18 behind the migration's
// v1-absence, duplicate-binding, and macOS-assignability guards.

const { createGridTile } = require('./lib/grid-tile.js');

let controller = null;

/**
 * Builds a controller without storing it on the Spoon.
 * @param {object} [options]
 * @param {object} [options.hs]       Hammerspoon root; defaults to the global.
 * @param {Function} [options.HSRect] Rect constructor; defaults to the global.
 * @returns {object} A controller exposing start/stop and the overlay entry point.
 */
function createController({ hs = globalThis.hs, HSRect = globalThis.HSRect } = {}) {
  return createGridTile(hs, HSRect);
}

/** Called automatically on load. Inert: no canvas, no hotkey, no window query. */
function init() {
  return module.exports;
}

/** Installs the unmodified F18 trigger. Throws if a guard refuses it. */
function start(options = {}) {
  if (!controller) controller = createController(options);
  controller.start();
  console.log('[GridTile] started (F18; double-tap F3)');
  return module.exports;
}

/** Destroys the F18 trigger. Safe before start(). */
function stop() {
  if (controller) {
    controller.stop();
    console.log('[GridTile] stopped');
  }
  return module.exports;
}

// No show() is exposed: the ported controller offers only start/stop, and the
// overlay is reachable solely through the F18 trigger. Adding a show() here would
// advertise an entry point the implementation does not have.
module.exports = { init, start, stop, createController };
