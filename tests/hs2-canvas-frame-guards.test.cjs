'use strict';

// Boundary validation for everything that reaches hs.canvas.
//
// Why this file exists: a non-finite canvas frame is not an exception, it is an
// app-kill. FadeLogo.spoon2 passed `{w: "[object Object]NaN"}` to
// hs.canvas.setFrame() and Hammerspoon 2 exited with no JavaScript error and no
// crash report, so a try/catch around the call site could not have helped. The only
// workable defence is refusing bad geometry before it reaches the native layer.
//
// A trap worth stating plainly, because it makes defensive-looking code useless
// here: `Math.max(0, NaN)` is `NaN`, and `Math.min(1024, undefined)` is `NaN`.
// Clamping guards against negative and oversized values, never against non-finite
// ones. These tests therefore assert on what actually arrives at the canvas.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const GridCraft = require(path.join(__dirname, '..', 'Spoons', 'GridCraft.spoon2', 'init.js'));
const { createGridTile } = require(path.join(__dirname, '..', 'Spoons', 'GridTile.spoon2', 'lib', 'grid-tile.js'));

// Frames that a screen can plausibly report mid-reconfiguration (wake, display
// hotplug), plus the degenerate sizes. Each must be refused.
const BAD_FRAMES = [
  ['missing w/h', { x: 0, y: 0 }],
  ['missing h', { x: 0, y: 0, w: 1200 }],
  ['NaN w', { x: 0, y: 0, w: Number.NaN, h: 800 }],
  ['Infinity h', { x: 0, y: 0, w: 1200, h: Number.POSITIVE_INFINITY }],
  ['non-finite origin', { x: Number.NaN, y: 0, w: 1200, h: 800 }],
  ['zero w', { x: 0, y: 0, w: 0, h: 800 }],
  ['negative h', { x: 0, y: 0, w: 1200, h: -800 }],
  ['string dims', { x: 0, y: 0, w: '1200', h: '800' }],
  ['null frame fields', { x: null, y: null, w: null, h: null }],
];

function assertFrameIsSane(frame, label) {
  for (const key of ['x', 'y', 'w', 'h']) {
    assert.equal(typeof frame[key], 'number', `${label}: ${key} must be a number, got ${typeof frame[key]}`);
    assert.ok(Number.isFinite(frame[key]), `${label}: ${key} must be finite, got ${frame[key]}`);
  }
  assert.ok(frame.w > 0 && frame.h > 0, `${label}: w/h must be positive, got ${frame.w}x${frame.h}`);
}

// --------------------------------------------------------------------------
// GridCraft G-1 — Grid._open() must validate the display frame
// --------------------------------------------------------------------------

function gridCraftHarness({ screenFrame }) {
  const created = [];
  const appended = [];
  const hs = {
    canvas: {
      create(frame) {
        created.push(frame);
        return {
          appendElements(elements) { appended.push(elements); return this; },
          show() { return this; }, hide() { return this; }, destroy() {},
          setElementAttribute() { return this; },
        };
      },
    },
    screen: { main: () => ({ frame: screenFrame }), primary: () => ({ frame: screenFrame }) },
    hotkey: {
      // A falsy `key` means Grid's constructor binds no trigger, so building one
      // here claims no global chord.
      createModal: () => ({ bind() {}, enter() {}, exit() {}, destroy() {}, onEnter: null, onExit: null }),
      bind: () => { throw new Error('the test grid must not bind a trigger'); },
    },
  };
  return { hs, created, appended };
}

function buildGrid(harness, configOverrides = {}) {
  const prior = globalThis.hs;
  globalThis.hs = harness.hs;
  try {
    const config = GridCraft.Configuration.new();
    Object.assign(config, configOverrides);
    const rows = [[
      { key: 'a', description: 'Alpha', icon: null, classes: [], submenu: null },
      { key: 'b', description: 'Beta', icon: null, classes: [], submenu: null },
    ]];
    return GridCraft.Grid.new([], null, rows, 'Guard Test', config);
  } finally {
    globalThis.hs = prior;
  }
}

