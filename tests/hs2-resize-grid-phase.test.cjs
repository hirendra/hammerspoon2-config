const test = require('node:test');
const assert = require('node:assert/strict');

class MockConfiguration {
  replace(other) { Object.assign(this, other); return this; }
}

class MockRect {
  constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }); }
}

test('Window Resize constructs guarded Hyper+R root without moving windows or cursor', () => {
  const effects = [];
  const actionSpecs = [];
  const gridCalls = [];
  const registrations = [];
  const GridCraft = {
    Action: { new: spec => { actionSpecs.push(spec); return { ...spec, classes: spec.classes ?? [] }; } },
    Icon: { phosphor: (name, weight) => ({ name, weight }) },
    Grid: { new(...args) { gridCalls.push(args); return { args, canvas: null }; } },
  };
  const hs = {
    window: { focusedWindow: () => { effects.push(['focusedWindow']); return null; } },
    mouse: { setAbsolutePosition: (...args) => effects.push(['setAbsolutePosition', ...args]) },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keybindings: { grids: [], registerGrid: (...args) => registrations.push(args) },
    createGridConfig: () => new MockConfiguration(),
  };

  const { createResizeGrid } = require('../grids/resize.js');
  const grid = createResizeGrid({ GridCraft, gridConfig, hs, HSRect: MockRect });

  assert.equal(gridCalls.length, 1);
  assert.equal(grid.args, gridCalls[0]);
  assert.equal(grid.canvas, null);
  assert.deepEqual(gridCalls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
  assert.equal(gridCalls[0][1], 'r');
  assert.equal(gridCalls[0][3], 'Window Resize');
  assert.deepEqual(gridCalls[0][2].map(row => row.length), [4, 4, 4, 4, 4]);
  assert.deepEqual(registrations, [['hyper', 'r', 'Window Resize', 'Move, resize, snap windows']]);
  assert.equal(actionSpecs.length, 20);
  assert.deepEqual(effects, []);
});

test('Centred Square on g: added only when injected, cycles via Miro, and is undoable', () => {
  const GridCraft = {
    Action: { new: spec => spec },
    Icon: { phosphor: (name, weight) => ({ name, weight }) },
  };
  const screen = { frame: { x: 0, y: 0, w: 2400, h: 1200 }, fullFrame: { x: 0, y: 0, w: 2400, h: 1200 } };
  const win = {
    id: 7, screen, frame: { x: 100, y: 100, w: 500, h: 400 },
    moveAndResize(rect) { this.frame = { x: rect.x, y: rect.y, w: rect.w, h: rect.h }; return true; },
  };
  const hs = {
    window: { focusedWindow: () => win },
    mouse: { setAbsolutePosition() {} },
    hotkey: { bind() {}, getHotkeys: () => [], assignable: () => true },
    application: { matchingBundleID: () => [] },
  };
  const { createResizeActions } = require('../grids/resize.js');
  const plain = createResizeActions({ GridCraft, hs, HSRect: MockRect });
  assert.ok(!plain.flat().some(a => a.key === 'g'), 'no card without centredSquare');
  assert.throws(() => createResizeActions({ GridCraft, hs, HSRect: MockRect, centredSquare: 'x' }), /centredSquare/);

  const Miro = require('../Spoons/MiroWindowsManager.spoon2/init.js');
  const snap = Miro.createController({ hs, HSRect: MockRect, keys: [] });
  const rows = createResizeActions({ GridCraft, hs, HSRect: MockRect, centredSquare: w => snap.cycleCenteredSize(w) });
  assert.deepEqual(rows[3].map(a => a.key), ['f', 'c', '=', '-', 'g']);
  const byKey = Object.fromEntries(rows.flat().map(a => [a.key, a]));
  assert.equal(byKey.g.persistent, true, 'the grid stays open so g can be tapped again');
  const widths = [];
  for (let i = 0; i < 4; i += 1) { byKey.g.handler(); widths.push(Math.round(win.frame.w / 100)); }
  assert.deepEqual(widths, [24, 18, 12, 24], 'full, then 18/24, then 12/24, then full again');
  assert.equal(Math.round(win.frame.x + win.frame.w / 2), 1200, 'centred horizontally');
  byKey['['].handler();
  assert.equal(Math.round(win.frame.w / 100), 12, 'undo steps back to the previous size');
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'init.js'), 'utf8');
  assert.match(source, /createController\(\{ hs, HSRect: globalThis\.HSRect, keys: \[\] \}\)/, 'init.js lends Miro\'s cycle without binding Hyper+F');
  assert.match(source, /centredSquare: win => centredSquareSnap\.cycleCenteredSize\(win\)/);
});
