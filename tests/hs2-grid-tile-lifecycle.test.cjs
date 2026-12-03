const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createGridTile } = require("../modules/grid-tile.js");

function harness({ hotkeys = [], assignable = true, bindReturns = true } = {}) {
  const bindings = [];
  let destroyed = 0;
  const hs = {
    hotkey: {
      getHotkeys: () => hotkeys,
      assignable: () => assignable,
      bind(mods, key, callback) {
        if (!bindReturns) return null;
        const handle = { mods, key, callback, destroy() { destroyed += 1; } };
        bindings.push(handle);
        return handle;
      },
    },
    logger: { e() {} },
  };
  return { hs, bindings, destroyed: () => destroyed };
}

test("GridTile start binds only unmodified F18 and stop removes it without opening an overlay", () => {
  const h = harness();
  const controller = createGridTile(h.hs, function HSRect() {});
  controller.start();
  assert.equal(h.bindings.length, 1);
  assert.deepEqual(h.bindings[0].mods, []);
  assert.equal(h.bindings[0].key, "F18");
  assert.equal(typeof h.bindings[0].callback, "function");
  controller.stop();
  assert.equal(h.destroyed(), 1);
});

test("GridTile refuses F18 when the chord is occupied or macOS rejects it", () => {
  for (const [options, pattern] of [
    [{ hotkeys: [{ mods: [], key: "F18" }] }, /already bound in Hammerspoon 2/],
    [{ assignable: false }, /unavailable at the macOS level/],
    [{ bindReturns: false }, /Could not bind the GridTile F18 trigger/],
  ]) {
    const h = harness(options);
    const controller = createGridTile(h.hs, function HSRect() {});
    assert.throws(() => controller.start(), pattern);
    assert.equal(h.bindings.length, 0);
  }
});

console.log("GridTile lifecycle tests passed");