function withHs(harness, fn) {
  const prior = globalThis.hs;
  globalThis.hs = harness.hs;
  try { return fn(); } finally { globalThis.hs = prior; }
}

test('G-1: GridCraft refuses an unusable display frame instead of creating a canvas', () => {
  for (const [label, screenFrame] of BAD_FRAMES) {
    const harness = gridCraftHarness({ screenFrame });
    const grid = buildGrid(harness);
    withHs(harness, () => {
      assert.throws(() => grid._open(), /display frame is unusable/, `${label}: _open() must throw`);
    });
    assert.deepEqual(harness.created, [], `${label}: hs.canvas.create() must never be called`);
  }
});

test('G-1: a genuinely absent frame still reports the original error', () => {
  for (const screenFrame of [null, undefined]) {
    const harness = gridCraftHarness({ screenFrame });
    const grid = buildGrid(harness);
    withHs(harness, () => {
      assert.throws(() => grid._open(), /could not determine a display frame/);
    });
    assert.deepEqual(harness.created, []);
  }
});

test('G-1: a valid frame still opens, and every element frame reaching the canvas is sane', () => {
  const harness = gridCraftHarness({ screenFrame: { x: 0, y: 30, w: 3008, h: 1584 } });
  const grid = buildGrid(harness);
  withHs(harness, () => grid._open());

  assert.equal(harness.created.length, 1, 'the happy path must still create a canvas');
  assertFrameIsSane(harness.created[0], 'canvas.create');
  // Clamped to the configured maximums, and centred on the display.
  assert.equal(harness.created[0].w, 1024);
  assert.equal(harness.created[0].h, 768);

  assert.equal(harness.appended.length, 1);
  const framed = harness.appended[0].filter(element => element.frame);
  assert.ok(framed.length > 0, 'the grid must render framed elements');
  for (const element of framed) assertFrameIsSane(element.frame, `element ${element.type}`);
});

test('G-1: a directly-assigned bad gridMax* is caught too, bypassing Configuration.replace()', () => {
  // grids/apps-launchers.js assigns config.gridMaxHeight directly, so the
  // _open()-level check is the only thing standing between that pattern and the
  // native canvas.
  for (const overrides of [
    { gridMaxWidth: Number.NaN },
    { gridMaxHeight: undefined },
    { gridMaxWidth: 0 },
    { gridMaxHeight: -10 },
    { gridMaxWidth: null },
    { gridMaxWidth: 'wide' },
    { gridMaxHeight: {} },
  ]) {
    const harness = gridCraftHarness({ screenFrame: { x: 0, y: 0, w: 1200, h: 800 } });
    const grid = buildGrid(harness, overrides);
    withHs(harness, () => {
      assert.throws(() => grid._open(), /grid size is unusable/, `${JSON.stringify(overrides)} must be refused`);
    });
    assert.deepEqual(harness.created, [], `${JSON.stringify(overrides)}: no canvas may be created`);
  }
});

test('G-1: a numeric string assigned directly is allowed, because it yields valid geometry', () => {
  // Deliberate scope note: this guard exists to keep non-finite values away from
  // the native canvas, not to police types. Math.min('1024', 1200) coerces to 1024,
  // so there is no crash vector and the grid opens normally. Strict typing is
  // enforced on the sanctioned path by Configuration.replace() instead, which does
  // reject '1024' -- see the G-2 tests above.
  const harness = gridCraftHarness({ screenFrame: { x: 0, y: 0, w: 1200, h: 800 } });
  const grid = buildGrid(harness, { gridMaxWidth: '1024' });
  withHs(harness, () => grid._open());
  assert.equal(harness.created.length, 1);
  assertFrameIsSane(harness.created[0], 'canvas.create');
  assert.equal(harness.created[0].w, 1024, 'the coerced value is used as a number');
});

