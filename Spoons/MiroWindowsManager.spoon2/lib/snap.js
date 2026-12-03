'use strict';

// MiroWindowsManager — window snapping on Hyper+arrows and Hyper+F.
//
// Ported from the Hammerspoon 1 Spoon of the same name, which `init.lua` bound to
// Hyper+arrows for half/third snapping and Hyper+F for maximise. v1 leaned on
// `hs.grid`, which Hammerspoon 2 does not expose, so the 24x24 cell grid and v1's
// half-margin boundary compensation are reimplemented here on top of documented v2
// `hs.window` / `HSRect` calls.
//
// Importing this file binds nothing and touches no window. Hotkeys are installed
// only by `controller.start()`, which is in turn only reachable through the Spoon's
// own `start()` — see ../init.js.

const { createHotkeySet } = require('./hotkey-set.js');

const HYPER = ['cmd', 'shift', 'ctrl', 'alt'];
// Snap sizes cycled by repeated presses of the same arrow: half, third, two-thirds.
const STEP_SIZES = [1 / 2, 1 / 3, 2 / 3];
// v1 used a 24x24 grid with a 5px gutter; both are kept so snapped frames land in
// the same pixels they did under Hammerspoon 1.
const GRID = { w: 24, h: 24 };
const GRID_MARGIN = { x: 5, y: 5 };

const SUPPORTED_KEYS = ['up', 'down', 'left', 'right', 'f'];

// Error wording is part of this module's contract: `modules/window.js` and the
// migration tests match on these strings, and callers branch on them.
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

