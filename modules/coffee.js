'use strict';

// Compatibility facade: the Coffee implementation moved into the Spoon that owns
// it — Spoons/Coffee.spoon2/lib/coffee.js.
//
// v1's `init.lua` loaded and started the Coffee Spoon, so this is Spoon code, not
// config code. This file stays as the import path `init.js`, `grids/actions.js` and
// the migration tests already use.
//
// Inert on import; the returned controller's start() adds the menubar item.

const Coffee = require('../Spoons/Coffee.spoon2/init.js');
const implementation = require('../Spoons/Coffee.spoon2/lib/coffee.js');

module.exports = {
  // Positional signature kept from the pre-Spoon module: (hs, options).
  createCoffee: (api = globalThis.hs, options = {}) => implementation.createCoffee(api, options),
  createCaffeinateSpoonAdapter: (spoon, api = globalThis.hs, options = {}) =>
    implementation.createCaffeinateSpoonAdapter(spoon, api, options),
  createCaffeinateActions: options => implementation.createCaffeinateActions(options),
  parseDuration: implementation.parseDuration,
  parseTimeOfDay: implementation.parseTimeOfDay,
  // The Spoon itself, for callers that want the start()/stop()/setState() surface.
  Spoon: Coffee,
};
