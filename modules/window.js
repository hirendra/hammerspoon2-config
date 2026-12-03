'use strict';

// Compatibility facade over the two window Spoons.
//
// Before the Spoon migration this file *was* the window implementation. The code
// now lives inside the two `.spoon2` bundles that own it:
//
//   Hyper+arrows, Hyper+F        -> Spoons/MiroWindowsManager.spoon2
//   Cmd+Ctrl+Left / Right        -> Spoons/WindowScreenLeftAndRight.spoon2
//
// Those were two separate Spoons under Hammerspoon 1 and are two separate Spoons
// here, but v1's `windowmgmt.lua` treated them as one keyboard surface, and the
// rest of this config (plus the migration tests) still calls a single factory. So
// this facade keeps `createWindowModule({ hs, HSRect, keys })` behaving exactly as
// it did, and fans the work out to whichever Spoons the selected keys belong to.
//
// The one thing a naive fan-out would break is the all-or-nothing guarantee: a
// conflicting chord must leave the keyboard untouched. Both Spoons therefore expose
// `preflight()` and `bind()` separately, and this facade runs *every* preflight
// before *any* bind.
//
// Importing this file is inert. Nothing binds until start() is called.

const Miro = require('../Spoons/MiroWindowsManager.spoon2/init.js');
const ScreenTransfer = require('../Spoons/WindowScreenLeftAndRight.spoon2/init.js');

// Canonical order. `count`, preflight order, and teardown order all follow this
// list rather than the caller's argument order, so they stay stable.
const SUPPORTED_KEYS = [...Miro.supportedKeys, ...ScreenTransfer.supportedKeys];

function createWindowModule({ hs = globalThis.hs, HSRect = globalThis.HSRect, keys } = {}) {
  // Asserted here as well as in each Spoon, so an empty key selection still fails
  // fast on a missing API instead of silently constructing a no-op controller.
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      !hs.window || typeof hs.window.focusedWindow !== 'function' || typeof HSRect !== 'function') {
    throw new TypeError('Window management requires the documented hotkey, window, and HSRect APIs');
  }

  const selectedKeys = keys == null ? SUPPORTED_KEYS.slice() : keys;
  if (!Array.isArray(selectedKeys) || selectedKeys.some(key => !SUPPORTED_KEYS.includes(key)) ||
      new Set(selectedKeys).size !== selectedKeys.length) {
    throw new TypeError('Window hotkeys keys must be a unique array of supported binding names');
  }

  // Both sub-controllers are always built, even with an empty key share, so the
  // geometry helpers below stay available regardless of what was selected.
  const snap = Miro.createController({
    hs, HSRect, keys: selectedKeys.filter(key => Miro.supportedKeys.includes(key)),
  });
  const screens = ScreenTransfer.createController({
    hs, HSRect, keys: selectedKeys.filter(key => ScreenTransfer.supportedKeys.includes(key)),
  });
  const parts = [snap, screens];

  let started = false;

  const anyCleanupPending = () => parts.some(part => part.getState().cleanupPending);

  function start() {
    if (anyCleanupPending()) {
      throw new Error('Window hotkey rollback is incomplete; call stop() to retry cleanup before starting again');
    }
    if (started) return controller;

    // Check everything first: a throw here must not have bound anything.
    for (const part of parts) part.preflight();

    for (const part of parts) {
      if (part.bind() === false) {
        // One Spoon failed to bind after preflight passed. Roll the whole surface
        // back rather than leaving half a keyboard live.
        for (const other of parts) other.stop();
        started = false;
        return false;
      }
    }
    started = true;
    return controller;
  }

  function stop() {
    for (const part of parts) part.stop();
    started = false;
    return controller;
  }

  const controller = {
    start,
    stop,
    getState: () => ({
      active: started,
      cleanupPending: anyCleanupPending(),
      count: parts.reduce((total, part) => total + part.getState().count, 0),
    }),
    // Geometry helpers, re-exposed from whichever Spoon implements each one.
    nextStep: (...args) => snap.nextStep(...args),
    fullDimension: (...args) => snap.fullDimension(...args),
    cycleCenteredSize: (...args) => snap.cycleCenteredSize(...args),
    moveOneScreen: (...args) => screens.moveOneScreen(...args),
  };
  return controller;
}

module.exports = { createWindowModule, SUPPORTED_KEYS };
