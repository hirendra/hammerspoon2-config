'use strict';

// Contracts for the four window-related Spoons, and for the facade that composes
// the two that share a keyboard surface.
//
// `modules/window.js` fans one factory call out to MiroWindowsManager (Hyper+arrows,
// Hyper+F) and WindowScreenLeftAndRight (Cmd+Ctrl+Left/Right). The property that
// must survive that fan-out is all-or-nothing activation: a chord conflict in
// *either* Spoon has to leave the keyboard completely untouched. These tests pin
// that down, because it is the one guarantee a naive fan-out would silently lose.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const SPOONS_DIR = path.join(__dirname, '..', 'Spoons');
const loadSpoon = name => require(path.join(SPOONS_DIR, `${name}.spoon2`, 'init.js'));
const { createWindowModule } = require('../modules/window.js');

const HYPER = ['cmd', 'shift', 'ctrl', 'alt'];
const CMD_CTRL = ['cmd', 'ctrl'];

function harness({ occupied = [] } = {}) {
  const bindings = [];
  const assignable = [];
  const destroyed = [];
  const hs = {
    hotkey: {
      bind(mods, key, pressed, released) {
        const item = { mods, key, pressed, released, destroy() { destroyed.push(key); } };
        bindings.push(item);
        return item;
      },
      getHotkeys: () => occupied,
      assignable(mods, key) { assignable.push([mods, key]); return true; },
    },
    application: { matchingBundleID: () => null },
    // Activation must never query a window; only a keypress may.
    window: { focusedWindow: () => { throw new Error('window must not be queried during activation'); } },
  };
  return { hs, HSRect: function HSRect() {}, bindings, assignable, destroyed };
}

test('window Spoons export their documented surface', () => {
  for (const name of ['MiroWindowsManager', 'WindowScreenLeftAndRight']) {
    const spoon = loadSpoon(name);
    for (const fn of ['init', 'start', 'stop', 'bindHotkeys', 'getState', 'createController']) {
      assert.equal(typeof spoon[fn], 'function', `${name}.${fn}() must exist`);
    }
    assert.ok(Array.isArray(spoon.supportedKeys) && spoon.supportedKeys.length,
      `${name}.supportedKeys must list its actions`);
    assert.deepEqual(spoon.getState(), { active: false, cleanupPending: false, count: 0 },
      `${name} must report itself inactive before start()`);
  }
  for (const [name, functions] of Object.entries({
    WinWin: ['init', 'createActions', 'createGrid'],
    Layouts: ['init', 'createGrid', 'bindURL'],
  })) {
    const spoon = loadSpoon(name);
    for (const fn of functions) assert.equal(typeof spoon[fn], 'function', `${name}.${fn}() must exist`);
  }
});

test('the two window Spoons own disjoint, complete key sets', () => {
  const miro = loadSpoon('MiroWindowsManager').supportedKeys;
  const screens = loadSpoon('WindowScreenLeftAndRight').supportedKeys;
  assert.deepEqual(miro, ['up', 'down', 'left', 'right', 'f']);
  assert.deepEqual(screens, ['screen-left', 'screen-right']);
  assert.deepEqual(miro.filter(key => screens.includes(key)), [], 'key sets must not overlap');
  // Together they must still cover everything the pre-Spoon module supported.
  const { SUPPORTED_KEYS } = require('../modules/window.js');
  assert.deepEqual(SUPPORTED_KEYS, [...miro, ...screens]);
});

test('each Spoon binds only its own chords', () => {
  const miroHarness = harness();
  loadSpoon('MiroWindowsManager')
    .createController({ hs: miroHarness.hs, HSRect: miroHarness.HSRect })
    .start();
  assert.deepEqual(miroHarness.bindings.map(({ mods, key }) => [mods, key]),
    [[HYPER, 'up'], [HYPER, 'down'], [HYPER, 'left'], [HYPER, 'right'], [HYPER, 'f']]);

  const screenHarness = harness();
  loadSpoon('WindowScreenLeftAndRight')
    .createController({ hs: screenHarness.hs, HSRect: screenHarness.HSRect })
    .start();
  assert.deepEqual(screenHarness.bindings.map(({ mods, key }) => [mods, key]),
    [[CMD_CTRL, 'left'], [CMD_CTRL, 'right']]);
});

test('the facade binds across both Spoons in canonical order and tears down cleanly', () => {
  const h = harness();
  const controller = createWindowModule({ hs: h.hs, HSRect: h.HSRect });
  controller.start();
  assert.deepEqual(h.bindings.map(({ mods, key }) => [mods, key]), [
    [HYPER, 'up'], [HYPER, 'down'], [HYPER, 'left'], [HYPER, 'right'], [HYPER, 'f'],
    [CMD_CTRL, 'left'], [CMD_CTRL, 'right'],
  ]);
  assert.deepEqual(controller.getState(), { active: true, cleanupPending: false, count: 7 });
  controller.stop();
  assert.deepEqual(h.destroyed, ['up', 'down', 'left', 'right', 'f', 'left', 'right']);
  assert.deepEqual(controller.getState(), { active: false, cleanupPending: false, count: 0 });
});