// --------------------------------------------------------------------------
// GridCraft G-2 — Configuration.replace() must validate what it stores
// --------------------------------------------------------------------------

test('G-2: Configuration.replace() rejects values that would become bad geometry', () => {
  for (const [key, value] of [
    ['gridMaxWidth', Number.NaN], ['gridMaxWidth', Number.POSITIVE_INFINITY],
    ['gridMaxWidth', 0], ['gridMaxWidth', -1], ['gridMaxWidth', '1024'], ['gridMaxWidth', null],
    ['gridMaxHeight', Number.NaN], ['gridMaxHeight', 0],
    ['iconSize', Number.NaN], ['iconSize', 0], ['iconSize', -5],
    ['animationMs', Number.NaN], ['animationMs', -1], ['animationMs', '150'],
  ]) {
    const config = GridCraft.Configuration.new();
    assert.throws(() => config.replace({ [key]: value }),
      new RegExp(`${key} must be a finite number`), `${key}=${String(value)} must be refused`);
  }
  for (const value of ['', null, 42, {}]) {
    const config = GridCraft.Configuration.new();
    assert.throws(() => config.replace({ displayScreen: value }), /displayScreen must be a non-empty string/);
  }
  for (const value of [null, undefined, 'nope', [1, 2]]) {
    const config = GridCraft.Configuration.new();
    assert.throws(() => config.replace(value), /needs an object/);
  }
});

test('G-2: replace() is atomic, and still accepts every legitimate value', () => {
  const config = GridCraft.Configuration.new();
  const before = JSON.parse(config.toJSON());

  // A single bad key must not leave earlier keys applied.
  assert.throws(() => config.replace({ gridMaxWidth: 1600, gridMaxHeight: Number.NaN }), /gridMaxHeight/);
  assert.deepEqual(JSON.parse(config.toJSON()), before, 'a rejected replace() must change nothing');

  // animationMs is the one numeric that may legitimately be zero (no animation).
  config.replace({ animationMs: 0, gridMaxWidth: 1600, gridMaxHeight: 900, iconSize: 48, displayScreen: 'primary' });
  assert.equal(config.animationMs, 0);
  assert.equal(config.animationSeconds(), 0);
  assert.equal(config.gridMaxWidth, 1600);
  assert.equal(config.gridMaxHeight, 900);
  assert.equal(config.iconSize, 48);
  assert.equal(config.displayScreen, 'primary');

  // Keys that were not supplied keep their values.
  const partial = GridCraft.Configuration.new();
  partial.replace({ iconSize: 32 });
  assert.equal(partial.iconSize, 32);
  assert.equal(partial.gridMaxWidth, 1024, 'an unsupplied key must be left alone');
});

// --------------------------------------------------------------------------
// GridTile T-1 / T-2 — the target screen's frame needs the primary's scrutiny
// --------------------------------------------------------------------------

function gridTileHarness({ screenFrame, primaryFullFrame = { h: 1692 } }) {
  const created = [];
  const appended = [];
  const errors = [];
  const hs = {
    hotkey: {
      getHotkeys: () => [],
      assignable: () => true,
      bind(mods, key, callback) { return { mods, key, callback, destroy() {} }; },
      createModal: () => ({ bind() {}, enter() {}, exit() {}, destroy() {} }),
    },
    application: { matchingBundleID: () => null },
    logger: { e: message => errors.push(String(message)) },
    window: { focusedWindow: () => ({ screen: { frame: screenFrame }, frame: { x: 0, y: 0, w: 10, h: 10 } }) },
    screen: { primary: () => ({ fullFrame: primaryFullFrame, frame: screenFrame }) },
    canvas: {
      create(frame) {
        created.push(frame);
        return {
          appendElements(elements) { appended.push(elements); return this; },
          ignoreMouseEvents() { return this; }, clickActivating() { return this; },
          show() { return this; }, hide() { return this; }, destroy() {},
        };
      },
    },
  };
  return { hs, created, appended, errors };
}

