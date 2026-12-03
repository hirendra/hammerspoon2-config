'use strict';

// ModalMgr.spoon2 — modal/supervisor hotkey framework.
//
// Ported from the Hammerspoon 1 ModalMgr Spoon, which `init.lua`, `resizegrid.lua`
// and `cheatsheetM.lua` all depended on. v1 ModalMgr was a framework, not a feature:
// callers bound their own callbacks onto `spoon.ModalMgr.supervisor`. This Spoon
// keeps that shape, which is why it takes action bodies through `handlers` instead
// of requiring them — the bundle stays self-contained and installable on its own.
//
// Two surfaces:
//
//   createSupervisor()  the guarded Super-chord supervisor (./lib/supervisor.js).
//                       Replaces v1's `supervisor:bind(...)` + `supervisor:enter()`.
//   createModal()       a thin pass-through to the built-in hs.hotkey.createModal(),
//                       which is v2's native replacement for v1 ModalMgr's modal
//                       machinery. GridCraft uses this directly.
//
// This is NOT a Lua API compatibility shim: v1 method names are not reproduced.
//
// Importing this file binds nothing; the supervisor's start() installs the chords.

const { createSupervisor } = require('./lib/supervisor.js');

/**
 * Builds a Super-key supervisor. Binds nothing until its start() is called.
 *
 * @param {object} [options] See ./lib/supervisor.js for the full option list; the
 *   important one is `handlers`, which supplies the action bodies.
 * @returns {object} A controller exposing start/stop/getState.
 */
function createController(options = {}) {
  return createSupervisor(options);
}

/**
 * Creates a native Hammerspoon 2 modal hotkey group.
 *
 * Checked rather than assumed: `hs.hotkey.createModal()` is the v2 API this Spoon
 * depends on, and a clear TypeError here is far easier to diagnose than an
 * undefined-is-not-a-function thrown from inside a grid.
 *
 * @param {...unknown} args Forwarded to hs.hotkey.createModal().
 * @returns {object} The modal object.
 */
function createModal(...args) {
  const hs = globalThis.hs;
  if (!hs || !hs.hotkey || typeof hs.hotkey.createModal !== 'function') {
    throw new TypeError('hs.hotkey.createModal() unavailable');
  }
  return hs.hotkey.createModal(...args);
}

/** Called automatically on load. Inert: no chord is claimed, no modal created. */
function init() {
  return module.exports;
}

module.exports = {
  init,
  createSupervisor,
  // Alias kept because `init.js` and the migration tests call it this way.
  createController,
  createModal,
};
