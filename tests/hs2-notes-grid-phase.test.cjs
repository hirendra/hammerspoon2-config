const test = require('node:test');
const assert = require('node:assert/strict');

class MockConfiguration {
  replace(other) { Object.assign(this, other); return this; }
}

test('Notes Grid construction registers guarded Hyper+N root without running child effects', () => {
  const effects = [];
  const actionSpecs = [];
  const gridCalls = [];
  const registrations = [];
  const previousHs = globalThis.hs;
  const hs = {
    eventtap: { keyStroke: (...args) => effects.push(['keyStroke', ...args]) },
    pasteboard: { writeString: value => { effects.push(['pasteboard', value]); return true; } },
    urlevent: { openURL: url => { effects.push(['openURL', url]); return true; } },
    application: { launchOrFocus: app => { effects.push(['launchOrFocus', app]); return Promise.resolve(true); } },
    task: { runAsync: (...args) => { effects.push(['runAsync', ...args]); return Promise.resolve({ exitCode: 0 }); } },
    timer: { doAfter: (...args) => effects.push(['doAfter', ...args]) },
    notify: { show: (...args) => effects.push(['notify', ...args]) },
    fs: {
      homeDirectory: () => '/mock-home',
      mkdir: path => { effects.push(['mkdir', path]); return true; },
      append: (...args) => { effects.push(['append', ...args]); return true; },
    },
  };
  globalThis.hs = hs;
  const GridCraft = {
    Action: { new: spec => { actionSpecs.push(spec); return { ...spec, classes: spec.classes ?? [] }; } },
    Icon: {
      fromMacIcon: path => ({ path }),
      phosphor: (name, weight) => ({ name, weight }),
    },
    Grid: { new(...args) { gridCalls.push(args); return { args, canvas: null }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    apps: { safari: 'Safari', devonthink: 'DEVONthink' },
    keybindings: { grids: [], registerGrid: (...args) => registrations.push(args) },
    createGridConfig: () => new MockConfiguration(),
  };

  try {
    const { createNotesGrid } = require('../grids/notes.js');
    const grid = createNotesGrid({ GridCraft, gridConfig, hs });

    assert.equal(gridCalls.length, 1);
    assert.equal(grid.args, gridCalls[0]);
    assert.equal(grid.canvas, null);
    assert.deepEqual(gridCalls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
    assert.equal(gridCalls[0][1], 'n');
    assert.equal(gridCalls[0][3], 'Notes Grid');
    assert.deepEqual(gridCalls[0][2].map(row => row.length), [2, 3, 2]);
    assert.deepEqual(registrations, [['hyper', 'n', 'Notes Grid', 'Quick access to notes and templates']]);
    assert.equal(actionSpecs.length, 7);
    assert.deepEqual(effects, []);
  } finally {
    if (previousHs === undefined) delete globalThis.hs;
    else globalThis.hs = previousHs;
  }
});