// Drives the real F18 callback the controller installs.
function pressF18(harness) {
  const controller = createGridTile(harness.hs, function HSRect() {});
  const bound = [];
  const realBind = harness.hs.hotkey.bind;
  harness.hs.hotkey.bind = (mods, key, callback) => {
    const handle = realBind(mods, key, callback);
    bound.push(handle);
    return handle;
  };
  controller.start();
  assert.equal(bound.length, 1, 'start() must bind exactly one trigger');
  assert.equal(bound[0].key, 'F18');
  bound[0].callback();
  return controller;
}

test('T-1: GridTile refuses an unusable target-screen frame instead of creating a canvas', () => {
  for (const [label, screenFrame] of BAD_FRAMES) {
    const harness = gridTileHarness({ screenFrame });
    pressF18(harness);
    assert.deepEqual(harness.created, [], `${label}: hs.canvas.create() must never be called`);
    assert.ok(harness.errors.some(message => /no valid frame/.test(message)),
      `${label}: the refusal must be logged, got ${JSON.stringify(harness.errors)}`);
  }
});

test('T-2: GridTile refuses a display too small for the grid', () => {
  // weightedCells() needs more than padding*(n+1): 90px across 8 columns, 60px
  // down 5 rows. Below that the cell sizes go negative.
  for (const frame of [
    { x: 0, y: 0, w: 90, h: 800 },
    { x: 0, y: 0, w: 80, h: 800 },
    { x: 0, y: 0, w: 1200, h: 60 },
    { x: 0, y: 0, w: 1200, h: 45 },
  ]) {
    const harness = gridTileHarness({ screenFrame: frame });
    pressF18(harness);
    assert.deepEqual(harness.created, [], `${frame.w}x${frame.h}: no canvas may be created`);
    assert.ok(harness.errors.some(message => /too small for the grid/.test(message)),
      `${frame.w}x${frame.h}: the refusal must be logged`);
  }
});

test('T-1: a valid display still opens, with every frame reaching the canvas sane', () => {
  const harness = gridTileHarness({ screenFrame: { x: 0, y: 30, w: 3008, h: 1584 } });
  pressF18(harness);

  assert.equal(harness.created.length, 1, 'the happy path must still create a canvas');
  assertFrameIsSane(harness.created[0], 'canvas.create');

  assert.equal(harness.appended.length, 1);
  const elements = harness.appended[0];
  assert.equal(elements.length, 80, '40 cells, each a rectangle plus its label');
  for (const element of elements) assertFrameIsSane(element.frame, `element ${element.type}`);
  assert.deepEqual(harness.errors, [], 'the happy path must log no errors');
});

test('T-1: the primary-screen guard still fires independently', () => {
  for (const primaryFullFrame of [null, { h: Number.NaN }, { h: 0 }, { h: -100 }]) {
    const harness = gridTileHarness({ screenFrame: { x: 0, y: 0, w: 1200, h: 800 }, primaryFullFrame });
    pressF18(harness);
    assert.deepEqual(harness.created, []);
    assert.ok(harness.errors.some(message => /primary screen has no valid frame height/.test(message)));
  }
});

