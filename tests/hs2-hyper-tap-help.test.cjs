'use strict';

// Tapping Hyper (Caps Lock) alone opens the Help grid. Karabiner sends F19 for a
// lone Caps Lock tap; Hammerspoon 2 binds F19 to toggle the Help grid.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHyperTapHelp } = require('../modules/hyper-tap-help.js');

function setup({ taken = false, assignable = true } = {}) {
  const state = { bound: [], starts: 0, stops: 0 };
  const grid = {
    modal: { isActive: false },
    start() { state.starts += 1; this.modal.isActive = true; return this; },
    stop() { state.stops += 1; this.modal.isActive = false; return this; },
  };
  const hs = {
    hotkey: {
      getHotkeys: () => (taken ? [{ mods: [], key: 'F19' }] : [{ mods: ['cmd'], key: 'f19' }]),
      assignable: () => assignable,
      bind: (mods, key, fn) => {
        const handle = { mods, key, fn, destroyed: false, destroy() { this.destroyed = true; } };
        state.bound.push(handle);
        return handle;
      },
    },
  };
  return { hs, grid, state };
}

test('a lone Hyper tap (F19) opens the Help grid, and a second tap closes it', () => {
  const { hs, grid, state } = setup();
  createHyperTapHelp({ hs, grid }).start();
  assert.deepEqual(state.bound.map(b => [b.mods, b.key]), [[[], 'f19']]);
  state.bound[0].fn();
  assert.equal(grid.modal.isActive, true);
  state.bound[0].fn();
  assert.equal(grid.modal.isActive, false);
  assert.deepEqual([state.starts, state.stops], [1, 1], 'a tap while open closes rather than starting it again');
});

test('F19 is refused when already bound or unassignable, and stop() unbinds it', () => {
  assert.throws(() => createHyperTapHelp(setup({ taken: true })).start(), /already registered/);
  assert.throws(() => createHyperTapHelp(setup({ assignable: false })).start(), /unavailable at the macOS level/);
  const { hs, grid, state } = setup();
  const tap = createHyperTapHelp({ hs, grid }).start();
  assert.deepEqual(tap.getState(), { active: true });
  tap.stop();
  assert.equal(state.bound[0].destroyed, true);
  assert.deepEqual(tap.getState(), { active: false });
});

test('init.js binds the Hyper tap to the Help grid after creating it', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  const help = source.indexOf('globalThis.helpCheatsheet = globalThis.gridFactories.helpCheatsheet(');
  const tap = source.indexOf('.createHyperTapHelp({ hs, grid: globalThis.helpCheatsheet })\n    .start();');
  assert.ok(help > 0 && tap > help, 'the tap is wired to the Help grid, after it exists');
});
