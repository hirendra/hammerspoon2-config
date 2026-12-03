'use strict';

// Clipboard.spoon2: clipboard history as a GridCraft grid. The implementation is in
// ./lib/clipboard.js, inside the bundle. GridCraft, the grid configuration and the
// chord check are passed in by the caller, so this directory is installable on its own.
//
//     const clipboard = hs.spoons.load("Clipboard.spoon2").createController({
//       hs, GridCraft, gridConfig, mods: ["ctrl", "cmd", "alt"], key: "v",
//       dir: "/Users/me/Library/Application Support/Hammerspoon 2/clipboard-history",
//     }).start();
//
// Importing this file is inert: nothing is watched and no key is bound until start().

const { createClipboard, label, KEYS, CLEAR_KEY } = require('./lib/clipboard.js');

/** Called automatically on load. Inert. */
function init() {
  return module.exports;
}

module.exports = { init, createController: createClipboard, label, KEYS, CLEAR_KEY };
