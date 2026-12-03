'use strict';

// Guarded hotkey-set engine.
//
// Extracted from the pre-Spoon `modules/window.js` so that MiroWindowsManager and
// WindowScreenLeftAndRight can each own a self-contained copy rather than sharing a
// file outside their bundle. A `.spoon2` bundle must be relocatable on its own, so
// nothing here reaches outside the Spoon directory.
//
// The engine enforces two safety rules, in this order, and does so for *every*
// requested binding before it binds *any* of them, so a conflict leaves the
// keyboard exactly as it was:
//
//   1. No Hammerspoon 2 hotkey may already claim the chord.
//   2. macOS must report the chord as assignable (a system shortcut can veto it).
//
// Partial failures are not swallowed: if a bind fails midway, `rollback()` destroys
// what was bound, and any handle that refuses to die is retained and flagged as
// `cleanupPending` so the caller must retry `stop()` before starting again.

/**
 * @param {object}  options
 * @param {object}  options.hs        Hammerspoon 2 root object.
 * @param {string}  options.logLabel  Prefix used for console diagnostics.
 * @param {object}  options.messages  Error text, kept configurable so both Spoons
 *                                    can preserve the exact wording callers match on.
 */
function createHotkeySet({ hs, logLabel, messages }) {
  const handles = [];
  let cleanupPending = false;

  // Chord equality, order- and case-insensitive on modifiers. A spec is anything
  // carrying `{ mods, key }`; `hs.hotkey.getHotkeys()` entries have that shape.
  function sameSpec(active, candidate) {
    if (!active || !Array.isArray(active.mods) || active.key == null) return false;
    const normalise = mods => mods.map(String).map(mod => mod.toLowerCase()).sort().join('+');
    return normalise(active.mods) === normalise(candidate.mods) &&
      String(active.key).toLowerCase() === String(candidate.key).toLowerCase();
  }

  // Throws rather than returning false: a refused binding is a configuration error
  // the caller must surface, not a condition to silently continue past.
  function preflight(specs) {
    const active = hs.hotkey.getHotkeys();
    for (const spec of specs) {
      const chord = `${spec.mods.join('+')}+${spec.key}`;
      if (active.some(item => sameSpec(item, spec))) {
        throw new Error(`${messages.conflict}: ${chord}`);
      }
      if (!hs.hotkey.assignable(spec.mods, spec.key)) {
        throw new Error(`${messages.unassignable}: ${chord}`);
      }
    }
  }

  // Returns false (rather than throwing) so the caller can roll the whole set back:
  // a bind that fails after preflight passed is a runtime surprise, not a config error.
  function add(mods, key, pressedFn, releasedFn) {
    const chord = `${mods.join('+')}+${key}`;
    try {
      const handle = hs.hotkey.bind(mods, key, pressedFn, releasedFn);
      if (!handle) {
        console.error(`${logLabel} Failed to bind ${chord}`);
        return false;
      }
      handles.push(handle);
      return true;
    } catch (error) {
      console.error(`${logLabel} Failed to bind ${chord}`, error);
      return false;
    }
  }

  // Destroys every handle in bind order. Handles that throw are kept so the caller
  // can retry; `cleanupPending` then blocks start() until stop() clears them.
  function rollback() {
    const remaining = [];
    for (const handle of handles.splice(0)) {
      try {
        if (handle && typeof handle.destroy === 'function') handle.destroy();
      } catch (error) {
        remaining.push(handle);
        console.error(`${logLabel} Failed to destroy hotkey during rollback`, error);
      }
    }
    handles.push(...remaining);
    cleanupPending = remaining.length > 0;
  }

  return {
    preflight,
    add,
    rollback,
    get count() { return handles.length; },
    get cleanupPending() { return cleanupPending; },
  };
}

module.exports = { createHotkeySet };
