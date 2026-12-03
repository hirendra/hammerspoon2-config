const test = require('node:test');
const assert = require('node:assert/strict');

class MockConfiguration {
  replace(other) { Object.assign(this, other); return this; }
}

test('Folders grid queries zoxide read-only and builds Hyper+backslash without opening folders', async () => {
  const tasks = [];
  const effects = [];
  const attributes = [];
  const actionSpecs = [];
  const gridCalls = [];
  const previousHs = globalThis.hs;
  const paths = Array.from({ length: 12 }, (_, index) => `/mock-home/recent-${index + 1}`);
  const hs = {
    appinfo: { environment: { HOME: '/mock-home' } },
    fs: {
      homeDirectory: () => '/mock-home',
      attributes: path => { attributes.push(path); return { type: 'directory' }; },
    },
    task: {
      runAsync: (...args) => {
        tasks.push(args);
        return Promise.resolve({ exitCode: 0, stdout: `${paths.join('\n')}\n`, stderr: '' });
      },
    },
  };
  globalThis.hs = hs;
  const GridCraft = {
    Action: { new: spec => {
      actionSpecs.push(spec);
      const action = { ...spec, classes: spec.empty ? ['empty'] : (spec.classes ?? []) };
      if (typeof spec.handler === 'function') {
        action.handler = (...args) => { effects.push(spec); return spec.handler(...args); };
      }
      return action;
    } },
    Icon: { phosphor: (name, weight) => ({ name, weight }) },
    Configuration: { new: () => new MockConfiguration() },
    Grid: { new(...args) { gridCalls.push(args); return { args, canvas: null }; } },
  };

  try {
    const gridConfig = require('../modules/grid-config.js');
    const { createFoldersGrid, clearCache } = require('../grids/folders.js');
    clearCache();
    const grid = await createFoldersGrid({ GridCraft, gridConfig, hs });

    assert.equal(gridCalls.length, 1);
    assert.equal(grid.args, gridCalls[0]);
    assert.equal(grid.canvas, null);
    assert.deepEqual(gridCalls[0][0], gridConfig.hotkeys.hyper);
    assert.equal(gridCalls[0][1], '\\');
    assert.equal(gridCalls[0][3], 'Folders');
    assert.deepEqual(gridCalls[0][2].map(row => row.length), [5, 5, 4]);
    assert.equal(actionSpecs.length, 14);
    assert.equal(tasks.length, 1);
    assert.deepEqual(tasks[0], [gridConfig.dependencies.zoxide, ['query', '--list'], {}]);
    assert.equal(attributes.length, 10);
    assert.equal(effects.length, 0);
    assert.equal(gridConfig.keybindings.grids.find(item => item.modifier === 'hyper' && item.key === '\\').name, 'Folders');
  } finally {
    if (previousHs === undefined) delete globalThis.hs;
    else globalThis.hs = previousHs;
  }
});
