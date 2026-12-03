// Staged GridTile factory for Hammerspoon 2. Importing this module is inert.
// Grid cells are laid out in the focused screen's usable frame; no v1 menu-bar
// offset is applied to secondary displays.
const columnWeights = [1, 2, 3, 3, 3, 3, 2, 1];
const rowWeights = [1, 2, 3, 2, 1];
const padding = 10;

// Preserve v1's 8×5 label order, including the duplicate uppercase I.
const labels = [
  '1', '2', '3', '4', '7', '8', '9', '0',
  'q', 'w', 'e', 'r', 'u', 'i', 'o', 'p',
  'Q', 'W', 'E', 'R', 'U', 'I', 'I', 'P',
  'a', 's', 'd', 'f', 'j', 'k', 'l', ';',
  'z', 'x', 'c', 'v', 'n', 'm', ',', '.',
];

const keyForLabel = (label) => label === label.toUpperCase() && /[A-Z]/.test(label)
  ? { key: label.toLowerCase(), mods: ['shift'] }
  : { key: label, mods: [] };

// Smallest extent that still yields positive cells: one gap between each pair of
// cells, plus a padding at each outer edge. Callers check against this before
// building a grid, so weightedCells() never produces a negative size.
const minimumExtent = (weights) => padding * (weights.length - 1 + 2);

const weightedCells = (extent, weights) => {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const unit = (extent - padding * (weights.length - 1 + 2)) / total;
  let start = padding;
  return weights.map((weight) => {
    const size = weight * unit;
    const cell = { start, size };
    start += size + padding;
    return cell;
  });
};

