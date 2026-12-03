'use strict';

// Compatibility facade over the ModalMgr supervisor.
//
// The supervisor machinery moved into the Spoon that owns it —
// Spoons/ModalMgr.spoon2/lib/supervisor.js — because v1's ModalMgr Spoon was what
// provided it. What stays here is the part v1 also kept outside the Spoon: the
// decision about *which* Super actions exist and where their bodies live.
//
// v1 did this in `init.lua`:
//     spoon.ModalMgr.supervisor:bind(superkey, "a", "App Actions Grid", fn)
// so wiring `./super-actions.js` onto the supervisor is config-level work, not
// Spoon-level work. Passing the handlers in (rather than letting the Spoon reach
// back into this directory) is what keeps the bundle self-contained.
//
// Importing this file binds nothing and does not load the action modules; the
// handlers are resolved lazily on the first keypress.

const ModalMgr = require('../Spoons/ModalMgr.spoon2/init.js');

/**
 * Builds the Super supervisor (Super+A, Super+/).
 *
 * @param {object} [options] Forwarded to the Spoon's supervisor. `handlers` is
 *   supplied here by default; pass your own to override it.
 * @returns {object} A controller exposing start/stop/getState.
 */
function createSuperHotkeys(options = {}) {
  return ModalMgr.createSupervisor({
    // Lazy: `super-actions.js` pulls in app-actions and the usage
    // tracker, so it is only required once an action actually fires.
    handlers: () => require('./super-actions.js'),
    ...options,
  });
}

module.exports = { createSuperHotkeys };