// --------------------------------------------------------------------------
// T-3 — the canvas Y flip is the exact inverse of HS2's own screen flip
// --------------------------------------------------------------------------
//
// This is not a guard, it is a lock. A negative `canvasFrame.y` was once recorded
// as a bug ("the overlay must be landing off-screen on the portrait display"), and
// the arithmetic nearly got "fixed" on the strength of the minus sign alone. It is
// correct, and the two coordinate senses are why:
//
//   - hs.screen NEVER reports macOS coordinates. HSScreen.swift:392 defines `frame`
//     as `flip(screen.visibleFrame)`, where `flip` (line 370) is
//     `primaryScreenHeight - y - height`. Every rect from hs.screen is already
//     top-left-origin and y-down.
//   - hs.canvas.create() takes UNFLIPPED AppKit coordinates: y = 0 is the bottom of
//     the primary, y increases upward (hs2 docs/canvas-guide.md, "Coordinate
//     systems"). HSScreen.setOrigin() (line 548) converts back with that same
//     expression, for exactly this reason.
//
// So GridTile's `primaryFrame.h - (frame.y + frame.h)` recovers the display's true
// AppKit origin.y, and any display whose bottom edge sits below the primary's has a
// negative one. Verified on hardware: on a 1080x1890 portrait panel beside a 1692
// primary, a probe canvas at the computed y was flush with the panel's top edge
// while the un-flipped alternative sat a third of the way down it.
const PRIMARY_H = 1692;

// The invariant, stated as a round trip rather than a magic number: re-applying
// HS2's flip to what GridTile computed must give back the frame hs.screen reported.
function assertFlipRoundTrips(canvasFrame, screenFrame) {
  assert.equal(PRIMARY_H - canvasFrame.y - canvasFrame.h, screenFrame.y,
    'canvasFrame.y must be the exact inverse of HSScreen.flip(); re-flipping it has '
    + 'to return the y that hs.screen reported');
}

test('T-3: the canvas Y is the display\'s AppKit origin, negative displays included', () => {
  for (const [label, screenFrame, expectedY] of [
    // The real BenQ EW2880U primary: 30px menu bar, 80px dock.
    ['primary landscape', { x: 0, y: 30, w: 3008, h: 1582 }, 80],
    // The real DELL U2414H portrait secondary, left of and lower than the primary.
    // 1692 - (530 + 1890) = -728. Its bottom edge genuinely is 728 points below the
    // primary's, so a negative AppKit origin is the right answer, not a symptom.
    ['taller portrait secondary', { x: -1080, y: 530, w: 1080, h: 1890 }, -728],
    // A display sitting entirely above the primary: its bottom edge is level with
    // the primary's top, so the AppKit origin is the primary's full height.
    ['stacked above', { x: 0, y: -1080, w: 1920, h: 1080 }, 1692],
  ]) {
    const harness = gridTileHarness({ screenFrame, primaryFullFrame: { h: PRIMARY_H } });
    pressF18(harness);

    assert.equal(harness.created.length, 1, `${label}: a valid display must open`);
    const canvasFrame = harness.created[0];
    assert.equal(canvasFrame.y, expectedY, `${label}: canvas y`);
    assert.deepEqual(
      { x: canvasFrame.x, w: canvasFrame.w, h: canvasFrame.h },
      { x: screenFrame.x, w: screenFrame.w, h: screenFrame.h },
      `${label}: x/w/h pass through untouched; only y changes sense`,
    );
    assertFlipRoundTrips(canvasFrame, screenFrame);
    assertFrameIsSane(canvasFrame, `${label}: canvas.create`);
    assert.deepEqual(harness.errors, [], `${label}: must log no errors`);
  }
});

test('T-3: a negative canvas y is never treated as bad geometry', () => {
  // The guards added for T-1/T-2 reject non-finite and non-positive *sizes*. They
  // must not creep into rejecting a negative *origin*, which is ordinary in AppKit.
  const screenFrame = { x: -1080, y: 530, w: 1080, h: 1890 };
  const harness = gridTileHarness({ screenFrame, primaryFullFrame: { h: PRIMARY_H } });
  pressF18(harness);
  assert.equal(harness.created.length, 1, 'the portrait secondary must still open');
  assert.ok(harness.created[0].y < 0, 'this fixture exists to exercise a negative origin');
  assert.equal(harness.appended.length, 1, 'and must still get its 40 labelled cells');
  assert.equal(harness.appended[0].length, 80);
});