function createGridTile(hs, HSRect = globalThis.HSRect) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function' ||
      typeof HSRect !== 'function') {
    throw new TypeError('GridTile requires documented Hammerspoon 2 hotkey and HSRect APIs');
  }
  let trigger = null;
  let modal = null;
  let canvas = null;
  let active = false;
  let firstCell = null;
  let screen = null;
  let windowAtStart = null;
  let grid = null;

  const logCleanupError = (operation, error) => {
    try {
      hs.logger.e(`GridTile: ${operation} failed: ${error}`);
    } catch (_) {
      // Cleanup must remain best-effort even if logging is unavailable.
    }
  };

  const disposeOverlay = () => {
    const overlay = canvas;
    canvas = null;
    if (overlay) {
      try {
        overlay.destroy();
      } catch (error) {
        logCleanupError('canvas.destroy()', error);
      }
    }
  };

  const finish = () => {
    const activeModal = modal;
    modal = null;
    active = false;
    firstCell = null;
    screen = null;
    windowAtStart = null;
    grid = null;

    if (activeModal) {
      try {
        activeModal.exit();
      } catch (error) {
        logCleanupError('modal.exit()', error);
      }
      try {
        activeModal.destroy();
      } catch (error) {
        logCleanupError('modal.destroy()', error);
      }
    }
    disposeOverlay();
  };

  const cancel = () => finish();

  const selectCell = (index) => {
    if (!active) return;
    if (firstCell === null) {
      firstCell = index;
      return;
    }

    const first = grid.cells[firstCell];
    const second = grid.cells[index];
    const left = Math.min(first.column, second.column);
    const right = Math.max(first.column, second.column);
    const top = Math.min(first.row, second.row);
    const bottom = Math.max(first.row, second.row);
    const frame = screen.frame;
    const x1 = grid.columns[left].start;
    const x2 = grid.columns[right].start + grid.columns[right].size;
    const y1 = grid.rows[top].start;
    const y2 = grid.rows[bottom].start + grid.rows[bottom].size;
    const rect = new HSRect(frame.x + x1, frame.y + y1, x2 - x1, y2 - y1);
    finish();
    // Preserve v1 semantics: resolve the focused window at selection time.
    const focused = hs.window.focusedWindow();
    if (focused) {
      try {
        if (focused.moveAndResize(rect) === false) {
          logCleanupError('window.moveAndResize()', 'operation was rejected');
        }
      } catch (error) {
        logCleanupError('window.moveAndResize()', error);
      }
    }
  };

  const start = () => {
    if (trigger) return;
    if (hs.hotkey.getHotkeys().some(item => Array.isArray(item.mods) &&
        item.mods.length === 0 && String(item.key).toLowerCase() === 'f18')) {
      throw new Error('F18 is already bound in Hammerspoon 2');
    }
    if (!hs.hotkey.assignable([], 'F18')) throw new Error('F18 is unavailable at the macOS level');
    trigger = hs.hotkey.bind([], 'F18', () => {
      if (active) return;
      windowAtStart = hs.window.focusedWindow();
      if (!windowAtStart) {
        try {
          const notification = hs.notify && typeof hs.notify.create === 'function'
            ? hs.notify.create({ title: 'GridTile', informativeText: 'No focused window to tile.' })
            : null;
          if (notification && typeof notification.send === 'function') notification.send();
          else logCleanupError('no-focused-window notification', 'notification API unavailable');
        } catch (error) {
          logCleanupError('no-focused-window notification', error);
        }
        return;
      }
      screen = windowAtStart.screen || (hs.screen.primary && hs.screen.primary()) || null;
      if (!screen) {
        hs.logger.e('GridTile: no screen available');
        windowAtStart = null;
        return;
      }
      const frame = screen.frame;
      // The target screen's own frame needs the same scrutiny the primary gets
      // below. It feeds canvas.create() and weightedCells() directly, and a frame
      // object with missing or non-finite dimensions produces a canvas frame whose
      // w/h are absent entirely -- which terminates the app with no JavaScript
      // error to catch. Bail out the same way the other guards here do.
      if (!frame || ![frame.x, frame.y, frame.w, frame.h].every(Number.isFinite) || frame.w <= 0 || frame.h <= 0) {
        hs.logger.e('GridTile: target screen has no valid frame');
        screen = null;
        windowAtStart = null;
        return;
      }
      // weightedCells() subtracts padding for every gap plus both outer edges, so a
      // display narrower/shorter than that goes negative. No real display is this
      // small, but a negative size is still not something to hand the canvas.
      if (frame.w <= minimumExtent(columnWeights) || frame.h <= minimumExtent(rowWeights)) {
        hs.logger.e(`GridTile: display too small for the grid (${frame.w}x${frame.h})`);
        screen = null;
        windowAtStart = null;
        return;
      }
      const primary = hs.screen.primary && hs.screen.primary();
      const primaryFrame = primary && primary.fullFrame;
      if (!primaryFrame || !Number.isFinite(primaryFrame.h) || primaryFrame.h <= 0) {
        hs.logger.e('GridTile: primary screen has no valid frame height');
        screen = null;
        windowAtStart = null;
        return;
      }
      const canvasFrame = { x: frame.x, y: primaryFrame.h - (frame.y + frame.h), w: frame.w, h: frame.h };
      grid = {
        columns: weightedCells(frame.w, columnWeights),
        rows: weightedCells(frame.h, rowWeights),
        cells: labels.map((_, index) => ({ column: index % 8, row: Math.floor(index / 8) })),
      };
      active = true;
      firstCell = null;
      try {
        canvas = hs.canvas.create(canvasFrame);
        canvas: {
          const elements = [];
          for (let index = 0; index < labels.length; index += 1) {
            const col = index % 8;
            const row = Math.floor(index / 8);
            const column = grid.columns[col];
            const rowCell = grid.rows[row];
            const x = column.start;
            const y = rowCell.start;
            const cellW = column.size;
            const cellH = rowCell.size;
            elements.push({ type: 'rectangle', action: 'strokeAndFill', frame: { x, y, w: cellW, h: cellH }, strokeColor: { red: 1, green: 1, blue: 1, alpha: 0.5 }, fillColor: { red: 0, green: 0, blue: 0, alpha: 0.3 }, roundedRectRadii: { xRadius: 10, yRadius: 10 }, strokeWidth: 1 });
            // Canvas frames use top-down local coordinates; textVerticalAlignment is
            // supported, but v1's exact offset is retained instead of vertical centering.
            elements.push({ type: 'text', text: labels[index], frame: { x, y: y + cellH / 2.5, w: cellW, h: cellH }, textSize: 32, textColor: { red: 1, green: 1, blue: 1, alpha: 0.9 }, textAlignment: 'center' });
          }
          canvas.appendElements(elements);
        }
        canvas.ignoreMouseEvents(true);
        canvas.clickActivating(false);
        canvas.show();
        modal = hs.hotkey.createModal([], '');
        const bindings = new Map();
        labels.forEach((label, index) => {
          const binding = keyForLabel(label);
          // Same key/modifier collision semantics as v1: later Shift+I wins.
          const id = `${binding.mods.join('+')}:${binding.key}`;
          if (bindings.has(id)) {
            const prior = bindings.get(id);
            modal.bind(prior.mods, prior.key, () => {});
          }
          bindings.set(id, { ...binding, index });
        });
        for (const binding of bindings.values()) {
          modal.bind(binding.mods, binding.key, () => selectCell(binding.index));
        }
        modal.bind([], 'escape', cancel);
        modal.enter();
      } catch (error) {
        logCleanupError('startup', error);
        finish();
      }
    });
    if (!trigger) throw new Error('Could not bind the GridTile F18 trigger');
  };

  const stop = () => {
    if (active || modal || canvas) finish();
    if (trigger) {
      const activeTrigger = trigger;
      try {
        activeTrigger.destroy();
        trigger = null;
      } catch (error) {
        logCleanupError('trigger.destroy()', error);
      }
    }
  };

  return { start, stop };
}

module.exports = { createGridTile };
