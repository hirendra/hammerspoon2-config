'use strict';

// Compatibility facade: the Alt+S shortcut sheet moved into the Spoon that owns it —
// Spoons/KSheet.spoon2/lib/cheatsheet.js.
//
// v1 loaded the KSheet Spoon from `modules/cheatsheetM.lua`. This file stays as the
// import path `init.js` and the migration tests already use.
//
// Inert on import; the returned controller's start() installs Alt+S.

const KSheet = require('../Spoons/KSheet.spoon2/init.js');

module.exports = {
  createHotkeyCheatsheet: (options = {}) => KSheet.createController(options),
};
