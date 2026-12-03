'use strict';

// Layouts.spoon2 — save, restore and delete named window layouts (Hyper+8).
//
// Ported from the Hammerspoon 1 Layouts Spoon that `layoutsgrid.lua` loaded. The
// implementation is in ./lib/layouts.js, inside the bundle: nothing here requires a
// path outside the Spoon, so the directory is installable on its own.
//
// Saved layouts are read from and written to `~/.hammerspoon2/layouts.json`.
//
// Like WinWin, this Spoon owns no standing hotkey: the grid installs its own root
// trigger when constructed, so there is no start()/stop() pair. Importing this file
// is inert; createGrid() is not — it reads persisted layouts and binds Hyper+8.

const { createLayoutsGrid, bindLayoutsURL } = require('./lib/layouts.js');

/**
 * Builds the Window Layouts grid, reading persisted layouts and installing the
 * root trigger (Hyper+8). Side-effecting by design.
 *
 * @param {object} options
 * @param {object} options.hs         Hammerspoon root object.
 * @param {object} options.GridCraft  GridCraft Spoon.
 * @param {object} options.gridConfig Shared grid configuration.
 * @param {Function} options.HSRect   Rect constructor.
 * @returns {object} The GridCraft grid.
 */
function createGrid(options) {
  return createLayoutsGrid(options);
}

/**
 * Registers the `hammerspoon2://layouts` URL route for an existing grid.
 *
 * Kept separate from createGrid() so a caller can have the grid without exposing a
 * URL surface. Callers must use `hammerspoon2://`; the v1 `hammerspoon://` scheme no
 * longer reaches this config.
 *
 * @param {object} hs Hammerspoon root object.
 * @param {object} layoutsGrid Grid returned by createGrid().
 */
function bindURL(hs, layoutsGrid) {
  return bindLayoutsURL(hs, layoutsGrid);
}

/** Called automatically on load. Inert: storage is not read until createGrid(). */
function init() {
  return module.exports;
}

module.exports = { init, createGrid, bindURL };
