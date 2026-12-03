const test = require('node:test');
const assert = require('node:assert/strict');

test('Window Layouts grid constructs Hyper+8 without changing files or windows', () => {
  const gridCalls = [];
  const registrations = [];
  const filesystem = [];
  const hs = {
    fs: {
      homeDirectory: () => '/mock-home',
      exists: path => { filesystem.push(['exists', path]); return false; },
      read: (path, start, length) => { filesystem.push(['read', path, start, length]); return ''; },
      write: (...args) => { filesystem.push(['write', ...args]); throw new Error('grid construction must not write files'); },
      mkdir: (...args) => { filesystem.push(['mkdir', ...args]); throw new Error('grid construction must not create directories'); },
    },
    screen: { all: () => [] },
    window: { visibleWindows: () => { throw new Error('grid construction must not inspect or move windows'); } },
    application: { matchingName: () => null },
    task: { runAsync: () => { throw new Error('grid construction must not launch applications'); } },
    timer: { doAfter: () => { throw new Error('grid construction must not schedule actions'); } },
    ui: {
      textPrompt: () => { throw new Error('grid construction must not show prompts'); },
      dialog: () => { throw new Error('grid construction must not show dialogs'); },
    },
    chooser: { create: () => { throw new Error('grid construction must not show choosers'); } },
    osascript: { applescript: () => { throw new Error('grid construction must not run AppleScript'); } },
    notify: { show: () => {} },
  };
  class HSRect {
    constructor() {}
    toUnitRect() { return this; }
    fromUnitRect() { return this; }
  }
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: { phosphor: name => ({ name }) },
    Grid: { new(...args) { gridCalls.push(args); return { args }; } },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keybindings: { registerGrid(...args) { registrations.push(args); } },
    createGridConfig: () => ({ test: true }),
  };

  const { createLayoutsGrid } = require('../grids/layouts.js');
  const grid = createLayoutsGrid({ hs, GridCraft, gridConfig, HSRect });

  assert.equal(gridCalls.length, 1);
  assert.deepEqual(gridCalls[0][0], ['cmd', 'shift', 'ctrl', 'alt']);
  assert.equal(gridCalls[0][1], '8');
  assert.equal(gridCalls[0][3], 'Layouts');
  assert.equal(grid.args, gridCalls[0]);
  assert.deepEqual(registrations, [['hyper', '8', 'Window Layouts', 'Save and restore window arrangements']]);
  assert.deepEqual(gridCalls[0][2].map(row => row.map(action => action.key)), [['s', 'd'], ['1']]);
  assert.deepEqual(filesystem.filter(([operation]) => operation === 'write' || operation === 'mkdir'), []);
  assert.equal(typeof grid.restoreLayout, 'function');
});
