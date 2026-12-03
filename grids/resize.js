'use strict';

// Compatibility facade: the Window Resize implementation moved into the Spoon that
// owns it — Spoons/WinWin.spoon2/lib/resize.js.
//
// v1 loaded the WinWin Spoon from `resizegrid.lua`, so the resize actions belong to
// that Spoon rather than to this config. This file stays as the import path the rest
// of the config and the migration tests already use.
//
// Inert on import. createResizeGrid() binds Hyper+R; createResizeActions() does not.

const WinWin = require('../Spoons/WinWin.spoon2/init.js');

module.exports = {
  createResizeActions: options => WinWin.createActions(options),
  createResizeGrid: options => WinWin.createGrid(options),
};
