'use strict';

// Guarded Wi-Fi SSID transition watcher.
//
// Ported from the Hammerspoon 1 WiFiTransitions Spoon, which `init.lua` loaded and
// `modules/firewall.lua` configured with `actOnNilTransitions = true` plus an
// SSID-change callback that re-ran location and firewall reconciliation.
//
// Two v1 behaviours are deliberately preserved:
//
//   * Nil transitions count. Disconnecting from Wi-Fi entirely is a transition the
//     callback must see, because "no network" is itself a location signal. The
//     listener is therefore invoked for every `ssidChange`, including one carrying
//     no SSID — this is v1's `actOnNilTransitions`.
//   * What happens on a transition is the caller's callback. This config passes
//     firewall reconciliation (modules/system.js), as v1 did; with no callback the
//     watcher only notifies.
//
// What the Spoon does NOT own: how a location is derived from the network. That is
// config-specific, so it arrives as the injected `refreshLocation` callback and the
// bundle stays self-contained.
//
// Importing this file registers nothing; start() installs the listener.

/**
 * @param {object} options
 * @param {object} [options.hs] Hammerspoon root; defaults to the global.
 * @param {Function} [options.onTransition] Called as `(info, location)` on every
 *   SSID change. When omitted, the watcher notifies instead.
 * @param {Function} [options.refreshLocation] Called before `onTransition` to
 *   recompute the current location; its return value is passed along. Defaults to
 *   a no-op returning undefined.
 * @param {Function} [options.notify] Used for the default no-callback notification.
 * @returns {{start: Function, stop: Function, isRunning: boolean}}
 */
function createWifiWatcher({
  hs = globalThis.hs,
  onTransition,
  refreshLocation = () => undefined,
  notify,
} = {}) {
  if (onTransition !== undefined && typeof onTransition !== 'function') {
    throw new TypeError('onTransition must be a function when provided');
  }
  if (!hs || !hs.wifi || typeof hs.wifi.on !== 'function' || typeof hs.wifi.off !== 'function') {
    throw new Error('Hammerspoon 2 Wi-Fi event API is unavailable');
  }

  let running = false;

  function report(message) {
    if (typeof notify === 'function') notify(message);
    else console.warn(`[WiFiTransitions] ${message}`);
  }

  // A throwing callback must not tear down the watcher: the next SSID change still
  // needs to be seen, so the error is logged and swallowed here.
  const listener = (info) => {
    const location = refreshLocation();
    try {
      if (onTransition) onTransition(info, location);
      else report(`Wi-Fi transition detected (${location})`);
    } catch (error) {
      console.error(`[WiFiTransitions] callback failed: ${String(error)}`);
    }
  };

  return {
    /** @returns {boolean} true if this call started the watcher, false if already running. */
    start() {
      if (running) return false;
      hs.wifi.on('ssidChange', listener);
      running = true;
      return true;
    },
    /** @returns {boolean} true if this call stopped the watcher, false if already idle. */
    stop() {
      if (!running) return false;
      // Clear `running` only after off() succeeds, so a thrown cleanup can be retried.
      hs.wifi.off('ssidChange', listener);
      running = false;
      return true;
    },
    get isRunning() { return running; },
  };
}

module.exports = { createWifiWatcher };
