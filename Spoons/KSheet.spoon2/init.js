'use strict';

// KSheet.spoon2 — Alt+S shows the frontmost application's menu shortcuts.
//
// Ported from ashfinal's Hammerspoon 1 KSheet Spoon, which `modules/cheatsheetM.lua`
// bound to Alt+S. As in v1, the sheet lists every keyboard shortcut in the
// frontmost app's menu bar, read through the accessibility tree
// (./lib/menu-shortcuts.js), rendered as HTML (./lib/sheet-html.js) in an
// `hs.ui.webview` window (./lib/cheatsheet.js). Escape, Q, Alt+S again, or a
// click closes it.
//
// Importing this file binds nothing; start() installs Alt+S.

const { createHotkeyCheatsheet } = require('./lib/cheatsheet.js');

let controller = null;

/**
 * Builds a controller without storing it on the Spoon.
 * @param {object} [options]
 * @param {object} [options.hs] Hammerspoon root; defaults to the global.
 * @returns {object} A controller exposing start/stop/getState.
 */
function createController(options = {}) {
  return createHotkeyCheatsheet(options);
}

/** Called automatically on load. Inert by design. */
function init() {
  return module.exports;
}

/** Binds Alt+S, or re-enables it if it was stopped. */
function start(options = {}) {
  if (!controller) controller = createHotkeyCheatsheet(options);
  controller.start();
  console.log('[KSheet] started (Alt+S shows the frontmost app\'s menu shortcuts)');
  return module.exports;
}

/** Closes the sheet and disables Alt+S; start() re-enables the same binding. */
function stop() {
  if (controller) {
    controller.stop();
    console.log('[KSheet] stopped');
  }
  return module.exports;
}

/** Shows the sheet for `app`, or for the frontmost application. */
function show(app) {
  if (!controller) controller = createHotkeyCheatsheet();
  controller.show(app);
  return module.exports;
}

/** Closes the sheet if it is open. */
function hide() {
  if (controller) controller.hide();
  return module.exports;
}

/** @returns {{active: boolean, visible: boolean}} */
function getState() {
  return controller ? controller.getState() : { active: false, visible: false };
}

module.exports = { init, start, stop, show, hide, getState, createController };
