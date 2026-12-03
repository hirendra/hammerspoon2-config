'use strict';

// WindowScreenLeftAndRight — move the focused window to the next display.
//
// Ported from the Hammerspoon 1 Spoon of the same name, which `windowmgmt.lua`
// bound to Cmd+Ctrl+Left / Cmd+Ctrl+Right.
//
// Placement matches v1. The v1 Spoon called `moveOneScreenWest()`/`East()` with no
// arguments, and Hammerspoon 1's `moveToScreen` maps the frame with
// `theScreen:fromUnitRect(self:screen():toUnitRect(self:frame()))`: the window keeps
// its position and size *relative* to the display, with no size preservation and
// no bounds clamp. That is the normalised mapping below, so on displays of different
// shape the window is rescaled proportionally, as it was in v1.
//
// Importing this file binds nothing and moves no window; see ../init.js.

const { createHotkeySet } = require('./hotkey-set.js');

const CMD_CTRL = ['cmd', 'ctrl'];
const SUPPORTED_KEYS = ['screen-left', 'screen-right'];

// Wording is shared with MiroWindowsManager so that `modules/window.js`, which
// composes both Spoons, raises one consistent set of errors.
const MESSAGES = {
  conflict: 'Hammerspoon 2 shortcut already active',
  unassignable: 'Window shortcut is unavailable at the macOS level',
  rollbackPending: 'Window hotkey rollback is incomplete; call stop() to retry cleanup before starting again',
  badKeys: 'Window hotkeys keys must be a unique array of supported binding names',
};

function assertApis(hs, HSRect) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      !hs.window || typeof hs.window.focusedWindow !== 'function' || typeof HSRect !== 'function') {
    throw new TypeError('Window management requires the documented hotkey, window, and HSRect APIs');
  }
}

function assertKeys(keys, vocabulary) {
  if (!Array.isArray(keys) || keys.some(key => !vocabulary.includes(key)) ||
      new Set(keys).size !== keys.length) {
    throw new TypeError(MESSAGES.badKeys);
  }
}

function createScreenController({ hs = globalThis.hs, HSRect = globalThis.HSRect, keys } = {}) {
  assertApis(hs, HSRect);
  const selectedKeys = keys == null ? SUPPORTED_KEYS.slice() : keys;
  assertKeys(selectedKeys, SUPPORTED_KEYS);

  const hotkeys = createHotkeySet({ hs, logLabel: '[Window Management]', messages: MESSAGES });
  let started = false;

  function withFocusedWindow(action) {
    const win = hs.window.focusedWindow();
    if (!win) return false;
    return action(win);
  }

  // Every geometry value is validated before use: a display that is waking, or a
  // window mid-animation, can report non-finite or zero-sized frames, and dividing
  // by those would hand macOS a NaN frame and lose the window off-screen.
  function moveOneScreen(win, direction) {
    const source = win && win.screen;
    if (!source || !source.frame) return false;
    const target = direction === 'left'
      ? (typeof source.toWest === 'function' ? source.toWest() : null)
      : (typeof source.toEast === 'function' ? source.toEast() : null);
    // No display in that direction: a no-op, not an error.
    if (!target || !target.frame) return false;
    const frame = win.frame;
    const a = source.frame;
    const b = target.frame;
    if (!frame || ![
      frame.x, frame.y, frame.w, frame.h,
      a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h,
    ].every(Number.isFinite) || a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return false;
    // Normalise against the source display, then re-project onto the target.
    const nx = (frame.x - a.x) / a.w;
    const ny = (frame.y - a.y) / a.h;
    const nw = frame.w / a.w;
    const nh = frame.h / a.h;
    if (![nx, ny, nw, nh].every(Number.isFinite)) return false;
    return !!win.moveAndResize(new HSRect(b.x + nx * b.w, b.y + ny * b.h, nw * b.w, nh * b.h));
  }

  // Canonical order, independent of how the caller lists its keys.
  function bindingSpecs() {
    return [
      {
        name: 'screen-left', mods: CMD_CTRL, key: 'left',
        bind: () => hotkeys.add(CMD_CTRL, 'left', () => withFocusedWindow(win => moveOneScreen(win, 'left'))),
      },
      {
        name: 'screen-right', mods: CMD_CTRL, key: 'right',
        bind: () => hotkeys.add(CMD_CTRL, 'right', () => withFocusedWindow(win => moveOneScreen(win, 'right'))),
      },
    ].filter(spec => selectedKeys.includes(spec.name));
  }

  function preflight() {
    if (hotkeys.cleanupPending) throw new Error(MESSAGES.rollbackPending);
    hotkeys.preflight(bindingSpecs());
  }

  function bind() {
    for (const spec of bindingSpecs()) {
      if (!spec.bind()) {
        hotkeys.rollback();
        started = false;
        return false;
      }
    }
    started = true;
    return controller;
  }

  function start() {
    if (hotkeys.cleanupPending) throw new Error(MESSAGES.rollbackPending);
    if (started) return controller;
    preflight();
    return bind();
  }

  function stop() {
    hotkeys.rollback();
    started = false;
    return controller;
  }

  const controller = {
    start,
    stop,
    preflight,
    bind,
    getState: () => ({ active: started, cleanupPending: hotkeys.cleanupPending, count: hotkeys.count }),
    moveOneScreen,
  };
  return controller;
}

module.exports = { createScreenController, SUPPORTED_KEYS, MESSAGES, CMD_CTRL };
