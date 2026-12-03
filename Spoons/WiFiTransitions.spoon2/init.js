'use strict';

// WiFiTransitions.spoon2 — react to Wi-Fi SSID changes.
//
// Ported from the Hammerspoon 1 WiFiTransitions Spoon. The implementation is in
// ./lib/watcher.js, inside the bundle; how a location is derived from the network
// is config-specific and is injected, so nothing here requires a path outside the
// Spoon and the directory is installable on its own.
//
// Importing this file registers no listener. This config's init.js builds a watcher
// at load with firewall reconciliation as its callback, matching v1.

const { createWifiWatcher } = require('./lib/watcher.js');

let watcher = null;

/**
 * Builds a watcher without storing it on the Spoon.
 *
 * Accepts either the full option object or, for compatibility with the pre-Spoon
 * call site, a bare `onTransition` function.
 *
 * @param {Function|object} [optionsOrCallback] `onTransition`, or the option object
 *   documented in ./lib/watcher.js.
 * @returns {{start: Function, stop: Function, isRunning: boolean}}
 */
function createController(optionsOrCallback) {
  const options = typeof optionsOrCallback === 'function'
    ? { onTransition: optionsOrCallback }
    : (optionsOrCallback || {});
  return createWifiWatcher(options);
}

/** Called automatically on load. Inert: no Wi-Fi listener is registered. */
function init() {
  return module.exports;
}

/** Registers the SSID listener behind the Hammerspoon-1-absence guard. */
function start(optionsOrCallback) {
  if (!watcher) watcher = createController(optionsOrCallback);
  const changed = watcher.start();
  if (changed) console.log('[WiFiTransitions] started (ssidChange)');
  return module.exports;
}

/** Removes the SSID listener. Safe before start(). */
function stop() {
  if (watcher && watcher.stop()) console.log('[WiFiTransitions] stopped');
  return module.exports;
}

/** @returns {{active: boolean}} */
function getState() {
  return { active: !!watcher && watcher.isRunning };
}

module.exports = { init, start, stop, getState, createController };