test('a conflict in EITHER Spoon binds nothing at all', () => {
  // Conflict owned by MiroWindowsManager, which is preflighted first.
  const first = harness({ occupied: [{ mods: HYPER, key: 'left' }] });
  assert.throws(() => createWindowModule({ hs: first.hs, HSRect: first.HSRect }).start(),
    /already active.*cmd\+shift\+ctrl\+alt\+left/);
  assert.deepEqual(first.bindings, [], 'nothing may be bound when a preflight fails');

  // Conflict owned by WindowScreenLeftAndRight, preflighted second. This is the
  // case a fan-out without a shared preflight would get wrong: the five Hyper
  // chords would already be live by the time the conflict was discovered.
  const second = harness({ occupied: [{ mods: CMD_CTRL, key: 'right' }] });
  assert.throws(() => createWindowModule({ hs: second.hs, HSRect: second.HSRect }).start(),
    /already active.*cmd\+ctrl\+right/);
  assert.deepEqual(second.bindings, [], 'a conflict in the second Spoon must not leave the first one bound');
});

test('the facade still rejects unsupported or duplicate key selections', () => {
  const h = harness();
  for (const keys of [['m'], ['up', 'up'], 'up']) {
    assert.throws(() => createWindowModule({ hs: h.hs, HSRect: h.HSRect, keys }),
      /unique array of supported binding names/);
  }
});

test('a key selection reaches only the Spoon that owns it', () => {
  const h = harness();
  const controller = createWindowModule({ hs: h.hs, HSRect: h.HSRect, keys: ['screen-left', 'f'] });
  controller.start();
  // Canonical order, not the caller's argument order.
  assert.deepEqual(h.bindings.map(({ mods, key }) => [mods, key]), [[HYPER, 'f'], [CMD_CTRL, 'left']]);
  assert.equal(controller.getState().count, 2);
  controller.stop();
});

// v1's hs.window:moveToScreen (Hammerspoon window.lua) maps the frame with
// theScreen:fromUnitRect(self:screen():toUnitRect(self:frame())), and the v1 Spoon
// calls moveOneScreenWest/East with no arguments: no noResize, no bounds clamp.
// These screens are the real layout: a landscape BenQ with a portrait Dell to its west.
test('screen transfer maps the frame proportionally, exactly as v1 moveToScreen did', () => {
  const { createScreenController } = require('../Spoons/WindowScreenLeftAndRight.spoon2/lib/screens.js');
  const benq = { name: 'BenQ', frame: { x: 0, y: 30, w: 3008, h: 1579 } };
  const dell = { name: 'Dell', frame: { x: -1080, y: 530, w: 1080, h: 1890 } };
  benq.toWest = () => dell; benq.toEast = () => null;
  dell.toWest = () => null; dell.toEast = () => benq;
  class HSRect { constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }); } }
  const hs = {
    hotkey: { bind() {}, getHotkeys: () => [], assignable: () => true },
    application: { matchingBundleID: () => null },
    window: { focusedWindow: () => null },
  };
  const controller = createScreenController({ hs, HSRect });
  const moves = [];
  const win = (screen, frame) => ({ screen, frame, moveAndResize: rect => { moves.push(rect); return true; } });

  // Left half of the BenQ lands as the left half of the Dell.
  assert.equal(controller.moveOneScreen(win(benq, { x: 0, y: 30, w: 1504, h: 1579 }), 'left'), true);
  assert.deepEqual({ ...moves.at(-1) }, { x: -1080, y: 530, w: 540, h: 1890 });

  // And back: the Dell's full frame fills the BenQ.
  assert.equal(controller.moveOneScreen(win(dell, { ...dell.frame }), 'right'), true);
  assert.deepEqual({ ...moves.at(-1) }, { x: 0, y: 30, w: 3008, h: 1579 });

  // No display further west or east: a no-op.
  assert.equal(controller.moveOneScreen(win(dell, { ...dell.frame }), 'left'), false);
  assert.equal(controller.moveOneScreen(win(benq, { ...benq.frame }), 'right'), false);
  assert.equal(moves.length, 2);
});

test('init.js starts Cmd+Ctrl+Left/Right display transfer at load', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(path.join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source,
    /globalThis\.windowScreenTransferController = startController\("display transfer", "Cmd\+Ctrl\+Left\/Right", \(\) =>\s*globalThis\.createWindowScreenTransfer\(globalThis\.HSRect, \["screen-left", "screen-right"\]\)\);/);
});
