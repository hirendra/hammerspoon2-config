'use strict';

// Only one GridCraft grid is open at a time. Every grid binds Escape and plain keys
// in its modal, so opening a second grid over the first (say Hyper+X while Help is
// up) asked macOS for keys the first still held: "Failed to register hotkey
// (error -9878)" once per shared key. Opening a grid now closes the other one first.
const test = require('node:test');
const assert = require('node:assert/strict');

function withGridCraft(fn) {
  const held = new Set(); const errors = [];
  const combo = (mods, key) => `${(mods || []).slice().sort().join('+')}|${String(key).toLowerCase()}`;
  const hotkey = (mods, key) => {
    const hk = { on: false,
      enable() { const c = combo(mods, key); if (this.on) return true; if (held.has(c)) { errors.push(c); return false; } held.add(c); this.on = true; return true; },
      disable() { if (this.on) { held.delete(combo(mods, key)); this.on = false; } },
      destroy() { this.disable(); } };
    return hk;
  };
  const hs = { hotkey: {
    bind(mods, key) { const hk = hotkey(mods, key); return hk.enable() ? hk : null; },
    createModal() {
      const keys = [];
      const modal = { isActive: false, onEnter: null, onExit: null,
        bind(mods, key) { const hk = hotkey(mods, key); keys.push(hk); if (modal.isActive) hk.enable(); },
        enter() { if (modal.isActive) return; modal.isActive = true; keys.forEach(k => k.enable()); },
        exit() { if (!modal.isActive) return; modal.isActive = false; keys.forEach(k => k.disable()); },
        destroy() { modal.exit(); } };
      return modal;
    } } };
  const prior = globalThis.hs; globalThis.hs = hs;
  delete require.cache[require.resolve('../Spoons/GridCraft.spoon2/init.js')];
  try { return fn(require('../Spoons/GridCraft.spoon2/init.js'), errors); } finally { globalThis.hs = prior; }
}

const grid = (GC, mods, key, keys) =>
  GC.Grid.new(mods, key, [keys.map(k => GC.Action.new({ key: k, description: k, icon: {}, handler() {} }))], 'g');

test('opening a grid closes the one already open, so no key is registered twice', () => withGridCraft((GC, errors) => {
  const help = grid(GC, null, null, ['1', 'x', 'z']);
  const extra = grid(GC, ['cmd', 'ctrl', 'alt', 'shift'], 'x', ['1', 'z']);
  help._open = extra._open = () => {};
  help.start();
  extra.start();
  assert.deepEqual(errors, []);
  assert.equal(help.modal.isActive, false, 'Help closed');
  assert.equal(extra.modal.isActive, true, 'Xtra Apps open');
  extra.stop();
  assert.equal(extra._triggerEnabled, true, 'Xtra Apps trigger is back');
}));

test('a submenu opening inside its own grid does not close that grid tree', () => withGridCraft((GC, errors) => {
  const child = grid(GC, null, null, ['a']);
  const root = GC.Grid.new(['cmd'], 'k', [[GC.Action.new({ key: 's', description: 'sub', submenu: child })]], 'root');
  root._open = child._open = () => {};
  root.start();
  root.activeChild = child; root._exitModal(); child.start();
  assert.deepEqual(errors, []);
  assert.equal(child.modal.isActive, true);
  const other = grid(GC, ['cmd'], 'j', ['a']); other._open = () => {};
  other.start();
  assert.deepEqual(errors, []);
  assert.equal(child.modal.isActive, false, 'opening another grid closed the submenu');
  assert.equal(other.modal.isActive, true);
}));
