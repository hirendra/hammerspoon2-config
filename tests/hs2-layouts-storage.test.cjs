const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Saved layouts live in ~/.hammerspoon2/layouts.json: read from there and saved
// there. Neither v1's ~/.hammerspoon/layouts.json nor the old Application Support
// copy is read or written.
const FILE = '/mock-home/.hammerspoon2/layouts.json';

function harness(files) {
  const reads = [];
  const writes = [];
  const mkdirs = [];
  let onButton = null;
  const prompt = {
    informativeText: () => prompt, defaultText: () => prompt, buttons: () => prompt,
    onButton: fn => { onButton = fn; return prompt; }, show: () => prompt,
  };
  const hs = {
    fs: {
      homeDirectory: () => '/mock-home',
      exists: p => Object.prototype.hasOwnProperty.call(files, p),
      read: p => { reads.push(p); return files[p]; },
      write: (p, data) => { writes.push(p); files[p] = data; return true; },
      mkdir: p => { mkdirs.push(p); files[p] = ''; return true; },
    },
    screen: { all: () => [{ uuid: 'S1', name: 'Built-in', frame: {} }] },
    window: { visibleWindows: () => [] },
    application: { matchingName: () => null },
    task: { runAsync: () => Promise.resolve({ exitCode: 0 }) },
    timer: { doAfter: (seconds, fn) => fn() },
    ui: { textPrompt: () => prompt, dialog: () => {} },
    chooser: { create: () => ({}) },
    osascript: { applescript: () => Promise.resolve({ success: true }) },
    notify: { show: () => {} },
  };
  class HSRect { toUnitRect() { return this; } fromUnitRect() { return this; } }
  const GridCraft = {
    Action: { new: spec => ({ ...spec }) },
    Icon: { phosphor: name => ({ name }) },
    Grid: { new: (mods, key, rows) => ({ rows }) },
  };
  const gridConfig = {
    hotkeys: { hyper: ['cmd', 'shift', 'ctrl', 'alt'] },
    keybindings: { registerGrid() {} },
    createGridConfig: () => ({}),
  };
  const { createLayoutsGrid } = require('../grids/layouts.js');
  const grid = createLayoutsGrid({ hs, GridCraft, gridConfig, HSRect });
  return { grid, reads, writes, mkdirs, files, save: name => onButton(0, name) };
}

test('layouts are read from ~/.hammerspoon2/layouts.json only', () => {
  const h = harness({
    [FILE]: JSON.stringify({ hermes: {} }),
    '/mock-home/.hammerspoon/layouts.json': JSON.stringify({ v1only: {} }),
    '/mock-home/Library/Application Support/Hammerspoon 2/layouts.json': JSON.stringify({ old: {} }),
  });
  assert.deepEqual(h.reads, [FILE]);
  const names = h.grid.rows.flat().map(action => action.description);
  assert.ok(names.includes('hermes'));
  assert.ok(!names.includes('v1only') && !names.includes('old'));
});

test('a missing ~/.hammerspoon2/layouts.json means no layouts, and a save creates it', () => {
  const h = harness({ '/mock-home/.hammerspoon/layouts.json': JSON.stringify({ v1only: {} }) });
  assert.deepEqual(h.reads, []);
  const saveAction = h.grid.rows.flat().find(action => action.key === 's');
  saveAction.handler();
  h.save('Desk');
  assert.deepEqual(h.mkdirs, ['/mock-home/.hammerspoon2']);
  assert.deepEqual(h.writes, [FILE]);
  assert.deepEqual(Object.keys(JSON.parse(h.files[FILE])), ['Desk']);
});

test('no Hammerspoon 2 code points at the v1 layouts file', () => {
  const root = path.join(__dirname, '..');
  const files = ['Spoons/Layouts.spoon2/lib/layouts.js', 'config/user.js', 'config/user.example.js', 'tests/fixtures/user.js', 'modules/grid-config.js']
    .filter(file => fs.existsSync(path.join(root, file)));
  for (const file of files) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(src, /\.hammerspoon\/layouts\.json|Application Support\/Hammerspoon 2\/layouts\.json/, file);
  }
  // The Spoon owns the path; no setting overrides it.
  const spoon = fs.readFileSync(path.join(root, 'Spoons/Layouts.spoon2/lib/layouts.js'), 'utf8');
  assert.match(spoon, /\.hammerspoon2\/layouts\.json/);
  for (const file of files.filter(file => /user(\.example)?\.js$/.test(file))) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /layouts_json/, file);
  }
});
