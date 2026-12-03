'use strict';

// Compatibility facade: the Window Layouts implementation moved into the Spoon that
// owns it — Spoons/Layouts.spoon2/lib/layouts.js.
//
// v1 loaded the Layouts Spoon from `layoutsgrid.lua`. This file stays as the import
// path the rest of the config and the migration tests already use.
//
// Inert on import. createLayoutsGrid() reads persisted layouts and binds Hyper+8.

const Layouts = require('../Spoons/Layouts.spoon2/init.js');

module.exports = {
  createLayoutsGrid: options => Layouts.createGrid(options),
  bindLayoutsURL: (hs, layoutsGrid) => Layouts.bindURL(hs, layoutsGrid),
};
