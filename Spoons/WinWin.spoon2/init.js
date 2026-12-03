'use strict';

// WinWin.spoon2 — incremental window move/resize, undo history, cursor centering
// and the Hyper+R action grid.
//
// Ported from the Hammerspoon 1 WinWin Spoon, which `resizegrid.lua` loaded for its
// 20 resize actions. The implementation is in ./lib/resize.js, inside the bundle:
// nothing here requires a path outside the Spoon, so the directory is installable
// on its own (see docs/spoons-guide.html).
//
// Unlike the window-snapping Spoons, WinWin owns no persistent hotkey of its own.
// It is an action library plus one GridCraft grid, so there is no start()/stop()
// pair to manage: the grid installs its own root trigger when it is constructed,
// and the caller owns that object's lifetime.
//
// Importing this file is inert. Calling createGrid() is NOT: it binds Hyper+R.

const { createResizeActions, createResizeGrid } = require('./lib/resize.js');

/**
 * Builds the 20 resize actions (21 with centredSquare) without creating a grid or binding anything.
 *
 * Useful for composing the actions into a different grid, and for tests that need
 * to assert the action set without installing a trigger.
 *
 * @param {object} options
 * @param {object} options.GridCraft GridCraft Spoon (Action/Icon are used).
 * @param {object} options.hs        Hammerspoon root object.
 * @param {Function} options.HSRect  Rect constructor.
 * @param {Function} [options.centredSquare] (win) => boolean; adds "Centred Square" on g.
 * @returns {object[][]} Rows of GridCraft actions.
 */
function createActions(options) {
  return createResizeActions(options);
}

/**
 * Builds the Window Resize grid and installs its root trigger (Hyper+R).
 *
 * Side-effecting by design — this is the call that makes the grid reachable from
 * the keyboard, so `init.js` only makes it behind the migration's v1-absence and
 * duplicate-binding checks.
 *
 * @param {object} options
 * @param {object} options.GridCraft  GridCraft Spoon.
 * @param {object} options.gridConfig Shared grid configuration (chords, registry).
 * @param {object} options.hs         Hammerspoon root object.
 * @param {Function} options.HSRect   Rect constructor.
 * @param {Function} [options.centredSquare] (win) => boolean; adds "Centred Square" on g.
 * @returns {object} The GridCraft grid.
 */
function createGrid(options) {
  return createResizeGrid(options);
}

/** Called automatically on load. Inert: no window is read, no key is bound. */
function init() {
  return module.exports;
}

module.exports = { init, createActions, createGrid };
