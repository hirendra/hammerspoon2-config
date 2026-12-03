'use strict';

// Compatibility facade: the F18 tiling overlay moved into the Spoon that owns it —
// Spoons/GridTile.spoon2/lib/grid-tile.js.
//
// v1's `init.lua` loaded and started the GridTile Spoon directly. This file stays as
// the import path the migration tests already use.
//
// Note the positional signature, kept from the pre-Spoon module: (hs, HSRect).
//
// Inert on import; the returned controller's start() binds F18.

const GridTile = require('../Spoons/GridTile.spoon2/init.js');

module.exports = {
  createGridTile: (hs = globalThis.hs, HSRect = globalThis.HSRect) =>
    GridTile.createController({ hs, HSRect }),
};
