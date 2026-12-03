'use strict';

// Tapping the Hyper key on its own opens the Help grid, so you can see which keys
// to press next. It is the grid's only trigger.
//
// Hyper is Caps Lock, remapped by Karabiner-Elements to Cmd+Shift+Ctrl+Alt while
// held. Its rule ("Change caps_lock key to command+control+option+shift") also has
// `to_if_alone: f19`, so a tap with no other key sends F19. This binds F19 with no
// modifiers to toggle the Help grid.
//
// Importing is inert; start() binds F19.

const KEY = 'f19';

/**
 * @param {object} options
 * @param {object} options.hs   Hammerspoon root.
 * @param {object} options.grid The Help grid (a GridCraft Grid with start/stop/modal).
 * @returns {{start: Function, stop: Function, getState: Function}}
 */
function createHyperTapHelp({ hs = globalThis.hs, grid } = {}) {
  if (!hs || !hs.hotkey || typeof hs.hotkey.bind !== 'function' ||
      typeof hs.hotkey.getHotkeys !== 'function' || typeof hs.hotkey.assignable !== 'function') {
    throw new TypeError('Hyper tap help requires hs.hotkey.bind/getHotkeys/assignable');
  }
  if (!grid || typeof grid.start !== 'function' || typeof grid.stop !== 'function' || !grid.modal) {
    throw new TypeError('Hyper tap help needs the Help grid');
  }

  let hotkey = null;

  // The F19 binding stays live while the grid is open, so a second tap must close
  // the grid rather than start() it again, which would draw a second canvas.
  const toggle = () => {
    if (grid.modal.isActive) grid.stop();
    else grid.start();
  };

  return {
    start() {
      if (hotkey) return this;
      const taken = hs.hotkey.getHotkeys().some(h =>
        String(h.key).toLowerCase() === KEY && (!h.mods || h.mods.length === 0));
      if (taken) throw new Error('F19 is already registered in Hammerspoon 2');
      if (!hs.hotkey.assignable([], KEY)) throw new Error('F19 is unavailable at the macOS level');
      hotkey = hs.hotkey.bind([], KEY, toggle);
      if (!hotkey) throw new Error('Could not bind F19');
      return this;
    },
    stop() {
      if (hotkey) {
        hotkey.destroy();
        hotkey = null;
      }
      return this;
    },
    getState() {
      return { active: !!hotkey };
    },
  };
}

module.exports = { createHyperTapHelp, KEY };