function createSnapController({ hs = globalThis.hs, HSRect = globalThis.HSRect, keys } = {}) {
  assertApis(hs, HSRect);
  const selectedKeys = keys == null ? SUPPORTED_KEYS.slice() : keys;
  assertKeys(selectedKeys, SUPPORTED_KEYS);

  // Tracks which arrows are physically held, so pressing two opposing arrows at
  // once means "fill that axis" rather than "snap twice" — v1's behaviour.
  const pressed = { up: false, down: false, left: false, right: false };
  const hotkeys = createHotkeySet({ hs, logLabel: '[Window Management]', messages: MESSAGES });
  let started = false;

  // Returns null rather than throwing for a window with no usable geometry
  // (minimised, zero-sized, or mid-animation); callers treat null as "do nothing".
  function getGeometry(win) {
    const screen = win && win.screen;
    const screenFrame = screen && screen.frame;
    const frame = win && win.frame;
    if (!screenFrame || !frame || ![
      screenFrame.x, screenFrame.y, screenFrame.w, screenFrame.h,
      frame.x, frame.y, frame.w, frame.h,
    ].every(Number.isFinite) || screenFrame.w <= 0 || screenFrame.h <= 0) return null;
    return { screenFrame };
  }

  function withFocusedWindow(action) {
    const win = hs.window.focusedWindow();
    if (!win) return false;
    return action(win);
  }

  // Pixel frame -> grid cell. Rounded via floor(+0.5) so a window that v1 would
  // have considered "a half" still reads as exactly 12 cells after float drift.
  function getCell(win, geometry) {
    const frame = win && win.frame;
    if (!frame) return null;
    return {
      x: Math.floor(((frame.x - geometry.screenFrame.x) / geometry.screenFrame.w) * GRID.w + 0.5),
      y: Math.floor(((frame.y - geometry.screenFrame.y) / geometry.screenFrame.h) * GRID.h + 0.5),
      w: Math.max(1, Math.floor((frame.w / geometry.screenFrame.w) * GRID.w + 0.5)),
      h: Math.max(1, Math.floor((frame.h / geometry.screenFrame.h) * GRID.h + 0.5)),
    };
  }

  // Grid cell -> pixel frame, clamped to the screen.
  function setCell(win, geometry, cell) {
    const x = Math.max(0, Math.min(cell.x, GRID.w - 1));
    const y = Math.max(0, Math.min(cell.y, GRID.h - 1));
    const w = Math.max(1, Math.min(cell.w, GRID.w - x));
    const h = Math.max(1, Math.min(cell.h, GRID.h - y));
    const screen = geometry.screenFrame;
    const cellW = screen.w / GRID.w;
    const cellH = screen.h / GRID.h;
    let top = screen.y + y * cellH + GRID_MARGIN.y;
    let left = x * cellW + screen.x + GRID_MARGIN.x;
    let height = h * cellH - 2 * GRID_MARGIN.y;
    let width = w * cellW - 2 * GRID_MARGIN.x;
    // Match installed v1 hs.grid.set half-margin boundary compensation: an inner
    // edge only needs half a gutter, because the neighbouring window supplies the
    // other half. Without this, tiled windows show a double-width gap.
    if (h < GRID.h) {
      if (y !== 0) { top -= GRID_MARGIN.y / 2; height += GRID_MARGIN.y / 2; }
      if (y + h !== GRID.h) height += GRID_MARGIN.y / 2;
    }
    if (w < GRID.w) {
      if (x !== 0) { width += GRID_MARGIN.x / 2; left -= GRID_MARGIN.x / 2; }
      if (x + w !== GRID.w) width += GRID_MARGIN.x / 2;
    }
    if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return false;
    return win.moveAndResize(new HSRect(left, top, width, height));
  }

  // Advance one position through STEP_SIZES on `axis`, anchored to the near edge
  // (fromFarEdge=false: up/left) or the far edge (fromFarEdge=true: down/right).
  // A window currently at none of the step sizes restarts the cycle at a half.
  function nextStep(win, axis, fromFarEdge) {
    const geometry = getGeometry(win);
    if (!geometry) return false;
    const cell = getCell(win, geometry);
    const sizeKey = axis === 'x' ? 'w' : 'h';
    const offsetKey = axis === 'x' ? 'x' : 'y';
    const extent = GRID[axis === 'x' ? 'w' : 'h'];
    let nextSize = 24 / 2;
    for (let index = 0; index < STEP_SIZES.length; index += 1) {
      const currentSize = extent / (1 / STEP_SIZES[index]);
      if (cell[sizeKey] === currentSize &&
          cell[offsetKey] + (fromFarEdge ? cell[sizeKey] : 0) === (fromFarEdge ? extent : 0)) {
        nextSize = extent * STEP_SIZES[(index + 1) % STEP_SIZES.length];
        break;
      }
    }
    cell[sizeKey] = nextSize;
    cell[offsetKey] = fromFarEdge ? extent - nextSize : 0;
    // Snapping on one axis fills the other unless the window is already flush to it,
    // so Hyper+Left on a quarter-window yields a half-height-preserving left half.
    const otherOffset = axis === 'x' ? 'y' : 'x';
    const otherSize = axis === 'x' ? 'h' : 'w';
    const otherGrid = axis === 'x' ? GRID.h : GRID.w;
    if (cell[otherOffset] !== 0 && cell[otherOffset] + cell[otherSize] !== otherGrid) {
      cell[otherOffset] = 0;
      cell[otherSize] = otherGrid;
    }
    return setCell(win, geometry, cell);
  }

  // Both arrows on an axis held together: fill that axis. 'x' fills the screen.
  function fullDimension(win, axis) {
    const geometry = getGeometry(win);
    if (!geometry) return false;
    const cell = getCell(win, geometry);
    if (axis === 'x') return setCell(win, geometry, { x: 0, y: 0, w: GRID.w, h: GRID.h });
    cell.y = 0;
    cell.h = GRID.h;
    return setCell(win, geometry, cell);
  }

  // Hyper+F: cycle a centred square through full -> 18 -> 12 cells. Detection is
  // strict (square, centred) so an arbitrary frame restarts the cycle at full.
  function cycleCenteredSize(win) {
    const geometry = getGeometry(win);
    if (!geometry) return false;
    const cell = getCell(win, geometry);
    const size = cell.w === cell.h &&
      cell.x === Math.floor((GRID.w - cell.w) / 2) &&
      cell.y === Math.floor((GRID.h - cell.h) / 2) ? cell.w : null;
    let next = GRID.w;
    const choices = [GRID.w, 18, 12];
    const index = choices.indexOf(size);
    if (index >= 0) next = choices[(index + 1) % choices.length];
    const offset = Math.floor((GRID.w - next) / 2);
    return setCell(win, geometry, { x: offset, y: offset, w: next, h: next });
  }

  // Arrow handlers are press/release pairs so `pressed` can detect the two-arrow
  // "fill axis" gesture. The release handler always clears the flag, including
  // after a failed press, so a thrown action cannot leave the gesture latched.
  function bindAxis(key, opposite, axis, fromFarEdge) {
    return hotkeys.add(HYPER, key, () => {
      pressed[key] = true;
      try {
        withFocusedWindow(win => pressed[opposite]
          ? fullDimension(win, axis)
          : nextStep(win, axis, fromFarEdge));
      } catch (error) {
        pressed[key] = false;
        console.error(`[Window Management] Failed to handle ${key} arrow press`, error);
      }
    }, () => { pressed[key] = false; });
  }

  // Canonical order, not selection order: `count` and teardown order stay stable
  // however the caller lists its keys.
  function bindingSpecs() {
    return [
      { name: 'up', mods: HYPER, key: 'up', bind: () => bindAxis('up', 'down', 'y', false) },
      { name: 'down', mods: HYPER, key: 'down', bind: () => bindAxis('down', 'up', 'y', true) },
      { name: 'left', mods: HYPER, key: 'left', bind: () => bindAxis('left', 'right', 'x', false) },
      { name: 'right', mods: HYPER, key: 'right', bind: () => bindAxis('right', 'left', 'x', true) },
      { name: 'f', mods: HYPER, key: 'f', bind: () => hotkeys.add(HYPER, 'f', () => withFocusedWindow(cycleCenteredSize)) },
    ].filter(spec => selectedKeys.includes(spec.name));
  }

  function resetPressed() {
    for (const key of Object.keys(pressed)) pressed[key] = false;
  }

  function preflight() {
    if (hotkeys.cleanupPending) throw new Error(MESSAGES.rollbackPending);
    hotkeys.preflight(bindingSpecs());
  }

  // Binds the selected keys. Returns the controller on success, or `false` if a
  // bind failed after preflight passed (everything bound so far is rolled back).
  function bind() {
    for (const spec of bindingSpecs()) {
      if (!spec.bind()) {
        hotkeys.rollback();
        resetPressed();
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
    resetPressed();
    started = false;
    return controller;
  }

  const controller = {
    start,
    stop,
    // preflight/bind are exposed so a caller driving several Spoons can check them
    // all before binding any — see modules/window.js.
    preflight,
    bind,
    getState: () => ({ active: started, cleanupPending: hotkeys.cleanupPending, count: hotkeys.count }),
    nextStep,
    fullDimension,
    cycleCenteredSize,
  };
  return controller;
}

module.exports = { createSnapController, SUPPORTED_KEYS, MESSAGES, HYPER, GRID, GRID_MARGIN };
