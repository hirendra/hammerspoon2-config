const test = require('node:test');
const assert = require('node:assert/strict');

class MockConfiguration {
  replace(other) {
    Object.assign(this, other);
    return this;
  }
}

test('Help Cheatsheet has no chord of its own and executes no child actions', () => {
  const gridCalls = [];
  const notifications = [];
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Configuration: { new: () => new MockConfiguration() },
    Grid: { new(...args) { gridCalls.push(args); return { args, canvas: null }; } },
  };
  const hs = {
    notify: { show: (...args) => notifications.push(args) },
    application: { launchOrFocus: (...args) => { throw new Error(`must not launch apps: ${args}`); } },
  };
  const suppliedConfig = new MockConfiguration();
  suppliedConfig.animationMs = 75;

  const { createHelpCheatsheet } = require('../grids/apps-launchers.js');
  const grid = createHelpCheatsheet(GridCraft, suppliedConfig, hs);

  assert.equal(gridCalls.length, 1);
  assert.equal(grid.args, gridCalls[0]);
  assert.equal(grid.canvas, null);
  assert.equal(gridCalls[0][0], null, 'no trigger modifiers: a lone Hyper tap opens it');
  assert.equal(gridCalls[0][1], null, 'the Help grid has no trigger key (Hyper+Q is now the Audio grid)');
  assert.equal(gridCalls[0][3], 'Keyboard Shortcuts');
  assert.equal(gridCalls[0][2].length, 7, '5 Hyper rows, then the other layers');
  assert.equal(gridCalls[0][4].animationMs, 75);
  assert.deepEqual(notifications, []);
  assert.equal(require('../modules/grid-config.js').keybindings.grids
    .some(item => item.modifier === 'hyper' && item.key === 'q'), false, 'the Help grid does not register Hyper+Q');
  assert.match(JSON.stringify(gridCalls[0][2].at(-1)), /Tap Hyper \(Caps Lock\)/);
});

test('Help grid shows every registered hotkey in the smoke snapshot', () => {
  const { helpChords } = require('../grids/apps-launchers.js');
  const shown = new Set(helpChords());
  const registered = require('../scripts/smoke-hotkeys.json');
  const missing = registered.filter(chord => !shown.has(chord));
  assert.deepEqual(missing, [], 'add a card for each of these to the Help grid (grids/apps-launchers.js)');
  const stale = [...shown].filter(chord => !registered.includes(chord));
  assert.deepEqual(stale, [], 'the Help grid shows chords that are no longer registered');
});

test('Help grid has a card for every Hyper app launcher in config', () => {
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Configuration: { new: () => new MockConfiguration() },
    Grid: { new: (...args) => ({ args }) },
  };
  const { createHelpCheatsheet } = require('../grids/apps-launchers.js');
  const rows = createHelpCheatsheet(GridCraft, null, { notify: { show() {} } }).args[2];
  const apps = rows.flat().filter(card => card.application).map(card => card.key).sort();
  assert.deepEqual(apps, require('../modules/apps.js').primary.map(app => app.key).sort());
  assert.ok(rows.every(row => row.length <= 8), 'no row is wider than 8 cards');
});
