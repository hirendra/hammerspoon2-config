const test = require('node:test');
const assert = require('node:assert/strict');

class MockConfiguration {
  replace(other) {
    Object.assign(this, other);
    return this;
  }
}

test('Jump To Sites constructs guarded Hyper+J root without invoking targets', () => {
  const gridCalls = [];
  const registered = [];
  const GridCraft = {
    Action: { new: spec => ({
      ...spec,
      classes: spec.classes ?? (spec.empty ? ['empty'] : []),
      handler: spec.handler ?? (() => {}),
    }) },
    Icon: { phosphor: (name, weight) => ({ name, weight }) },
    Configuration: { new: () => new MockConfiguration() },
    Grid: { new(...args) { gridCalls.push(args); return { args, canvas: null }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keybindings: { registerGrid: (...args) => registered.push(args) },
    createGridConfig: () => new MockConfiguration(),
  };

  const { createJumpGrid } = require('../grids/jump.js');
  const grid = createJumpGrid({ GridCraft, gridConfig });

  assert.equal(gridCalls.length, 1);
  assert.equal(grid.args, gridCalls[0]);
  assert.equal(grid.canvas, null);
  assert.deepEqual(gridCalls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
  assert.equal(gridCalls[0][1], 'j');
  assert.equal(gridCalls[0][3], 'Jump To Sites');
  assert.equal(gridCalls[0][2].length, 4);
  // Rows of 5, the last one possibly shorter.
  assert.ok(gridCalls[0][2].slice(0, -1).every(row => row.length === 5));
  assert.ok(gridCalls[0][2].at(-1).length >= 1 && gridCalls[0][2].at(-1).length <= 5);
  assert.deepEqual(registered, [['hyper', 'j', 'Jump To Sites', 'Quick navigation to bookmarked sites']]);
  assert.ok(gridCalls[0][2].flat().filter(action => action && !action.classes.includes('empty'))
    .every(action => typeof action.handler === 'function'));
});
